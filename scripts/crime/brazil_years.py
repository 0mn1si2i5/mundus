#!/usr/bin/env python3
"""Match 2025 Sinesp victim counts to same-year IBGE municipal population estimates."""

import argparse
import io
import json
from pathlib import Path
from zipfile import ZipFile

from brazil import (
    SOURCE,
    RJ,
    SJ,
    download,
    municipality_counts,
    read_population,
    rio_counts,
)

INPUTS = {
    "federal-2025.xlsx": (
        SJ + "/download/dnsp-base-de-dados/bancovde-2025.xlsx/@@download/file",
        "fe56a4b353942cba5992a044e1ffd185ab87039b7569a0bedee5796394dc4e90",
    ),
    "rio-reviewed-2025.csv": (
        "https://raw.githubusercontent.com/FilipeSousa212/mapa-risco-carga-rj/791b0a5d804f9daad41427f0d4cdc3b90f352af5/data/BaseMunicipioMensal.csv",
        "7196752af604d2597a2352253d4ff29e08d1bc7455114ed4bfac2f6aa5f3fa23",
    ),
    "pop-2025.json": (
        "https://apisidra.ibge.gov.br/values/t/6579/n6/all/v/9324/p/2025?formato=json",
        "321710963df3d6e8ad63121f16d3444d79fe5d5d58ab41500af635fb208dcc86",
    ),
}
# The census geometries predate the incorporation of Boa Esperança do Norte.
CHANGED = {"5101837", "5106240", "5107925"}
SOURCE_2025 = {
    **SOURCE,
    "label": "MJSP / Sinesp VDE 2025 · IBGE",
    "url": INPUTS["federal-2025.xlsx"][0],
    "populationUrl": "https://sidra.ibge.gov.br/tabela/6579",
    "license": "MJSP, Sinesp VDE 2025 (CC BY). IBGE 2025 resident population estimates (SIDRA 6579) and municipal geometry, Brazilian federal open data.",
}


def build(cache, output):
    cache.mkdir(parents=True, exist_ok=True)
    population, by_name = read_population(
        download(cache, "pop-2025.json", INPUTS), 2025, "9324"
    )
    with ZipFile(io.BytesIO(download(cache, "federal-2025.xlsx", INPUTS))) as book:
        with book.open("xl/worksheets/sheet1.xml") as sheet:
            counts, unmatched, _ = municipality_counts(sheet, by_name, 2025)
    if unmatched:
        raise ValueError(f"Unmatched Brazilian municipal names: {unmatched}")
    sources = {"sinesp-2025": SOURCE_2025}
    counts.update(
        rio_counts(download(cache, "rio-reviewed-2025.csv", INPUTS), population, 2025)
    )
    sources["isp-rj-2025"] = {
        **SOURCE_2025,
        "label": "Instituto de Segurança Pública do Rio de Janeiro · IBGE",
        "url": RJ,
        "licenseUrl": "https://opendatacommons.org/licenses/pddl/1-0/",
        "license": "ISP municipal police records, PDDL 1.0. IBGE 2025 population and boundaries, federal open data.",
        "noteZh": "里约自 2024 年 10 月起单列基于性别杀害女性；2025 年加总此项和故意杀人受害者。抢劫致死和伤害致死另计。",
        "noteEn": "ISP lists femicide separately from October 2024. The 2025 numerator adds homicide and femicide victims, excluding robbery and bodily injury resulting in death.",
    }
    rows = {}
    for code, victims in sorted(counts.items()):
        _, state, residents = population[code]
        if code in CHANGED:
            continue
        rows[code] = [
            {
                "year": 2025,
                "population": residents,
                "victims": victims,
                "rate": victims * 100000 / residents,
                "source": "isp-rj-2025" if state == "RJ" else "sinesp-2025",
            }
        ]
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(
            {"sources": sources, "rows": rows}, separators=(",", ":"), allow_nan=False
        )
        + "\n"
    )
    temporary.replace(output)
    print(f"Brazil: {len(rows)} municipal rates for 2025.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    build(args.cache, args.output)
