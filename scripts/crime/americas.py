#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl==3.1.5", "pyshp==2.3.1", "shapely==2.1.2"]
# ///
"""Build 2022 American subnational observations from the sources in americas-sources.json."""

import argparse
from collections import Counter
import csv
import hashlib
import io
import re
import json
import unicodedata
from pathlib import Path
from zipfile import ZipFile

import openpyxl
import shapefile
from shapely import coverage_simplify, get_parts, make_valid, to_geojson, union_all
from shapely.geometry import shape

HERE = Path(__file__).resolve().parent


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def source_file(cache, key):
    source = json.loads((HERE / "americas-sources.json").read_text())[key]
    path = cache / source["file"]
    if digest(path) != source["sha256"]:
        raise ValueError(f"{path.name}: source differs from the reviewed 2022 input")
    return path


def polygons(archive, basename, encoding="utf-8"):
    with ZipFile(archive) as z:
        matches = [
            p[:-4]
            for p in z.namelist()
            if p.endswith(".shp")
            and p.split("/")[-1].lower() == basename.lower() + ".shp"
        ]
        if len(matches) != 1:
            raise ValueError(f"{archive.name}: {basename} shape absent or ambiguous")
        base = matches[0]
        reader = shapefile.Reader(
            **{
                ext: io.BytesIO(z.read(f"{base}.{ext}"))
                for ext in ("shp", "shx", "dbf")
            },
            encoding=encoding,
        )
        for sr in reader.iterShapeRecords():
            yield sr.record.as_dict(), shape(sr.shape.__geo_interface__)


def feature(code, name, level, geometry, source, rate, **statistics):
    if not geometry.is_valid:
        geometry = make_valid(geometry)
    if geometry.geom_type == "GeometryCollection":
        geometry = union_all(
            [
                p
                for p in get_parts(geometry)
                if p.geom_type in ("Polygon", "MultiPolygon")
            ]
        )
    if geometry.is_empty or geometry.geom_type not in ("Polygon", "MultiPolygon"):
        raise ValueError(f"{code}: no polygon geometry")
    return {
        "type": "Feature",
        "properties": {
            "id": str(code),
            "name": name,
            "level": level,
            "source": source,
            "rate": rate,
            **statistics,
        },
        "geometry": json.loads(to_geojson(geometry)),
    }


def write_layer(out, iso, features, info, sources=None):
    features = sorted(features, key=lambda f: f["properties"]["id"])
    if not features or len({f["properties"]["id"] for f in features}) != len(features):
        raise ValueError(f"{iso}: empty layer or duplicate regional identifiers")
    for f in features:
        v = f["properties"]
        rate = v["rate"]
        if rate is not None and not (0 <= rate < 100_000):
            raise ValueError(f"{iso}/{v['id']}: invalid rate")
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{iso}.json"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "sourceInfo": info,
                **({"sources": sources} if sources else {}),
                "features": features,
            },
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":"),
        )
    )
    tmp.replace(path)
    print(
        f"{path}: {sum(f['properties']['rate'] is not None for f in features)}/{len(features)} rates"
    )


def build_usa(cache, layers):
    wb = openpyxl.load_workbook(
        source_file(cache, "usCounts"), read_only=True, data_only=True
    )
    rows = {
        re.sub(r"\d+", "", r[0]).strip(): r
        for r in wb.active.values
        if isinstance(r[0], str) and r[1] == 2022
    }
    geos = {
        row["STATEFP"]: (row["NAME"], geom)
        for row, geom in polygons(
            source_file(cache, "usShapes"), "cb_2022_us_state_20m"
        )
        if int(row["STATEFP"]) <= 56
    }
    if len(geos) != 51 or not all(name in rows for name, _ in geos.values()):
        raise ValueError("FBI and Census must match all 50 states and DC")
    src = "fbi-cius"
    h = []
    all_violent = []
    for k, (name, geom) in geos.items():
        r = rows[name]
        pop = int(r[2])
        for count_col, rate_col, units, dest in [
            (3, 4, "cases", all_violent),
            (5, 6, "victims", h),
        ]:
            count = int(r[count_col])
            published = float(r[rate_col])
            if abs(published - count / pop * 100000) > 0.05001:
                raise ValueError(f"{name}: published rate conflicts with counts")
            dest.append(
                feature(
                    k,
                    name,
                    "state",
                    geom,
                    src,
                    published,
                    **{units: count, "population": pop},
                )
            )
    info = {
        "label": "FBI, Crime in the United States 2023, Table 4 (2022 rows) · U.S. Census Bureau",
        "url": "https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/downloads",
        "license": "U.S. federal public domain; Census boundaries CC0.",
    }
    write_layer(
        layers / "americas",
        "USA",
        h,
        {
            **info,
            "noteEn": "FBI state estimates of murder and nonnegligent manslaughter. Includes estimates for missing agency reports.",
            "noteZh": "FBI 州级谋杀及非过失杀人估计，含对警务机构缺报的估算。",
        },
    )
    write_layer(
        layers / "domestic",
        "USA",
        all_violent,
        {
            **info,
            "noteEn": "FBI violent crime comprises murder and nonnegligent manslaughter, rape, robbery and aggravated assault. Includes estimates for missing agency reports.",
            "noteZh": "FBI 暴力犯罪包括谋杀及非过失杀人、强奸、抢劫与严重袭击，含对警务机构缺报的估算。",
        },
    )


def name_key(text):
    folded = unicodedata.normalize("NFD", text.lower().replace(" (cd)", ""))
    return "".join(c for c in folded if c.isascii() and c.isalnum())


def build_col(cache, layers):
    # The 2022 archive has empty PCODE cells. Match the department and municipality
    # together, with the few historical spelling variants recorded explicitly.
    aliases = {
        ("antioquia", "sanvicente"): "sanvicenteferrer",
        ("cordoba", "sanandressotavento"): "sanandresdesotavento",
        ("magdalena", "chibolo"): "chivolo",
        ("sucre", "toluviejo"): "sanjosedetoluviejo",
        ("tolima", "mariquita"): "sansebastiandemariquita",
    }
    workbook = openpyxl.load_workbook(
        source_file(cache, "colPopulation"), read_only=True, data_only=True
    )
    table = workbook["COL_ADM2_POP_2022"].values
    fields = next(table)
    people = {}
    for cells in table:
        row = dict(zip(fields, cells))
        department = name_key(row["ADM1_NAME"])
        town = name_key(row["ADM2_NAME"])
        if department == "archipielagodesanandres":
            department = "archipielagodesanandresprovidenciaysantacatalina"
        key = (department, aliases.get((department, town), town))
        if key in people or row["year"] != 2022 or row["T_TL"] < 0:
            raise ValueError(f"Unexpected Colombian population row: {key}")
        people[key] = int(row["T_TL"])
    counts = {
        r["cod_muni"]: int(r["victims"])
        for r in json.loads(source_file(cache, "colCounts").read_text())
    }
    if sum(counts.values()) != 13536 or len(people) != 1122:
        raise ValueError("Colombian inputs disagree with the 2022 national controls")
    shapes = list(
        polygons(source_file(cache, "colShapes"), "col_admbnda_adm2_mgn_20200416")
    )
    # Simplify shared edges as a coverage, so neighbouring fills share vertices.
    # DANE's parts already use WGS84 longitude/latitude, so this tolerance is degrees.
    # Mapiripana was incorporated into Barrancominas in 2019. The gazetteer
    # still draws it separately, and its population row explicitly contains zero.
    old_code = "CO94663"
    successor = "CO94343"
    old_geometry = next(g for r, g in shapes if r["ADM2_PCODE"] == old_code)
    if people.pop(("guainia", "mapiripana")) != 0 or old_code[2:] in counts:
        raise ValueError("Review the inputs for the former Mapiripana area")
    shapes = [
        (r, union_all([g, old_geometry]) if r["ADM2_PCODE"] == successor else g)
        for r, g in shapes
        if r["ADM2_PCODE"] != old_code
    ]
    simplified = coverage_simplify([g for _, g in shapes], 0.005)
    layer = []
    for (r, _), g in zip(shapes, simplified):
        code = r["ADM2_PCODE"].removeprefix("CO")
        name = r["ADM2_ES"]
        key = (name_key(r["ADM1_ES"]), name_key(name))
        population = people.pop(key)
        victims = counts.pop(code, None)
        rate = round(victims / population * 100000, 4) if victims is not None else None
        layer.append(
            feature(
                code,
                name,
                "municipality",
                g,
                "col-mindefensa",
                rate,
                population=population,
                **({"victims": victims} if victims is not None else {}),
            )
        )
    if people or counts:
        raise ValueError("Unmatched Colombian municipalities")
    info = {
        "label": "Ministerio de Defensa Nacional (SIEDCO) · DANE · OCHA/HDX",
        "url": "https://www.datos.gov.co/Seguridad-y-Defensa/HOMICIDIO/m8fd-ahd9/about_data",
        "license": "Colombian homicide statistics and derived rates: CC BY-SA 4.0. DANE polygons and population redistributed through HDX: CC BY 3.0 IGO.",
        "noteEn": "Police-recorded intentional homicide, counted by place of the event. Municipalities absent from the event register have no published count here.",
        "noteZh": "按事件发生地统计警务记录中的故意杀人受害者。案件表未列出的市镇显示为缺数据。",
    }
    write_layer(layers / "americas", "COL", layer, info)


def municipal_topology(topology):
    """Decode the quantized, delta-encoded TopoJSON arcs without rounding shared edges."""
    sx, sy = topology["transform"]["scale"]
    ox, oy = topology["transform"]["translate"]
    arcs = []
    for encoded in topology["arcs"]:
        x = y = 0
        coordinates = []
        for dx, dy in encoded:
            x += dx
            y += dy
            coordinates.append((x * sx + ox, y * sy + oy))
        arcs.append(coordinates)

    def ring(refs):
        coordinates = []
        for r in refs:
            points = arcs[r] if r >= 0 else list(reversed(arcs[~r]))
            coordinates.extend(points if not coordinates else points[1:])
        return coordinates

    for obj in topology["objects"]["muni"]["geometries"]:
        if obj["type"] == "Polygon":
            coordinates = [ring(rs) for rs in obj["arcs"]]
        elif obj["type"] == "MultiPolygon":
            coordinates = [[ring(rs) for rs in poly] for poly in obj["arcs"]]
        else:
            raise ValueError("Expected municipal polygons")
        yield (
            obj["properties"],
            shape({"type": obj["type"], "coordinates": coordinates}),
        )


def mexican_police_counts(cache):
    wb = openpyxl.load_workbook(
        source_file(cache, "mxPolice"), read_only=True, data_only=True
    )
    counts = {}
    names = {}
    for sheet in wb.worksheets:
        rows = list(sheet.values)
        state = sheet.title[:2]
        name = rows[5][1].removesuffix(", 2022")
        cats = {
            str(row[1]): int(row[-1]) for row in rows if str(row[1]) in {"1.1.1", "1.3"}
        }
        if len(cats) != 2:
            raise ValueError(f"{name}: missing intentional homicide or feminicide")
        counts[state] = sum(cats.values())
        names[state] = name
    national = counts.pop("Ví")
    del names["Ví"]
    if sum(counts.values()) != national or national != 31971 or len(counts) != 32:
        raise ValueError("SESNSP state counts disagree with the 2022 national table")
    return counts, names


def build_mex(cache, layers):
    police, names = mexican_police_counts(cache)
    with source_file(cache, "mxPopulation").open() as f:
        pop = {r["cvegeo"].zfill(5): int(r["2022"]) for r in csv.DictReader(f)}
    shapes = json.loads(source_file(cache, "mxShapes").read_text())
    counts = Counter()
    deaths = Counter()
    located = Counter()
    with ZipFile(source_file(cache, "mxHealth")) as z:
        with z.open(
            "conjunto_de_datos/conjunto_de_datos_defunciones_registradas_2022.csv"
        ) as raw:
            for row in csv.DictReader(io.TextIOWrapper(raw, encoding="latin1")):
                if not "X85" <= row["causa_def"][:3] <= "Y09":
                    continue
                state = row["ent_ocurr"].zfill(2)
                municipality = row["ent_ocules"].zfill(2) + row["mun_ocules"].zfill(3)
                deaths[state] += 1
                if municipality in pop:
                    counts[municipality] += 1
                    located[state] += 1
    if sum(deaths.values()) != 33287 or sum(counts.values()) != 20212:
        raise ValueError("INEGI homicide or geocoding controls changed")
    # Check whether the injury municipality is observable for people who died in
    # each state, and whether its injury-place count reconciles with the independent
    # police state figure. This avoids allocating unknown locations to municipalities.
    city_states = {
        state
        for state in police
        if located[state] / deaths[state] >= 0.95
        and sum(n for k, n in counts.items() if k.startswith(state)) == police[state]
    }
    if city_states != {"22"}:
        raise ValueError("Re-review eligibility for municipal-level Mexico data")
    seen = set()
    features = []
    for state, topology in sorted(shapes.items()):
        units = list(municipal_topology(topology))
        state_geometry = []
        state_population = 0
        for props, geo in units:
            k = props["cvegeo"]
            n = pop[k]
            seen.add(k)
            state_population += n
            if state in city_states:
                count = counts.get(k)
                rate = round(count / n * 100000, 4) if count is not None else None
                features.append(
                    feature(
                        k,
                        props["nombre"],
                        "municipality",
                        geo,
                        "mx-inegi",
                        rate,
                        population=n,
                        **({"victims": count} if count is not None else {}),
                    )
                )
            else:
                state_geometry.append(geo if geo.is_valid else make_valid(geo))
        if state not in city_states:
            features.append(
                feature(
                    state,
                    names[state],
                    "state",
                    union_all(state_geometry),
                    "mx-sesnsp",
                    round(police[state] / state_population * 100000, 4),
                    victims=police[state],
                    population=state_population,
                )
            )
    if seen != set(pop) or len(seen) != 2475:
        raise ValueError("Mexican INEGI and CONAPO municipal codes differ")
    srcs = {
        "mx-sesnsp": {
            "label": "SESNSP, Víctimas del fuero común 2022 · CONAPO · INEGI",
            "url": "https://www.gob.mx/sesnsp/documentos/historico-de-victimas-y-unidades-robadas",
            "license": "SESNSP and CONAPO: CC BY 4.0. INEGI Open Use Terms; webrek cartographic processing: MIT, Copyright (c) 2026 webrek.",
            "noteEn": "State prosecutor records; victims of intentional homicide and femicide, counted in separate official categories. Midyear projected population.",
            "noteZh": "州检察机关登记的故意杀人与杀害女性两项受害人数之和。人口使用年中估算。",
        },
        "mx-inegi": {
            "label": "INEGI, Estadísticas de Defunciones Registradas 2022 · CONAPO",
            "url": "https://www.inegi.org.mx/programas/edr/",
            "license": "INEGI Open Use Terms. CONAPO: CC BY 4.0. webrek cartographic processing: MIT, Copyright (c) 2026 webrek.",
            "noteEn": "2022 registered assault deaths by municipality of injury. In Querétaro 188/192 people who died there had a usable injury municipality. Nationwide 39.3% lacked one. The 186 victims located in this state match the prosecutor total.",
            "noteZh": "按致伤地统计 2022 年登记的他杀死亡。克雷塔罗州内死亡 192 人，其中 188 人有可用致伤市；全国 39.3% 无可用致伤市。全国档案定位至该州的 186 人与检察机关总数一致。",
        },
    }
    info = {
        **srcs["mx-sesnsp"],
        "label": "SESNSP · INEGI · CONAPO",
        "noteEn": "State prosecutor counts; Querétaro municipalities use INEGI assault deaths by injury location.",
        "noteZh": "州级取检察机关受害人数，克雷塔罗州下钻到按致伤地统计的市级死亡登记。",
    }
    write_layer(layers / "americas", "MEX", features, info, srcs)


def arg_rows(filename, encoding):
    with filename.open(encoding=encoding, newline="") as stream:
        return [
            r
            for r in csv.DictReader(stream, delimiter=";")
            if r["anio"] == "2022" and r["codigo_delito_snic_id"] == "1"
        ]


def argentina_value(row):
    if (
        row is None
        or row["cantidad_victimas"] in {"", "NA"}
        or row["tasa_victimas"] in {"", "NA"}
    ):
        return None, {}
    return round(float(row["tasa_victimas"].replace(",", ".")), 4), {
        "victims": int(row["cantidad_victimas"])
    }


def build_arg(cache, layers):
    provincial = {
        r["provincia_id"]: r
        for r in arg_rows(source_file(cache, "arProvince"), "latin1")
    }
    if (
        len(provincial) != 24
        or sum(int(r["cantidad_victimas"]) for r in provincial.values()) != 1957
    ):
        raise ValueError("SNIC provincial rows disagree with the 2022 release")
    sub = arg_rows(source_file(cache, "arDepartments"), "utf8")
    geo = json.loads(source_file(cache, "arShapes").read_text())["features"]
    has_boundary = {f["properties"]["id"] for f in geo}
    # Argentina's Georef includes two claimed territories, outside the reporting
    # jurisdictions of the system. Keep the 2022 dataset on administered land.
    geo = [
        f
        for f in geo
        if f["properties"]["nombre"]
        not in {"Antártida Argentina", "Islas del Atlántico Sur"}
    ]
    counts = {}
    subtotals = Counter()
    unknown = Counter()
    for record in sub:
        province = record["provincia_id"]
        code = record["departamento_id"]
        victims = int(record["cantidad_victimas"])
        subtotals[province] += victims
        if province == "02":
            continue
        if code.endswith("999") or record["departamento_nombre"] == "NA":
            unknown[province] += victims
            continue
        # Legacy or divergent SNIC identifiers; the source names and parent province agree exactly.
        code = {
            "06058": "06658",
            "06217": "06218",
            "94007": "94008",
            "94014": "94015",
        }.get(code, code)
        if code in counts:
            raise ValueError(f"Ambiguous SNIC rows for {code}")
        if code not in has_boundary:
            if victims:
                raise ValueError(
                    f"Unlocated SNIC count: {code} {record['departamento_nombre']}"
                )
            continue
        counts[code] = record
    features = []
    by_province = {}
    for f in geo:
        by_province.setdefault(f["properties"]["provincia"]["id"], []).append(f)
    for province, region in by_province.items():
        official = provincial[province]
        province_total = int(official["cantidad_victimas"])
        # If the detailed returns do not reconcile with the province or lose more
        # than 5% of cases to unknown location, use the directly published province.
        coarse = (
            province == "02"
            or subtotals[province] != province_total
            or (province_total and unknown[province] / province_total > 0.05)
        )
        if coarse:
            rate, stats = argentina_value(official)
            name = region[0]["properties"]["provincia"]["nombre"]
            geom = union_all([make_valid(shape(f["geometry"])) for f in region])
            features.append(
                feature(
                    province,
                    name,
                    "city" if province == "02" else "province",
                    geom,
                    "arg-snic",
                    rate,
                    **stats,
                )
            )
            continue
        for f in region:
            props = f["properties"]
            code = props["id"]
            rate, stats = argentina_value(counts.get(code))
            features.append(
                feature(
                    code,
                    props["nombre"],
                    "department",
                    shape(f["geometry"]),
                    "arg-snic",
                    rate,
                    **stats,
                )
            )
    info = {
        "label": "Ministerio de Seguridad Nacional, SNIC · Servicio Georef – argentina.gob.ar/georef · IGN",
        "url": "https://www.datos.gob.ar/dataset/seguridad-snic---departamental-estadisticas-criminales-republica-argentina-por-departamentos",
        "license": "SNIC and Servicio Georef: CC BY 4.0.",
        "noteEn": "Police-recorded intentional homicide victims. The rate and denominator method are published by SNIC. Buenos Aires city uses its citywide rate.",
        "noteZh": "警务记录的故意杀人受害者，率和人口分母方法由 SNIC 公布。布宜诺斯艾利斯市使用全市官方值。",
    }
    write_layer(layers / "americas", "ARG", features, info)


def build_per(cache, layers):
    workbook = openpyxl.load_workbook(
        source_file(cache, "peHomicide"), read_only=True, data_only=True
    )
    population_book = openpyxl.load_workbook(
        source_file(cache, "pePopulation"), read_only=True, data_only=True
    )

    # The homicide report, population projections and IGN all use UBIGEO. In
    # the workbooks a four-digit province code has an additional "00" suffix.
    def provinces(sheet, column):
        return {
            row[0][:4]: row[column]
            for row in sheet.values
            if isinstance(row[0], str)
            and len(row[0]) == 6
            and row[0].isdigit()
            and row[0].endswith("00")
            and not row[0].endswith("0000")
        }

    counts = provinces(workbook["C.14"], 4)
    official = provinces(workbook["C.15"], 3)
    people = provinces(population_book.active, 6)
    if len(people) != 196 or len(counts) != 188 or sum(counts.values()) != 2879:
        raise ValueError(
            "INEI counts disagree with the complete 2022 provincial and national controls"
        )
    shapes = list(polygons(source_file(cache, "peShapes"), "per_admin2"))
    if {r["adm2_pcode"].removeprefix("PE") for r, _ in shapes} != set(people):
        raise ValueError("Missing or unexpected Peruvian provincial bounds")
    simplified = coverage_simplify([geom for _, geom in shapes], 0.007)
    features = []
    for (row, _), geom in zip(shapes, simplified):
        code = row["adm2_pcode"].removeprefix("PE")
        population = people[code]
        count = counts.get(code)
        rate = count / population * 100000 if count is not None else None
        if code in official and (rate is None or abs(official[code] - rate) > 0.005):
            raise ValueError(
                f"INEI province rate does not match its 2022 denominator: {code}"
            )
        features.append(
            feature(
                code,
                "Lima Metropolitana" if code == "1501" else row["adm2_name"],
                "city" if code == "1501" else "province",
                geom,
                "per-inei",
                round(rate, 4) if rate is not None else None,
                population=population,
                **({"victims": count} if count is not None else {}),
            )
        )
    info = {
        "label": "INEI / Comité Estadístico Interinstitucional de la Criminalidad · IGN Perú · OCHA/HDX",
        "url": "https://www.gob.pe/institucion/inei/informes-publicaciones/8310167-peru-muertes-violentas-asociadas-a-hechos-delictivos-dolosos-2022-2024",
        "license": "INEI factual statistics: Decreto Legislativo 822, art. 9(d). IGN and OCHA/HDX boundaries: CC BY 3.0 IGO.",
        "noteEn": "INEI adjusts the national intentional homicide victim total for undercount and allocates it proportionally to local areas. Rates use 2022 midyear provincial populations. Lima combines its 43 districts.",
        "noteZh": "秘鲁国家统计局校正故意杀人全国受害者总数的漏报，并按比例分配至各地。分母为 2022 年年中各省人口，利马合并全市 43 个市辖区。",
    }
    write_layer(layers / "americas", "PER", features, info)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cache", type=Path, required=True)
    p.add_argument("--layers", type=Path, required=True)
    p.add_argument("countries", nargs="+", choices=["USA", "COL", "MEX", "ARG", "PER"])
    args = p.parse_args()
    for country in args.countries:
        {
            "USA": build_usa,
            "COL": build_col,
            "MEX": build_mex,
            "ARG": build_arg,
            "PER": build_per,
        }[country](args.cache, args.layers)
