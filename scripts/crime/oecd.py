#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["shapely==2.1.2", "pyshp==2.3.1", "pyproj==3.7.2"]
# ///
"""Build country polygon layers from OECD rates and reviewed, licensed boundaries."""

import argparse
import csv
from collections import defaultdict
import hashlib
import io
import json
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

import shapefile
from pyproj import Transformer

from shapely import make_valid, union_all
from shapely.geometry import MultiPolygon, mapping, shape
from shapely.geometry.polygon import orient
from shapely.ops import transform

HERE = Path(__file__).resolve().parent
DATASET_URL = "https://data-explorer.oecd.org/vis?df%5Bag%5D=OECD.CFE.EDS&df%5Bid%5D=DSD_REG_SOC%40DF_SAFETY&df%5Bvs%5D=2.4"
RATE_URL = "https://sdmx.oecd.org/public/rest/data/OECD.CFE.EDS,DSD_REG_SOC@DF_SAFETY,2.4/A....HOMIC._T._T.CS_10P5PS?startPeriod=2022&endPeriod=2022"
RATE_ACCEPT = "application/vnd.sdmx.data+csv;version=1.0.0;labels=both"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_input(cache, filename, url, accept="*/*"):
    target = cache / filename
    if target.is_file():
        return target.read_bytes()
    with urlopen(
        Request(url, headers={"Accept": accept, "User-Agent": "Mundus data rebuild"}),
        timeout=120,
    ) as response:
        data = response.read()
    return data


def cache_checked(cache, filename, data):
    path = cache / filename
    if not path.is_file():
        path.write_bytes(data)


def read_rates(cache, expected):
    filename = "labels-native.csv"
    data = read_input(cache, filename, RATE_URL, RATE_ACCEPT)
    rates = {}
    for raw in csv.DictReader(io.StringIO(data.decode("utf-8-sig"))):
        row = {key.split(":")[0]: value for key, value in raw.items()}
        level = row["TERRITORIAL_LEVEL"].split(":")[0]
        if level not in {"TL2", "TL3"}:
            continue
        if (
            row["TIME_PERIOD"],
            row["MEASURE"].split(":")[0],
            row["UNIT_MEASURE"].split(":")[0],
            row["AGE"].split(":")[0],
            row["SEX"].split(":")[0],
        ) != ("2022", "HOMIC", "CS_10P5PS", "_T", "_T"):
            raise ValueError("Unexpected OECD rate dimension")
        country = row["COUNTRY"].split(":")[0]
        region, _, name = row["REF_AREA"].partition(": ")
        value = row["OBS_VALUE"]
        key = (country, level, region)
        if key in rates:
            raise ValueError(f"Duplicate rate for {key}")
        rates[key] = (name, value, row["OBS_STATUS"].split(":")[0])
    # SDMX does not guarantee row order, so pin the decoded records.
    canonical = json.dumps(
        sorted(([*k, *v] for k, v in rates.items())),
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode()
    if digest(canonical) != expected:
        raise ValueError("OECD rate snapshot changed")
    cache_checked(cache, filename, data)
    return rates


def polygon_parts(geom):
    if geom.geom_type == "Polygon":
        return [geom]
    if geom.geom_type in {"MultiPolygon", "GeometryCollection"}:
        return [part for member in geom.geoms for part in polygon_parts(member)]
    return []


def index_shapes(cache, sources):
    geometries = {}
    for key, spec in sources.items():
        raw = read_input(cache, spec["file"], spec["url"])
        if digest(raw) != spec["sha256"]:
            raise ValueError(f"Boundary input changed: {key}")
        cache_checked(cache, spec["file"], raw)
        if key == "mideplan":
            with ZipFile(io.BytesIO(raw)) as archive:
                stem = "regiones_planificacion_mideplan_2024"
                project = Transformer.from_crs(
                    archive.read(stem + ".prj").decode(), "EPSG:4326", always_xy=True
                )
                with shapefile.Reader(
                    shp=io.BytesIO(archive.read(stem + ".shp")),
                    shx=io.BytesIO(archive.read(stem + ".shx")),
                    dbf=io.BytesIO(archive.read(stem + ".dbf")),
                ) as regions:
                    for entry in regions.iterShapeRecords():
                        geometry = transform(
                            project.transform, shape(entry.shape.__geo_interface__)
                        )
                        geometries[f"{key}/{entry.record['fid']}"] = mapping(geometry)
            continue
        features = json.loads(raw)["features"]
        for feature in features:
            props = feature["properties"]
            identifier = props[spec["idField"]]
            if identifier in (None, ""):
                continue
            uid = f"{key}/{identifier}"
            if uid in geometries:
                raise ValueError(f"Duplicate geometry {uid}")
            if identifier in spec.get("splitParts", []):
                if feature["geometry"]["type"] != "MultiPolygon":
                    raise ValueError(f"Expected multipart island geometry: {uid}")
                for index, rings in enumerate(feature["geometry"]["coordinates"]):
                    geometries[f"{uid}#{index}"] = {
                        "type": "Polygon",
                        "coordinates": rings,
                    }
            else:
                geometries[uid] = feature["geometry"]
    return geometries


def region_geometry(members, geometries):
    parts = []
    for member in members:
        g = shape(geometries[member])
        parts.extend(polygon_parts(g if g.is_valid else make_valid(g)))
    g = union_all(parts) if len(members) > 1 else MultiPolygon(parts)
    polygons = [orient(p, sign=1) for p in polygon_parts(g) if not p.is_empty]
    if not polygons:
        raise ValueError(f"No polygon in {members}")
    geom = MultiPolygon(polygons)
    point = max(polygons, key=lambda p: p.area).representative_point()
    return mapping(geom), [round(point.x, 5), round(point.y, 5)]


def build(cache, output):
    cache.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    contract = json.loads((HERE / "oecd-boundaries.json").read_text())
    rates = read_rates(cache, contract["rateSha256"])
    geometries = index_shapes(cache, contract["sources"])
    regions = defaultdict(list)
    with (HERE / "oecd-regions.tsv").open() as source:
        for row in csv.DictReader(source, delimiter="\t"):
            regions[row["country"]].append(row)
    if regions.keys() != contract["countries"].keys():
        raise ValueError("Region table and source credits disagree")
    for iso, country in contract["countries"].items():
        features = []
        used = set()
        for region in regions[iso]:
            identifier, name, level = (
                region["region_id"],
                region["name"],
                region["level"],
            )
            members = region["members"].split(";")
            if used.intersection(members):
                raise ValueError(f"Geometry allocated twice within {iso}: {members}")
            used.update(members)
            row = rates.get((iso, level, identifier))
            geom, point = region_geometry(members, geometries)
            props = {
                "id": identifier,
                "name": name,
                "level": f"OECD {level}" if level in {"TL2", "TL3"} else level,
                "rate": float(row[1])
                if row and row[1] != "" and row[2] == "A"
                else None,
                "source": "oecd",
                "point": point,
            }
            features.append({"type": "Feature", "properties": props, "geometry": geom})
        info = {
            "label": "OECD · Safety – Regions",
            "url": DATASET_URL,
            "license": country["credit"],
            "boundaryUrl": country["boundaryUrl"],
            "licenseUrl": country["licenseUrl"],
            "noteEn": "OECD reports the rate per 100,000 people. The published rate may be rounded.",
            "noteZh": "OECD 公布每十万人受害率，数值可能经过四舍五入。",
        }
        if iso == "ISR":
            info["noteEn"] += (
                " The Northern District includes another category in the OECD source and is unavailable here."
            )
            info["noteZh"] += " 北部区的原始统计混入另一类别，此处留空。"
        layer = {"type": "FeatureCollection", "sourceInfo": info, "features": features}
        target = output / f"{iso}.json"
        temporary = target.with_suffix(".tmp")
        temporary.write_text(
            json.dumps(
                layer, ensure_ascii=False, allow_nan=False, separators=(",", ":")
            )
            + "\n"
        )
        temporary.replace(target)
        print(
            iso,
            sum(f["properties"]["rate"] is not None for f in features),
            "/",
            len(features),
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--cache", type=Path, default=Path("/tmp/mundus-crime-input/oecd")
    )
    parser.add_argument(
        "--output", type=Path, default=Path("/tmp/mundus-crime-layers/oecd")
    )
    args = parser.parse_args()
    build(args.cache, args.output)
