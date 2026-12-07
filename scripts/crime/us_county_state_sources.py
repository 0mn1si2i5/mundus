"""Build annual county police rates from the New York and California justice departments."""

import argparse
import csv
import hashlib
import io
import json
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

NY_DATA = "https://data.ny.gov/resource/ca8h-8gjq.csv?"
NY_RATES = "https://data.ny.gov/api/views/34dd-6g2j/rows.csv?accessType=DOWNLOAD"
NY_TERMS = "https://data.ny.gov/dataset/OPEN-NY-Terms-Of-Use/77gx-ii52"
CA_DOJ = "https://data-openjustice.doj.ca.gov/sites/default/files/dataset/2026-07/"
CA_CSV = CA_DOJ + "Crimes_and_Clearances_with_Arson-1985-2025.csv"
PEP = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/co-est2025-alldata.csv"
FILES = {
    "ny-rates.csv": (
        NY_RATES,
        "5b6f7a829a6bd6ed884df4d78ac22e3d7d120d17e35916e4d8d3e30baa58ee66",
    ),
    "ny-counts.csv": (
        NY_DATA
        + urlencode(
            {
                "$select": "county,year,violent,murder",
                "$where": "agency='County Total' AND year >= 2019",
                "$order": "county,year",
                "$limit": 1000,
            }
        ),
        "bfae00d5b9334ec8c7300f705049aa8755b5b1c8b06be158cb742d641591535d",
    ),
    "ny-months.csv": (
        NY_DATA
        + urlencode(
            {
                "$select": "county,year, min(months_reported) as min_months, count(*) as agencies",
                "$where": "agency != 'County Total' AND year >= 2019",
                "$group": "county,year",
                "$order": "county,year",
                "$limit": 1000,
            }
        ),
        "82fd72047f5d7df2c7aac9bf0755b71e7d2f6d2da2366ac1e1aa4cd710564caf",
    ),
    "ca-crimes.csv": (
        CA_CSV,
        "e6f70072cc7fd6bea009b7474227c7684dc2f19a516b522c652f614fd69f6f3f",
    ),
    "pep.csv": (
        PEP,
        "4f5a499d851e2cb48fd7a5405e5a9235453a8a66933657aacd10df0e264f35d5",
    ),
}
# Named missed or incomplete returns in the DOJ Crimes and Clearances codebook.
# Include both sides of ambiguous cross-county annotations. New agencies starting
# service during a year are disclosed in the source notes.
CA_MISSING = {
    2020: {"Imperial"},
    2021: {
        "Imperial",
        "Kings",
        "Los Angeles",
        "Marin",
        "Orange",
        "Riverside",
        "Shasta",
        "Tehama",
    },
    2022: {
        "Humboldt",
        "Imperial",
        "Kern",
        "Los Angeles",
        "Modoc",
        "Orange",
        "Tulare",
        "San Joaquin",
        "Shasta",
    },
    2023: {
        "Imperial",
        "Kern",
        "Lake",
        "Los Angeles",
        "Mendocino",
        "Orange",
        "Riverside",
        "San Bernardino",
        "San Joaquin",
        "Santa Barbara",
        "Santa Clara",
        "Santa Cruz",
        "Shasta",
        "Siskiyou",
        "Solano",
        "Yolo",
        "Yuba",
    },
    2024: {
        "Imperial",
        "Kern",
        "Los Angeles",
        "Orange",
        "Plumas",
        "San Diego",
        "San Joaquin",
        "Shasta",
    },
    2025: {"Fresno", "Kern", "San Diego"},
}
NYC = {"Bronx", "Kings", "New York", "Queens", "Richmond"}


def read_csv(cache, name):
    url, expected = FILES[name]
    path = cache / name
    raw = path.read_bytes() if path.exists() else urlopen(url, timeout=180).read()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"Source changed: {url}")
    if not path.exists():
        path.write_bytes(raw)
    return csv.DictReader(
        io.StringIO(raw.decode("latin1" if name == "pep.csv" else "utf-8-sig"))
    )


def source(state, metric):
    if state == "ny":
        return {
            "label": "New York State DCJS · county index crimes",
            "url": "https://data.ny.gov/d/"
            + ("ca8h-8gjq" if metric == "homicide" else "34dd-6g2j"),
            "license": "New York State Division of Criminal Justice Services. Open NY Terms of Use.",
            "licenseUrl": NY_TERMS,
            "noteZh": "纽约州刑事司法服务局按县汇总警务记录，采用该局公布的县人口。纽约市五区由州方分别汇总。",
            "noteEn": "County police totals and county population from NYS DCJS. The state publishes separate totals for the five New York City boroughs.",
        }
    return {
        "label": "California DOJ · Crimes and Clearances",
        "url": CA_CSV,
        "license": "California DOJ public-domain data and U.S. Census Bureau population estimates.",
        "licenseUrl": "https://oag.ca.gov/conditions",
        "noteZh": "按加州司法部发布的各机构年度记录汇总，同年县常住人口来自美国人口普查局。2025 年洛杉矶港警局从 6 月起独立上报。",
        "noteEn": "Annual California DOJ agency returns, divided by the same year's Census county resident population. Los Angeles Port Police began reporting separately in June 2025.",
    }


def add(packs, state, fips, year, population, murders, violent, published=None):
    for metric, count in (("homicide", murders), ("violent", violent)):
        if count < 0 or population <= 0:
            raise ValueError(f"Invalid count or population for {fips}, {year}")
        key = f"{state}-county-{metric}"
        pack = packs[metric]
        pack["sources"].setdefault(key, source(state, metric))
        rate = count * 100000 / population
        if metric == "violent" and published is not None:
            if abs(published - rate) > 0.051:
                raise ValueError(f"NY county rate mismatch for {fips}, {year}")
            rate = published
        obs = {
            "year": year,
            "rate": round(rate, 2),
            "source": key,
            "population": population,
            ("cases" if metric == "violent" else "victims"): count,
        }
        pack["rows"].setdefault(fips, []).append(obs)


def build(cache):
    cache.mkdir(exist_ok=True, parents=True)
    packs = {m: {"sources": {}, "rows": {}} for m in ("homicide", "violent")}
    counties = {}
    for r in read_csv(cache, "pep.csv"):
        if r["STATE"] in {"06", "36"} and r["COUNTY"] != "000":
            counties[(r["STATE"], r["CTYNAME"])] = (r["STATE"] + r["COUNTY"], r)
    months = {
        (r["county"], int(r["year"])): int(r["min_months"])
        for r in read_csv(cache, "ny-months.csv")
    }
    counts = {
        (r["county"], int(r["year"])): r for r in read_csv(cache, "ny-counts.csv")
    }
    for r in read_csv(cache, "ny-rates.csv"):
        name, year = r["County"], int(r["Year"])
        if year < 2019:
            continue
        key = (name, year)
        c = counts[key]
        if r["Violent Count"] != c["violent"]:
            raise ValueError(f"NY county count mismatch for {key}")
        # NYPD only has borough totals in DCJS. Other counties have agency rows.
        if name not in NYC and months[key] != 12:
            continue
        canonical = "St. Lawrence" if name == "St Lawrence" else name
        fips, _ = counties[("36", canonical + " County")]
        add(
            packs,
            "ny",
            fips,
            year,
            int(r["Population"]),
            int(c["murder"]),
            int(c["violent"]),
            float(r["Violent Rate"]),
        )

    totals = defaultdict(Counter)
    seen = set()
    for r in read_csv(cache, "ca-crimes.csv"):
        year = int(r["Year"])
        if year not in CA_MISSING:
            continue
        county = r["County"]
        unit = (county, year, r["NCICCode"])
        if unit in seen:
            raise ValueError(f"Duplicate California agency: {unit}")
        seen.add(unit)
        violent = int(r["Violent_sum"])
        if violent != sum(
            int(r[k])
            for k in ("Homicide_sum", "ForRape_sum", "Robbery_sum", "AggAssault_sum")
        ):
            raise ValueError(f"California violent count mismatch: {unit}")
        totals[(county, year)].update(murder=int(r["Homicide_sum"]), violent=violent)
    for year, target in [(2024, (1666, 188146)), (2025, (1374, 170397))]:
        selected = [r for (_, y), r in totals.items() if y == year]
        if (
            len(selected) != 58
            or tuple(sum(r[k] for r in selected) for k in ("murder", "violent"))
            != target
        ):
            raise ValueError(f"California totals mismatch: {year}")
    for (county, year), values in sorted(totals.items()):
        if county.removesuffix(" County") in CA_MISSING[year]:
            continue
        fips, r = counties[("06", county)]
        add(
            packs,
            "ca",
            fips,
            year,
            int(r[f"POPESTIMATE{year}"]),
            values["murder"],
            values["violent"],
        )

    for metric, pack in packs.items():
        output = cache / f"state-{metric}.json"
        temp = output.with_suffix(".tmp")
        temp.write_text(
            json.dumps(pack, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            + "\n"
        )
        temp.replace(output)
        print(metric, len(pack["rows"]), sum(map(len, pack["rows"].values())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    build(parser.parse_args().cache)
