# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5","pillow==13.0.0","pycountry==26.2.16","shapely==2.2.0"]
# ///
"""Compile dated homicide observations and their map surfaces from reviewed sources; raw downloads stay in an external cache."""

from national_years import latest_national
from us_counties import county_layer

import argparse
import csv
import io
import zipfile
from urllib.request import urlopen
import gzip
import hashlib
import json
import math
from pathlib import Path

import pycountry
import numpy as np
from PIL import Image
from shapely import make_valid
from shapely.geometry import MultiPolygon, Polygon, box, shape

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/data/crime"
YEAR = 2022
COUNTRY_TOPOLOGY = ROOT / "src/data/generated/mundus-countries-50m.json"
PALETTE = ["#f5e6b7", "#edc486", "#df9a62", "#c26750", "#984757", "#603449"]
MISSING = "#ffffff"
SCALES = {"homicide": [1, 3, 6, 12, 25], "us-violent": [150, 250, 350, 450, 600]}
WDI_URL = "https://api.worldbank.org/v2/en/indicator/VC.IHR.PSRC.P5?downloadformat=csv"
WDI_PAGE = "https://data.worldbank.org/indicator/VC.IHR.PSRC.P5"


NATIONAL_SOURCES = {
    "wdi": {
        "en": "World Bank WDI · UNODC",
        "zh": "世界银行 WDI · UNODC",
        "url": WDI_PAGE,
        "license": "CC BY 4.0",
    },
    "unsd": {
        "en": "UNSD · SDG 16.1.1",
        "zh": "联合国统计司 · SDG 16.1.1",
        "url": "https://unstats.un.org/sdgs/dataportal/database",
        "license": "UNdata",
    },
    "who": {
        "en": "WHO · Global Health Estimates",
        "zh": "世界卫生组织 · 全球卫生估计",
        "url": "https://data.who.int/indicators/i/60A0E76/361734E",
        "license": "CC BY 4.0",
    },
    "statgl": {
        "en": "Statistics Greenland",
        "zh": "格陵兰统计局",
        "url": "https://bank.stat.gl/SUELDM1",
        "license": "Statistics Greenland",
    },
}


def dump(path, value):
    path.write_text(
        json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        + "\n"
    )


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def polygons(geometry):
    if isinstance(geometry, Polygon) and not geometry.is_empty and geometry.area > 0:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygons(part)


def country_shapes():
    topology = json.loads(COUNTRY_TOPOLOGY.read_text())
    scale = topology["transform"]["scale"]
    translate = topology["transform"]["translate"]
    arcs = []
    for line in topology["arcs"]:
        x = y = 0
        result = []
        for dx, dy in line:
            x += dx
            y += dy
            result.append((x * scale[0] + translate[0], y * scale[1] + translate[1]))
        arcs.append(result)

    def ring(indices):
        coords = []
        for index in indices:
            arc = arcs[index] if index >= 0 else arcs[~index][::-1]
            coords.extend(arc if not coords else arc[1:])
        return coords

    for feature in topology["objects"]["countries"]["geometries"]:
        props = feature["properties"]
        groups = (
            feature["arcs"] if feature["type"] == "MultiPolygon" else [feature["arcs"]]
        )
        parts = []
        for ids in groups:
            shell = ring(ids[0])
            if len(shell) >= 4:
                parts.append(
                    Polygon(
                        shell, [coords for h in ids[1:] if len(coords := ring(h)) >= 4]
                    )
                )
        yield props["countryId"], make_valid(MultiPolygon(parts))


def country_locator():
    # Preserve every quantized Natural Earth vertex and reuse its shared arcs.
    topology = json.loads(COUNTRY_TOPOLOGY.read_text())
    data = bytearray()

    def varint(n):
        while n >= 128:
            data.append((n & 127) | 128)
            n >>= 7
        data.append(n)

    arcs = topology["arcs"]
    varint(len(arcs))
    for arc in arcs:
        varint(len(arc))
    # Separating the mostly-zero high bytes makes the lossless index smaller.
    for high in (False, True):
        for axis in (0, 1):
            for arc in arcs:
                for coordinate in arc:
                    delta = coordinate[axis]
                    value = 2 * delta if delta >= 0 else -2 * delta - 1
                    if high:
                        varint(value >> 8)
                    else:
                        data.append(value & 255)
    # Ship already compressed on static hosts, including local preview servers.
    (OUT / "coastlines.bin").write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    return {
        "transform": topology["transform"],
        "geometries": [
            [f["properties"]["countryId"], f["type"], f["arcs"]]
            for f in topology["objects"]["countries"]["geometries"]
        ],
    }


def rounded_ring(ring):
    points = []
    for x, y in ring.coords:
        position = [round(x, 4), round(y, 4)]
        if not points or points[-1] != position:
            points.append(position)
    return points if len(points) >= 4 else []


def encode(polygon):
    rings = [rounded_ring(polygon.exterior)]
    if not rings[0]:
        return None
    rings.extend(r for h in polygon.interiors if (r := rounded_ring(h)))
    return rings


TILE_DEGREES = 5


def tile_bounds(bounds):
    west, south, east, north = bounds
    xs = range(
        math.floor((west + 180) / TILE_DEGREES),
        math.floor((east + 180) / TILE_DEGREES) + 1,
    )
    ys = range(
        math.floor((south + 90) / TILE_DEGREES),
        math.floor((north + 90) / TILE_DEGREES) + 1,
    )
    for x in xs:
        for y in ys:
            yield x, y


def store_rows(country, metric, rows, info, sources, state_references=None):
    filename = f"{country}-{metric}.json"
    data = {"source": info, "sources": sources, "rows": rows}
    if state_references:
        data["stateReferences"] = state_references
    extra = []
    if (
        len(gzip.compress(json.dumps(rows, separators=(",", ":")).encode()))
        > 250 * 1024
    ):
        # The index keeps every option accessible; only the selected five-degree tile needs geometry.
        tiles = {}
        for row in rows:
            rings = row.pop("polygons")
            identifier = row["id"]
            if country == "USA":
                # An Aleutian county spans both sides of the date line. Its bounding box
                # is almost 360 degrees wide, but each individual island is local.
                for part in rings:
                    polygon = Polygon(part[0], part[1:])
                    for x, y in tile_bounds(polygon.bounds):
                        west, south = x * TILE_DEGREES - 180, y * TILE_DEGREES - 90
                        bounds = box(
                            west, south, west + TILE_DEGREES, south + TILE_DEGREES
                        )
                        if polygon.intersects(bounds):
                            tile = tiles.setdefault(f"{x}-{y}", {})
                            tile.setdefault(identifier, []).append(part)
            else:
                for x, y in tile_bounds(row["bounds"]):
                    tiles.setdefault(f"{x}-{y}", {})[identifier] = rings
        if country == "USA":
            data["tileGeometry"] = "polygon-parts"
        if country == "USA" and metric == "us-violent":
            # Both measures index exactly the same county parts in the static client.
            shared = json.loads((OUT / "USA-homicide.json").read_text())["tiles"]
            if shared.keys() != tiles.keys():
                raise ValueError("U.S. crime measures have different geographic coverage")
            for key, features in tiles.items():
                if json.loads((OUT / shared[key]).read_text()) != features:
                    raise ValueError(f"U.S. crime measures have different county geometry in {key}")
            data["tiles"] = shared
            extra.extend(shared.values())
        else:
            data["tiles"] = {}
            for key, features in tiles.items():
                path = f"{country}-{metric}-{key}.json"
                data["tiles"][key] = path
                extra.append(path)
                dump(OUT / path, features)
        data["tileDegrees"] = TILE_DEGREES
    dump(OUT / filename, data)
    return filename, extra


OBSERVATION_FIELDS = ("rate", "victims", "population", "cases", "source", "note")


def latest_region(props, candidates, window):
    baseline = {k: props[k] for k in OBSERVATION_FIELDS if props.get(k) is not None}
    baseline.setdefault("rate", None)
    choices = [
        c
        for c in candidates
        if window["start"] <= c["year"] <= window["end"] and c["rate"] is not None
    ]
    if baseline["rate"] is not None and window["start"] <= YEAR <= window["end"]:
        choices.insert(0, {**baseline, "year": YEAR})
    if not choices:
        return {
            "rate": None,
            **(
                {"baseline": baseline}
                if len(baseline) > 1 or baseline["rate"] is not None
                else {}
            ),
        }
    latest = max(choices, key=lambda c: c["year"])
    if latest["year"] == YEAR and baseline["rate"] is not None:
        return {**baseline, "year": YEAR}
    return {
        **{k: latest[k] for k in (*OBSERVATION_FIELDS, "year") if k in latest},
        "baseline": baseline,
    }


def compile_pack(path, country, metric, national_geometry, updates, window, cache):
    fc = json.loads(path.read_text())
    state_references = None
    if country == "USA":
        state_references = {}
        state_sources = {"fbi-cius": fc["sourceInfo"], **updates.get("sources", {})}
        state_rows = {f["properties"]["id"]: f["properties"] for f in fc["features"]}
        for fips, props in state_rows.items():
            observed = latest_region(props, updates.get("rows", {}).get(fips, []), window)
            state_references[fips] = {"name": props["name"], **observed}
        dc_observations = [
            {**state_rows["11"], "year": YEAR}, *updates.get("rows", {}).get("11", [])
        ]
        fc, updates = county_layer(
            cache / "us-counties", metric, YEAR, dc_observations, state_sources
        )
    info = fc["sourceInfo"]
    if not info.get("url") or not info.get("license"):
        raise ValueError(f"Incomplete source for {path}")
    rows = []
    all_ids = set()
    islands = []
    for feature in sorted(fc["features"], key=lambda f: str(f["properties"]["id"])):
        p = feature["properties"]
        identifier = str(p["id"])
        if identifier in all_ids:
            raise ValueError(f"Duplicate {identifier} in {path}")
        all_ids.add(identifier)
        g = shape(feature["geometry"])
        if not g.is_valid:
            g = make_valid(g)
        parts = list(polygons(g))
        if not parts:
            continue
        observed = latest_region(p, updates.get("rows", {}).get(identifier, []), window)
        rate = observed["rate"]
        if rate is not None and (not math.isfinite(rate) or rate < 0):
            raise ValueError(f"Invalid rate for {identifier}")
        # Limit detail at globe scale while retaining small administrative islands.
        cleaned = parts if country == "USA" else [
            part.simplify(
                min(0.006, math.sqrt(part.area) * 0.02), preserve_topology=True
            )
            for part in parts
        ]
        rings = [r for part in cleaned if (r := encode(part))]
        if not rings:
            continue
        largest = max(cleaned, key=lambda x: x.area)
        point = largest.representative_point()
        if not national_geometry.covers(point):
            on_land = list(
                polygons(
                    make_valid(MultiPolygon(cleaned)).intersection(national_geometry)
                )
            )
            if on_land:
                point = max(on_land, key=lambda x: x.area).representative_point()
            elif (country, identifier) in {
                ("COL", "88564"),
                ("IND", "IN-35"),
                ("MUS", "MU-AG"),
                ("BRA", "2605459"),  # Fernando de Noronha
                ("BRA", "2919926"),  # Madre de Deus
            }:
                # Small outlying islands are below the resolution of the country topology.
                islands.append(
                    {
                        "country": country,
                        "polygons": rings,
                        "bounds": [round(v, 4) for v in g.bounds],
                    }
                )
        row = {
            k: p[k] for k in ("id", "name", "nameZh", "level", "cityNames") if p.get(k) is not None
        }
        row.update(observed)
        row.update(
            id=identifier,
            rate=rate,
            point=[round(point.x, 4), round(point.y, 4)],
            bounds=[round(x, 4) for x in g.bounds],
            polygons=rings,
        )
        rows.append(row)
    if not rows or not any(r["rate"] is not None for r in rows):
        raise ValueError(f"Empty statistical pack {path}")
    sources = dict(fc.get("sources", {}))
    unnamed = {
        feature["properties"]["source"]
        for feature in fc["features"]
        if feature["properties"].get("source")
        and feature["properties"]["source"] not in sources
        and feature["properties"]["source"] not in updates.get("sources", {})
    }
    if len(unnamed) > 1:
        raise ValueError(f"Ambiguous primary source in {path}: {unnamed}")
    sources.update({key: info for key in unnamed})
    for key, source_info in updates.get("sources", {}).items():
        if key in sources and sources[key] != source_info:
            raise ValueError(f"Conflicting source {key} in {path}")
        sources[key] = source_info
    target, tiles = store_rows(
        country,
        metric,
        rows,
        info,
        sources,
        state_references=state_references,
    )
    levels = sorted({r["level"] for r in rows})
    return (
        {
            "file": target,
            "units": len(rows),
            "withRate": sum(r["rate"] is not None for r in rows),
            "baselineWithRate": sum(
                r.get("baseline", r)["rate"] is not None for r in rows
            ),
            "firstYear": min(r["year"] for r in rows if r["rate"] is not None),
            "lastYear": max(r["year"] for r in rows if r["rate"] is not None),
            "levels": levels,
            "source": " / ".join(
                sorted(
                    {
                        sources.get(r.get("source"), info)["label"]
                        for r in rows
                        if r["rate"] is not None
                    }
                )
            ),
        },
        islands,
        tiles,
    )


def disputed_cells():
    # Reuse the same categorical boundary treatment as Mundus's travel field.
    manifest = json.loads((ROOT / "src/data/manifests/city-reach.json").read_text())
    frame = manifest["ownershipAssets"]["4"]["low"][0]
    asset = ROOT / frame["path"]
    if digest(asset) != frame["sha256"]:
        raise ValueError("The shared disputed-area mask has changed")
    pixels = np.asarray(Image.open(asset).convert("RGB"))
    mask = (pixels[:, :, 0] == 255) & (pixels[:, :, 1] == 255)
    step = manifest["grid"]["step"] * manifest["qualityTiers"]["low"]["stride"]
    north = manifest["grid"]["north"]
    spans = {}
    for y, row in enumerate(mask):
        if row.any():
            sides = np.flatnonzero(np.diff(np.pad(row.astype("int8"), (1, 1)))).tolist()
            spans[str(y)] = sides
    return {"north": north, "step": step, "spans": spans}


def compile_atlas(cache, layers):
    wdi = cache / "global/wdi-wide.csv"
    if not wdi.exists():
        wdi.parent.mkdir(parents=True, exist_ok=True)
        with urlopen(WDI_URL, timeout=90) as response, zipfile.ZipFile(
            io.BytesIO(response.read())
        ) as source:
            member = next(
                name
                for name in source.namelist()
                if name.startswith("API_") and name.endswith(".csv")
            )
            wdi.write_bytes(source.read(member))
    approved = json.loads((Path(__file__).parent / "world-source.json").read_text())
    if digest(wdi) != approved["sha256"]:
        raise ValueError(
            "World Bank input changed. Review before updating the snapshot."
        )
    with wdi.open(encoding="utf-8-sig") as handle:
        for _ in range(4):
            next(handle)
        rates = {
            r["Country Code"]: float(r[str(YEAR)])
            for r in csv.DictReader(handle)
            if r["Indicator Code"] == "VC.IHR.PSRC.P5" and r[str(YEAR)]
        }
    if not rates:
        raise ValueError("No 2022 national observations")
    sdg = cache / "global/sdg.json"
    if not sdg.exists():
        with urlopen(approved["sdg"]["url"], timeout=90) as response:
            sdg.write_bytes(response.read())
    if digest(sdg) != approved["sdg"]["sha256"]:
        raise ValueError(
            "UNdata SDG input changed. Review before updating the snapshot."
        )
    reports = json.loads(sdg.read_text())
    if reports["totalPages"] != 1 or len(reports["data"]) != reports["totalElements"]:
        raise ValueError("Incomplete UN SDG extract")
    supplementary = {}
    for r in reports["data"]:
        if (
            r["series"] == "VC_IHR_PSRC"
            and r["timePeriodStart"] == YEAR
            and r["dimensions"] == {"Sex": "BOTHSEX", "Reporting Type": "G"}
            and r["attributes"] == {"Nature": "C", "Units": "PER_100000_POP"}
        ):
            # Bangladesh reports murder cases here. A case may contain several victims.
            if any("murder cases" in text.lower() for text in r["footnotes"]):
                continue
            supplementary["ne-" + r["geoAreaCode"].zfill(3)] = (
                float(r["value"]),
                r["source"],
            )
    OUT.mkdir(parents=True, exist_ok=True)
    adapters = json.loads((Path(__file__).parent / "country-layers.json").read_text())
    adapters["oecd"] = json.loads(
        (Path(__file__).parent / "oecd-boundaries.json").read_text()
    )["countries"].keys()
    for group, countries in adapters.items():
        for iso in countries:
            if not (layers / group / (iso + ".json")).is_file():
                raise ValueError(
                    f"Missing normalized input {group}/{iso}. Run its source adapter."
                )
    geography = list(country_shapes())
    codes = {}
    for key, _ in geography:
        match = pycountry.countries.get(numeric=key.removeprefix("ne-"))
        codes[key] = match.alpha_3 if match else None
    window, observations = latest_national(cache, codes)
    latest_dir = layers / "latest"
    candidate_files = set(json.loads((latest_dir / "index.json").read_text())["files"])
    candidate_files.add("BRA-homicide.json")
    for file in candidate_files:
        if not (latest_dir / file).is_file():
            raise ValueError(f"Missing dated local observations: {file}")
    country_list = {}
    tiles = set()
    used = set()
    islands = []
    for unit, geo in geography:
        iso = codes[unit]
        rate = rates.get(iso)
        parts = list(polygons(geo))
        if not parts:
            continue
        centre = max(parts, key=lambda p: p.area).representative_point()
        entry = {
            "iso": iso,
            "rate": rate,
            "point": [round(centre.x, 4), round(centre.y, 4)],
        }
        if rate is None and unit in supplementary:
            rate, reporter = supplementary[unit]
            entry.update(rate=rate, nationalSource="unsd", nationalReporter=reporter)
        baseline = {
            k: entry[k]
            for k in ("rate", "nationalSource", "nationalReporter")
            if k in entry
        }
        latest = observations.get(unit)
        for k in ("rate", "nationalSource", "nationalReporter"):
            entry.pop(k, None)
        entry["rate"] = latest["rate"] if latest else None
        if latest:
            entry.update(year=latest["year"], nationalSource=latest["source"])
            if latest.get("method"):
                entry["nationalMethod"] = latest["method"]
            if latest.get("reporter"):
                entry["nationalReporter"] = latest["reporter"]
        entry["baseline"] = baseline
        country_list[unit] = entry
        if not iso:
            continue
        for metric, directories in [
            ("homicide", ["regional", "americas", "oecd"]),
            ("us-violent", ["domestic"]),
        ]:
            options = [
                layers / group / (iso + ".json")
                for group in directories
                if iso in adapters[group]
            ]
            source = next((p for p in options if p.exists()), None)
            if source is None:
                continue
            candidate_file = f"{iso}-{metric}.json"
            updates = (
                json.loads((latest_dir / candidate_file).read_text())
                if candidate_file in candidate_files
                else {}
            )
            info, extra_islands, local_tiles = compile_pack(
                source, iso, metric, geo, updates, window, cache
            )
            used.add(source)
            tiles.update(local_tiles)
            entry[metric] = info
            islands.extend({**island, "country": unit} for island in extra_islands)
    disputes = disputed_cells()
    dump(
        OUT / "world.json",
        {
            "year": YEAR,
            "countries": country_list,
            "window": window,
            "nationalSources": NATIONAL_SOURCES,
            "palette": PALETTE,
            "missingColor": MISSING,
            "scales": SCALES,
            "disputed": disputes,
            "locator": country_locator(),
            "islands": islands,
        },
    )
    expected = {
        f'./{v[k]["file"]}' for v in country_list.values() for k in SCALES if k in v
    }
    for existing in OUT.glob("*-*.json"):
        if "./" + existing.name not in expected and existing.name not in tiles:
            existing.unlink()
    review = json.loads((Path(__file__).parent / "coverage-notes.json").read_text())
    with (OUT / "coverage.csv").open("w", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(
            [
                "Mundus country ID",
                "ISO alpha-3",
                "Selected national year",
                "Earliest local year",
                "Latest local year",
                "2022 national rate",
                "National homicide victims per 100000",
                "Regional sources",
                "Geographic levels",
                "Areas",
                "Areas with rate",
                "Areas with rate in 2022",
                "Domestic violent crime available",
                "National series",
                "National estimation method",
                "Coverage status",
                "International series checked",
                "Local source review",
                "Domestic areas with rate",
                "Domestic areas with rate in 2022",
            ]
        )
        for unit, c in sorted(country_list.items()):
            pack = c.get("homicide", {})
            writer.writerow(
                [
                    unit,
                    c["iso"],
                    c.get("year"),
                    pack.get("firstYear"),
                    pack.get("lastYear"),
                    c["baseline"]["rate"],
                    c["rate"],
                    pack.get("source"),
                    "/".join(pack.get("levels", [])),
                    pack.get("units", 0),
                    pack.get("withRate", 0),
                    pack.get("baselineWithRate", 0),
                    "us-violent" in c,
                    (
                        NATIONAL_SOURCES[c["nationalSource"]]["en"]
                        if c["rate"] is not None
                        else ""
                    ),
                    c.get("nationalMethod"),
                    (
                        "regional"
                        if pack
                        else (
                            "national only"
                            if c["rate"] is not None
                            else "no matched victim rate within year window"
                        )
                    ),
                    "WDI VC.IHR.PSRC.P5; UNSD SDG 16.1.1; WHO homicide mortality; OECD Regional Safety",
                    review.get(
                        c["iso"],
                        (
                            "See regional source notes"
                            if pack
                            else "No additional country-specific source integrated"
                        ),
                    ),
                    c.get("us-violent", {}).get("withRate"),
                    c.get("us-violent", {}).get("baselineWithRate"),
                ]
            )
    notice = [
        f"Mundus · Violent Crime Atlas · {window['start']}–{window['end']}; fixed 2022 edition also available.",
        "",
        "National homicide rates: United Nations Office on Drugs and Crime, distributed in World Development Indicators, World Bank (CC BY 4.0).",
        WDI_PAGE,
        "World Health Organization 2026 data.who.int, Mortality rate due to homicide (per 100 000 population) [Indicator]. Accessed 7 December 2026. CC BY 4.0 with WHO data terms: https://data.who.int/about/data/terms-and-conditions",
        "https://data.who.int/indicators/i/60A0E76/361734E",
        "https://creativecommons.org/licenses/by/4.0/",
        "Additional national observations: UNdata, UNSD Global SDG Indicators Database, indicator 16.1.1, both sexes, selected years.",
        approved["sdg"]["url"],
        approved["sdg"]["licenseUrl"],
        "Country outlines: Natural Earth 1:50m, public domain; Mundus boundary view. Hatching uses the Mundus disputed-area mask.",
        "The derived globe vector surfaces are distributed under CC BY-SA 4.0. Local statistics and boundaries retain the specific terms below.",
        "https://creativecommons.org/licenses/by-sa/4.0/",
        "Mundus matched administrative codes, simplified geography, aggregated counts where stated, and calculated rates from local populations when necessary.",
        "",
    ]
    for p in sorted(used):
        raw = json.loads(p.read_text())
        for info in [raw["sourceInfo"], *raw.get("sources", {}).values()]:
            notice.extend(
                [
                    p.stem + " · " + info["label"],
                    info["url"],
                    info["license"],
                    info.get("noteEn", ""),
                    "",
                ]
            )
    for file in sorted(candidate_files):
        additions = json.loads((latest_dir / file).read_text())
        for info in additions["sources"].values():
            notice.extend(
                [
                    file.removesuffix(".json") + " · " + info["label"],
                    info["url"],
                    info["license"],
                    info.get("noteEn", ""),
                    "",
                ]
            )
    for note in sorted((ROOT / "docs/data").glob("crime-*.md")):
        if note.stem != "crime-atlas":
            notice.extend(["", note.read_text()])
    (OUT / "SOURCES.txt").write_text("\n".join(notice).rstrip() + "\n")
    from surface import build_surface

    build_surface(OUT)
    for retired in ("world.png", "us-violent.png"):
        (OUT / retired).unlink(missing_ok=True)
    return country_list, used


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--layers", type=Path, required=True)
    args = parser.parse_args()
    countries, used = compile_atlas(args.cache, args.layers)
    files = {
        p.name: digest(p)
        for p in sorted(OUT.glob("*"))
        if p.is_file() and p.suffix in {".json", ".png", ".csv", ".txt", ".bin"}
    }
    dump(
        ROOT / "src/data/manifests/crime-atlas.json",
        {
            "year": YEAR,
            "sources": [
                "world-bank-wdi",
                "unsd-sdg-16-1-1",
                "who-global-health-estimates",
                "national-statistical-offices",
                "oecd-regions",
            ],
            "assets": files,
        },
    )
    print(
        f'{len(countries)} mapped units, {sum(v["rate"] is not None for v in countries.values())} national observations, {len(used)} regional / domestic packs.'
    )
