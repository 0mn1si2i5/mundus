#!/usr/bin/env python3
"""Extract CDC's calendar-year, all-method homicide mortality rates for US counties."""

import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import re
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

PAGE = "https://data.cdc.gov/d/psx4-wq38"
API = "https://data.cdc.gov/resource/psx4-wq38.csv"
OBSERVED = "cdc-mortality-counties"
MODELED = "cdc-mortality-counties-modeled"
SHA256 = {
    2019: "1cb2a3deeafa057d86a73a5ebd5083f0d6e769daf98df295a3ad88fd01aa66dd",
    2020: "44735f79cc74968a54b4dc1cf879b345a4737676b859b4d18db656a5749254f3",
    2021: "7b3396ddc584dfcf67f37e6e4e15846b62c6fbd4c14e76d00ff0808b6679f9cd",
    2022: "5304116df3bfb8b74c1eef5cf87e3c0311577d2af2b4fe4e1610b1048b48c211",
    2023: "e3ea409b95390b9e2e53d847af38026567daf9b680436a4e4951f161236f1297",
    2024: "6b2d7931eb3cc0c8413e09c3da20c677087f5303a70ac821bff7cbb55b5e013a",
}
CREDIT = {
    "url": PAGE,
    "license": "CDC / National Center for Injury Prevention and Control and NCHS, U.S. government public domain.",
    "licenseUrl": "https://www.usa.gov/government-works",
}
SOURCES = {
    OBSERVED: {
        **CREDIT,
        "label": "CDC · NVSS county homicide mortality",
        "noteEn": "Annual homicide deaths from all methods, assigned to the victim’s county of residence. CDC publishes the crude rate per 100,000 residents. Zero means no registered homicide deaths.",
        "noteZh": "按死者居住县统计当年各种方式所致的他杀死亡，采用 CDC 公布的每十万居民粗死亡率。零表示该县当年登记的他杀死亡为零。",
    },
    MODELED: {
        **CREDIT,
        "label": "CDC · NVSS county homicide mortality (modeled)",
        "noteEn": "CDC’s Bayesian estimate for the victim’s county of residence uses neighboring areas to stabilize small numbers. CDC withholds the exact local count. Unstable estimates are omitted.",
        "noteZh": "CDC 按死者居住县统计。小样本县采用 CDC 发布的贝叶斯估计，结合邻近地区信息。CDC 仅公布人数范围。没有稳定估计的记录留空。",
    },
}


def read_year(cache, year):
    path = cache / f"cdc-{year}.csv"
    query = urlencode(
        {
            "$select": "geoid,period,count_sup,rate,rate_m,rate_m_ci",
            "$where": f"intent='All_Homicide' AND period='{year}'",
            "$order": "geoid",
            "$limit": "4000",
        }
    )
    if path.exists():
        raw = path.read_bytes()
    else:
        request = Request(f"{API}?{query}", headers={"Accept-Encoding": "gzip"})
        with urlopen(request, timeout=90) as response:
            raw = response.read()
            if response.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
    if hashlib.sha256(raw).hexdigest() != SHA256[year]:
        raise ValueError(f"CDC county homicide source changed for {year}")
    if not path.exists():
        path.write_bytes(raw)
    return csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))


def build(cache, output):
    cache.mkdir(parents=True, exist_ok=True)
    rows = {}
    for year in SHA256:
        seen = set()
        for raw in read_year(cache, year):
            fips = raw["geoid"]
            if (
                not re.fullmatch(r"[0-9]{5}", fips)
                or fips in seen
                or raw["period"] != str(year)
            ):
                raise ValueError(f"Invalid county-year in CDC data: {fips}, {year}")
            seen.add(fips)
            rate = float(raw["rate"])
            flag = float(raw["rate_m"])
            count = raw["count_sup"]
            interval = raw["rate_m_ci"]
            if rate == -999 and flag == 1 and interval == "-999":
                continue
            if not math.isfinite(rate) or rate < 0 or abs(rate - round(rate, 1)) > 1e-8:
                raise ValueError(f"Unexpected CDC rate for {fips}, {year}")
            observation = {"year": year, "rate": round(rate, 1)}
            if flag == 0 and count.isdigit() and not interval:
                observation.update(source=OBSERVED, victims=int(count))
                if int(count) == 0 and rate != 0:
                    raise ValueError(
                        f"Zero count with nonzero observed rate for {fips}, {year}"
                    )
            elif flag == 1 and count in {"1-9", "10-50"} and interval:
                low, high = map(float, interval.split("-"))
                if not low <= round(rate, 1) <= high:
                    raise ValueError(
                        f"Invalid CDC credible interval for {fips}, {year}"
                    )
                observation.update(source=MODELED)
            else:
                raise ValueError(
                    f"Unknown CDC disclosure or model flag for {fips}, {year}"
                )
            rows.setdefault(fips, []).append(observation)
        if len(seen) != (3142 if year == 2019 else 3141):
            raise ValueError(f"Incomplete county extract for {year}")
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(".tmp")
    temp.write_text(
        json.dumps(
            {"sources": SOURCES, "rows": rows},
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":"),
        )
        + "\n"
    )
    temp.replace(output)
    print(
        f"CDC homicide mortality: {len(rows)} county codes, {sum(map(len, rows.values()))} county-years."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    build(args.cache, args.output)
