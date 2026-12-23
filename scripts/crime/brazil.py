#!/usr/bin/env python3
"""Build 2022 municipal homicide victim rates from Brazilian public data."""

import argparse
from collections import Counter, defaultdict
import csv
from datetime import date, timedelta
import hashlib
import io
import json
from pathlib import Path
import unicodedata
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET
from zipfile import ZipFile

SJ = "https://www.gov.br/mj/pt-br/assuntos/sua-seguranca/seguranca-publica/estatistica"
SINESP = (
    SJ
    + "/dados-nacionais-1/base-de-dados-e-notas-metodologicas-dos-gestores-estaduais-sinesp-vde-2022-e-2023"
)
IBGE = "https://www.ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais/15774-malhas.html"
RJ = "https://dadosabertos.rj.gov.br/dataset/isp-estatisticas-de-seguranca-publica/resource/143a68fc-8612-4e13-a45e-df530e669b23"
INPUTS = {
    "brazil-2022.xlsx": (
        SJ + "/download/dnsp-base-de-dados/bancovde-2022.xlsx/@@download/file",
        "dd3ff3a92b8ef30b53ac7d4b2ea8aec17a3cdd1c0baa5c02e7f51aef06e9f491",
    ),
    "rj-Pedrouivo.csv": (
        "https://raw.githubusercontent.com/Pedrouivo/PCAeClusters_dados_de_criminalidade_RJ/4c5045e4c831fb5c16b4e1464f350dba64b20c9f/BaseMunicipioMensal%20%281%29.csv",
        "10b89a32dbfb100baf09a7125192a88528329c8b611b7796d6659414b2e3c60a",
    ),
    "pop.json": (
        "https://apisidra.ibge.gov.br/values/t/4714/n6/all/v/93/p/2022?formato=json",
        "bc464f32f97bbedfb5c986e58be0d2cdeb759b014fcbeb0de2facd62e34a50be",
    ),
    "geometry-intermediate.json": (
        "https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo%2Bjson&qualidade=intermediaria&intrarregiao=municipio",
        "4bae3d8d9c8dd5ec520c94a35dadf0d273f5f661a63cf0b5e95e9efdb3047588",
    ),
}
# Alternate spellings in federal municipality-code registers.
SINESP_ALIASES = {
    ("MG", "baraodemontealto"): "3105509",
    ("MT", "santoantoniodoleverger"): "5107800",
    ("RN", "ares"): "2401206",
    ("RN", "acu"): "2400208",
    ("RR", "saoluiz"): "1400605",
    ("SE", "grachocardoso"): "2802601",
}
EVENTS = ("Homicídio doloso", "Feminicídio")
XLS_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
SCOPE = "Estadual"
SOURCE = {
    "label": "MJSP / Sinesp VDE · IBGE",
    "url": SINESP,
    "boundaryUrl": IBGE,
    "licenseUrl": "https://dados.mj.gov.br/dataset/sistema-nacional-de-estatisticas-de-seguranca-publica/resource/e9d6cc2b-33f1-468d-ab09-9aa8303c2eba",
    "license": "Ministério da Justiça e Segurança Pública, Sinesp VDE 2022 (CC BY). Municipal geometry and Census 2022 population: IBGE, federal open data, Decree 8.777/2016.",
    "noteEn": "Municipal police counts include intentional homicide and femicide. They exclude robbery and assault resulting in death, so their scope differs from the national rate.",
    "noteZh": "市级统计计入警方登记的故意杀人和基于性别杀害女性。抢劫致死、伤害致死另列，与全国值口径有别。",
}


def download(cache, filename, inputs=INPUTS):
    url, expected = inputs[filename]
    target = cache / filename
    if target.exists():
        raw = target.read_bytes()
    else:
        with urlopen(
            Request(url, headers={"User-Agent": "Mundus data rebuild"}), timeout=150
        ) as response:
            raw = response.read()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"Source changed or incomplete: {filename}")
    if not target.exists():
        temporary = target.with_suffix(".tmp")
        temporary.write_bytes(raw)
        temporary.replace(target)
    return raw


def place_key(name):
    return "".join(
        ch for ch in unicodedata.normalize("NFKD", name.casefold()) if ch.isalnum()
    )


def read_population(raw, year=2022, variable="93"):
    population, by_name = {}, {}
    for r in json.loads(raw)[1:]:
        if (r["NC"], r["D2C"], r["D3C"], r["MC"]) != ("6", variable, str(year), "45"):
            raise ValueError(
                f"Expected {year} municipal resident population in persons"
            )
        name, uf = r["D1N"].rsplit(" - ", 1)
        code = r["D1C"]
        key = uf, place_key(name)
        if code in population or key in by_name or int(r["V"]) <= 0:
            raise ValueError(f"Invalid census entry for {r['D1N']}")
        population[code] = (name, uf, int(r["V"]))
        by_name[key] = code
    return population, by_name


def municipality_counts(stream, by_name, year=2022):
    observations = defaultdict(list)
    unmapped = Counter()
    unknown = Counter()
    allocated = Counter()
    seen_header = False
    for _, row in ET.iterparse(stream):
        if row.tag != XLS_NS + "row":
            continue
        data = {c.attrib["r"].rstrip("0123456789"): "".join(c.itertext()) for c in row}
        row.clear()
        if not seen_header:
            if [data.get(k) for k in ("A", "B", "C", "D", "K", "N")] != [
                "uf",
                "municipio",
                "evento",
                "data_referencia",
                "total_vitima",
                "abrangencia",
            ]:
                raise ValueError("Unexpected Sinesp worksheet")
            seen_header = True
            continue
        uf, name, event = data.get("A"), data.get("B", ""), data.get("C")
        if event not in EVENTS or data.get("N") != SCOPE:
            continue
        when = date(1899, 12, 30) + timedelta(days=int(data["D"]))
        if when.year != year or when.day != 1:
            raise ValueError(f"Unexpected reporting date {when}")
        key = place_key(name)
        value = int(data["K"]) if data.get("K", "").isdigit() else None
        if key == "naoinformado" or not key:
            unknown[uf, when.month] += value or 0
            continue
        code = by_name.get((uf, key)) or SINESP_ALIASES.get((uf, key))
        if code is None:
            unmapped[uf, name] += 1
            continue
        observations[code, event, when.month].append(value)
        allocated[uf, when.month] += value or 0

    unknown_only = {k for k, n in unknown.items() if n > 0 and allocated[k] == 0}
    counts = {}
    for (uf, _), code in by_name.items():
        cells = [
            observations[code, event, month]
            for event in EVENTS
            for month in range(1, 13)
        ]
        # The state's submission lists its 33 Federal District administrative regions
        # under the single 2022 census municipality of Brasília in every monthly return.
        expected = 33 if code == "5300108" else 1
        complete = all(len(v) == expected and None not in v for v in cells)
        if complete and not any((uf, month) in unknown_only for month in range(1, 13)):
            counts[code] = sum(sum(v) for v in cells)
    return counts, unmapped, unknown


def rio_counts(raw, population, year=2022):
    # ISP included femicide until September 2024, then published it separately.
    # Its local series distinguishes finding a body from classified homicide.
    monthly = defaultdict(dict)
    for row in csv.DictReader(io.StringIO(raw.decode("latin1")), delimiter=";"):
        if row["ano"] != str(year):
            continue
        code, month = row["fmun_cod"], int(row["mes"])
        if population[code][1] != "RJ" or month in monthly[code]:
            raise ValueError(f"Unexpected Rio return for {code}, month {month}")
        victims = int(row["hom_doloso"])
        if (year, month) >= (2024, 10):
            victims += int(row["feminicidio"])
        monthly[code][month] = victims
    if set(monthly) != {k for k, (_, uf, _) in population.items() if uf == "RJ"}:
        raise ValueError("Rio reporting areas and the municipal census disagree")
    if any(set(v) != set(range(1, 13)) for v in monthly.values()):
        raise ValueError("Incomplete monthly return in the ISP snapshot")
    return {k: sum(v.values()) for k, v in monthly.items()}


def build(cache, output):
    cache.mkdir(parents=True, exist_ok=True)
    population, by_name = read_population(download(cache, "pop.json"))
    shapes = json.loads(download(cache, "geometry-intermediate.json"))["features"]
    shape_ids = [f["properties"]["codarea"] for f in shapes]
    if len(set(shape_ids)) != len(shape_ids) or set(shape_ids) != population.keys():
        raise ValueError("IBGE geometry and census codes differ")
    with ZipFile(io.BytesIO(download(cache, "brazil-2022.xlsx"))) as workbook:
        with workbook.open("xl/worksheets/sheet1.xml") as stream:
            counts, unmapped, unknown = municipality_counts(stream, by_name)
    counts.update(rio_counts(download(cache, "rj-Pedrouivo.csv"), population))
    rio_source = {
        **SOURCE,
        "label": "Instituto de Segurança Pública do Rio de Janeiro · IBGE",
        "url": RJ,
        "licenseUrl": "https://opendatacommons.org/licenses/pddl/1-0/",
        "license": "Instituto de Segurança Pública do Rio de Janeiro, municipal police statistics (PDDL 1.0); IBGE census population and boundaries, federal open data.",
        "noteEn": "Rio police homicide counts already include femicide. Robbery and assault resulting in death are separate. The year follows police registration, and coverage differs from the national rate.",
        "noteZh": "里约警方的故意杀人统计已含基于性别杀害女性，按登记年份计算。抢劫致死、伤害致死另列，与全国值口径有别。",
    }
    features = []
    for feature in sorted(shapes, key=lambda f: f["properties"]["codarea"]):
        code = feature["properties"]["codarea"]
        name, uf, residents = population[code]
        victims = counts.get(code)
        props = {
            "id": code,
            "name": f"{name} ({uf})",
            "level": "municipality",
            "source": "isp-rj" if uf == "RJ" else "sinesp",
            "population": residents,
            "victims": victims,
            "rate": victims * 100000 / residents if victims is not None else None,
        }
        features.append(
            {"type": "Feature", "properties": props, "geometry": feature["geometry"]}
        )
    layer = {
        "type": "FeatureCollection",
        "sourceInfo": SOURCE,
        "sources": {"sinesp": SOURCE, "isp-rj": rio_source},
        "features": features,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(layer, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        + "\n"
    )
    temporary.replace(output)
    print(
        f"Brazil: {len(counts)}/{len(features)} municipal rates. Unallocated victims: {sum(unknown.values())}."
    )
    if unmapped:
        print("State and municipality labels without a census match:", sorted(unmapped))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--cache", type=Path, default=Path("/tmp/mundus-crime-input/brazil")
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("/tmp/mundus-crime-layers/americas/BRA.json"),
    )
    args = parser.parse_args()
    build(args.cache, args.output)
