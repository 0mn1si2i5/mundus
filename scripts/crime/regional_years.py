#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""Build dated regional observations on the reviewed atlas reporting units."""
import argparse
import csv
import hashlib
import io
import json
import math
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

from openpyxl import load_workbook

from regional import read_source

HERE = Path(__file__).resolve().parent
FIRST = 2018
LAST = 2026


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical_csv(data):
    reader = csv.reader(io.StringIO(data.decode("utf-8-sig")))
    return json.dumps(
        [next(reader), sorted(reader)], ensure_ascii=False, separators=(",", ":")
    ).encode()


def checked(cache, file, specs):
    spec = specs[file]
    path = cache / file
    if path.exists():
        data = path.read_bytes()
    else:

        def download(url):
            return subprocess.check_output(
                [
                    "curl",
                    "--fail",
                    "--silent",
                    "--show-error",
                    "--location",
                    "--compressed",
                    "--max-time",
                    "180",
                    "--retry",
                    "2",
                    "--header",
                    "Accept: " + spec.get("accept", "*/*"),
                    url,
                ]
            )

        data = download(spec["url"])
        if "zipMember" in spec:
            signed = json.loads(data)
            if len(signed) != 1:
                raise ValueError(f"Unexpected FBI download response for {file}")
            with ZipFile(io.BytesIO(download(next(iter(signed.values()))))) as archive:
                data = archive.read(spec["zipMember"])
    if sha(canonical_csv(data) if spec.get("sortCsv") else data) != spec["sha256"]:
        raise ValueError(f"Review the changed source {file}")
    if not path.exists():
        path.write_bytes(data)
    return data


class Series:
    def __init__(self, layers, group, iso, metric="homicide"):
        base = json.loads((layers / group / f"{iso}.json").read_text())
        self.filename = f"{iso}-{metric}.json"
        self.areas = {f["properties"]["id"]: f["properties"] for f in base["features"]}
        self.info = base["sourceInfo"]
        self.original_sources = base.get("sources", {})
        self.sources = {}
        self.rows = defaultdict(dict)

    def add(self, code, year, source, rate, **counts):
        if (
            code not in self.areas
            or source not in self.sources
            or not FIRST <= year <= LAST
        ):
            raise ValueError(
                f"Unmatched observation {self.filename}/{code}/{year}/{source}"
            )
        if year in self.rows[code] or not math.isfinite(rate) or rate < 0:
            raise ValueError(f"Duplicate or invalid rate {self.filename}/{code}/{year}")
        if any(
            type(v) is not int or v < (1 if k == "population" else 0)
            for k, v in counts.items()
        ):
            raise ValueError(f"Invalid counts for {code}/{year}")
        self.rows[code][year] = dict(
            year=year, rate=round(rate, 4), source=source, **counts
        )

    def write(self, destination):
        rows = {
            k: [observations[y] for y in sorted(observations)]
            for k, observations in sorted(self.rows.items())
        }
        data = json.dumps(
            {"sources": self.sources, "rows": rows},
            ensure_ascii=False,
            separators=(",", ":"),
            allow_nan=False,
        )
        target = destination / self.filename
        temp = target.with_suffix(".tmp")
        temp.write_text(data + "\n")
        temp.replace(target)
        return self.filename


def oecd(cache, layers, specs):
    contract = json.loads((HERE / "country-layers.json").read_text())
    native = set(contract["americas"] + contract["regional"])
    with (HERE / "oecd-regions.tsv").open() as source:
        units = {
            (r["country"], r["level"], r["region_id"])
            for r in csv.DictReader(source, delimiter="\t")
            if r["level"] in {"TL2", "TL3"} and r["country"] not in native
        }
    series = {}
    data = checked(cache, "oecd.csv", specs)
    for raw in csv.DictReader(io.StringIO(data.decode("utf-8-sig"))):
        row = {k.split(":")[0]: v.split(":")[0] for k, v in raw.items()}
        iso, level, code = row["COUNTRY"], row["TERRITORIAL_LEVEL"], row["REF_AREA"]
        if (
            (iso, level, code) not in units
            or row["OBS_STATUS"] != "A"
            or row["OBS_VALUE"] == ""
        ):
            continue
        if (
            row["FREQ"],
            row["MEASURE"],
            row["AGE"],
            row["SEX"],
            row["UNIT_MEASURE"],
            row["UNIT_MULT"],
        ) != ("A", "HOMIC", "_T", "_T", "CS_10P5PS", "0"):
            raise ValueError(f"Unexpected OECD dimensions {iso}/{code}")
        if float(row["OBS_VALUE"]) < 0:
            continue  # West Kent has a negative published correction in 2019.
        if iso not in series:
            s = series[iso] = Series(layers, "oecd", iso)
            s.sources["oecd-series"] = dict(
                s.info,
                license=s.info["license"].replace(
                    "Database, 2022", "Database (annual series)"
                ),
            )
        series[iso].add(
            code, int(row["TIME_PERIOD"]), "oecd-series", float(row["OBS_VALUE"])
        )
    return list(series.values())


def book(data):
    return load_workbook(io.BytesIO(data), read_only=True, data_only=True)


def argentina(cache, layers, americas):
    def homicide_rows(key, encoding):
        data = checked(
            cache, americas[key]["file"], {americas[key]["file"]: americas[key]}
        )
        reader = csv.DictReader(io.StringIO(data.decode(encoding)), delimiter=";")
        return [
            r
            for r in reader
            if r["codigo_delito_snic_id"] == "1" and FIRST <= int(r["anio"]) <= LAST
        ]

    provinces = {
        (int(r["anio"]), r["provincia_id"]): r
        for r in homicide_rows("arProvince", "latin1")
    }
    s = Series(layers, "americas", "ARG")
    source = "arg-snic-series"
    s.sources[source] = s.info
    total, unknown = Counter(), Counter()
    observed = {}
    aliases = {"06058": "06658", "06217": "06218", "94007": "94008", "94014": "94015"}
    for r in homicide_rows("arDepartments", "utf8"):
        key = (int(r["anio"]), r["provincia_id"])
        code = aliases.get(r["departamento_id"], r["departamento_id"])
        count = int(r["cantidad_victimas"])
        total[key] += count
        if r["provincia_id"] == "02":
            continue
        if (
            code.endswith("999")
            or r["departamento_nombre"] == "NA"
            or code not in s.areas
        ):
            unknown[key] += count
        elif (key[0], code) in observed:
            raise ValueError(f"Duplicate SNIC observation {key}/{code}")
        else:
            observed[key[0], code] = r
    for (year, code), r in [*provinces.items(), *observed.items()]:
        if code not in s.areas or r["tasa_victimas"] in ("NA", ""):
            continue
        if len(code) > 2:
            key = (year, r["provincia_id"])
            official = int(provinces[key]["cantidad_victimas"])
            if total[key] != official or unknown[key] > 0.05 * official:
                continue
        s.add(
            code,
            year,
            source,
            float(r["tasa_victimas"].replace(",", ".")),
            victims=int(r["cantidad_victimas"]),
        )
    return s


def peru(cache, layers, americas):
    def workbook(key):
        spec = americas[key]
        return book(checked(cache, spec["file"], {spec["file"]: spec}))

    def provinces(sheet, col):
        return {
            r[0][:4]: r[col]
            for r in sheet.values
            if isinstance(r[0], str)
            and len(r[0]) == 6
            and r[0].isdigit()
            and r[0].endswith("00")
            and not r[0].endswith("0000")
        }

    s = Series(layers, "americas", "PER")
    src = "per-inei-series"
    s.sources[src] = dict(
        s.info,
        noteEn=s.info["noteEn"].replace("2022 midyear", "same-year midyear"),
        noteZh=s.info["noteZh"].replace("2022 年年中", "同年年中"),
    )
    deaths, population = workbook("peHomicide"), workbook("pePopulation")
    for year, control in [(2022, 2879), (2023, 3126), (2024, 3426)]:
        counts = provinces(deaths["C.14"], year - 2018)
        published = provinces(deaths["C.15"], year - 2019)
        people = provinces(population.active, year - 2016)
        if sum(counts.values()) != control or people.keys() != s.areas.keys():
            raise ValueError(f"INEI control totals changed for {year}")
        for code, count in counts.items():
            pop = people[code]
            rate = count / pop * 100000
            if code in published and abs(published[code] - rate) > 0.005:
                raise ValueError(f"INEI province rate and count disagree {code}/{year}")
            s.add(code, year, src, rate, population=pop, victims=count)
    deaths.close()
    population.close()
    return s


def malaysia(cache, layers):
    data = read_source(cache, "malaysia-rates.csv")
    s = Series(layers, "regional", "MYS")
    src = "my-dosm-series"
    s.sources[src] = dict(
        s.info,
        noteEn=s.info["noteEn"].replace("2022 mid-year", "mid-year"),
        noteZh=s.info["noteZh"].replace("2022 年年中", "年中"),
    )
    by_name = {r["name"].split(" / ")[0]: code for code, r in s.areas.items()}
    for r in csv.DictReader(io.StringIO(data.decode())):
        year = int(r["date"][:4])
        # Two pairs only became joint reporting units in 2022.
        if (
            r["sex"] != "both"
            or not r["value"]
            or year < FIRST
            or r["state"] not in by_name
        ):
            continue
        code = by_name[r["state"]]
        if year < 2022 and " / " in s.areas[code]["name"]:
            continue
        s.add(code, year, src, float(r["value"]))
    return s


def italy(cache, layers):
    with ZipFile(io.BytesIO(read_source(cache, "italy-best.zip"))) as archive:
        w = book(archive.read("Indicatori_per_provincia_sesso_ed.2025.xlsx"))
    s = Series(layers, "regional", "ITA")
    src = "it-istat-series"
    s.sources[src] = s.info
    by_name = {
        "Aosta" if code == "IT-007" else row["name"]: code
        for code, row in s.areas.items()
    }
    rows = iter(w.active.values)
    header = next(rows)
    years = [
        (i, int(v[1:]))
        for i, v in enumerate(header)
        if isinstance(v, str) and re.fullmatch(r"V20\d\d", v) and int(v[1:]) >= FIRST
    ]
    for r in rows:
        if (
            r[1:4] != ("07SIC001P", "Omicidi volontari", "Totale")
            or r[4] not in by_name
        ):
            continue
        subcode = r[-1].split("-")[-1]
        if r[4] != "Sardegna" and (not subcode.isdigit() or subcode == "000"):
            continue
        if r[5] != "Per 100.000 abitanti":
            raise ValueError("Istat rate unit changed")
        for col, y in years:
            cell = str(r[col]).strip()
            if cell == "-" or re.fullmatch(r"\d+([,.]\d+)?", cell):
                s.add(
                    by_name[r[4]],
                    y,
                    src,
                    0 if cell == "-" else float(cell.replace(",", ".")),
                )
    w.close()
    return s


def colombia(cache, layers, specs):
    s = Series(layers, "americas", "COL")
    src = "col-mindefensa-series"
    s.sources[src] = dict(
        s.info, populationUrl="https://data.humdata.org/dataset/cod-ps-col"
    )
    cases = json.loads(checked(cache, "col-cases.json", specs))
    # Independent national totals from Jan 1 through Dec 31 of each reported year.
    controls = {2023: 13555, 2024: 13497, 2025: 14038}
    for year, national in controls.items():
        if year == 2023:
            w = book(checked(cache, "col-pop-2023.xlsx", specs))
            table = iter(w["col_admpop_adm2_2023"].values)
            fields = next(table)
            populations = [dict(zip(fields, r)) for r in table]
            w.close()
        else:
            data = checked(cache, f"col-pop-{year}.csv", specs)
            populations = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
        people = {}
        for r in populations:
            if int(r.get("Year", r.get("year"))) != year or r["ISO3"] != "COL":
                raise ValueError("Unexpected Colombian denominator")
            code = r["ADM2_PCODE"].removeprefix("CO")
            if code in people:
                raise ValueError(f"Duplicate Colombian population code {code}")
            people[code] = int(r["T_TL"])
        if people.pop("94663") != 0 or people.keys() != s.areas.keys():
            raise ValueError("Colombian population and atlas boundaries differ")
        records = [r for r in cases if int(r["year"]) == year]
        if sum(int(r["victims"]) for r in records) != national:
            raise ValueError(
                f"SIEDCO municipal totals disagree with the national total for {year}"
            )
        for r in records:
            code = r["cod_muni"]
            # The polygon and denominator predate the split of Nuevo Belén de Bajirá
            # from Riosucio. Keep that parent on its matched 2022 observation.
            if code in {"27615", "27493"} or code not in s.areas:
                continue
            count = int(r["victims"])
            s.add(
                code,
                year,
                src,
                count / people[code] * 100000,
                victims=count,
                population=people[code],
            )
    return s


def usa(cache, layers, specs):
    h = Series(layers, "americas", "USA")
    v = Series(layers, "domestic", "USA", "us-violent")
    names = {r["name"]: code for code, r in h.areas.items()}
    # Table 4 revises its comparison year. Use the most recent available edition.
    for edition, years in [(2024, {2023}), (2025, {2024, 2025})]:
        src = f"fbi-cius-{edition}"
        w = book(checked(cache, f"fbi-{edition}.xlsx", specs))
        for s in [h, v]:
            s.sources[src] = dict(
                s.info,
                label=f"FBI, Crime in the United States {edition}, Table 4 · U.S. Census Bureau",
            )
        area = None
        covered = Counter()
        for r in w.active.values:
            if r[0] is not None:
                area = re.sub(r"[\d,]+", "", str(r[0])).strip()
            year = r[1]
            if year not in years or area not in names:
                continue
            covered[year] += 1
            pop = r[2]
            for series, column, unit in [(h, 5, "victims"), (v, 3, "cases")]:
                count, rate = r[column : column + 2]
                if abs(count / pop * 100000 - rate) > 0.05001:
                    raise ValueError(f"FBI count and rate disagree for {area}/{year}")
                series.add(
                    names[area], year, src, rate, population=pop, **{unit: count}
                )
        w.close()
        if covered != {year: 51 for year in years}:
            raise ValueError(f"FBI state coverage changed: {covered}")
    return [h, v]


def mexico(cache, old_cache, layers, specs, americas):
    s = Series(layers, "americas", "MEX")
    src = "mx-sesnsp-series"
    s.sources[src] = dict(
        s.original_sources["mx-sesnsp"],
        label="SESNSP, Víctimas del fuero común · CONAPO · INEGI",
    )
    population = americas["mxPopulation"]
    data = checked(old_cache, population["file"], {population["file"]: population})
    municipalities = list(csv.DictReader(io.StringIO(data.decode())))
    for year in [2023, 2024, 2025]:
        pops = Counter()
        for r in municipalities:
            pops[r["cvegeo"].zfill(5)[:2]] += int(r[str(year)])
        w = book(checked(cache, f"mex-{year}.xlsx", specs))
        counts = {}
        for sheet in w.worksheets:
            rows = list(sheet.values)
            if not str(rows[5][1]).strip().endswith(str(year)):
                raise ValueError(f"Unexpected SESNSP year in {sheet.title}")
            chosen = [row for row in rows if str(row[1]) in {"1.1.1", "1.3"}]
            if len(chosen) != 2 or any(sum(row[3:15]) != row[15] for row in chosen):
                raise ValueError(f"SESNSP monthly categories disagree in {sheet.title}")
            counts[sheet.title[:2]] = sum(row[15] for row in chosen)
        w.close()
        if counts.pop("Ví") != sum(counts.values()) or len(counts) != 32:
            raise ValueError(
                f"Mexican state rates do not reconcile nationally for {year}"
            )
        for code in counts:
            if code in s.areas:
                s.add(
                    code,
                    year,
                    src,
                    counts[code] / pops[code] * 100000,
                    victims=counts[code],
                    population=pops[code],
                )
    return s


def france(cache, layers, specs):
    s = Series(layers, "regional", "FRA")
    src = "fr-ssmsi-series"
    s.sources[src] = dict(
        s.info,
        populationUrl="https://www.insee.fr/fr/statistiques/8721456",
        noteEn="Police and gendarmerie record victims by place of offence, including fatal intentional assault. The denominator is INSEE's 1 January estimate for the same department and year.",
        noteZh="按案发地统计警方和宪兵登记的受害者，包括故意伤害致死。分母为法国统计局公布的该省同年 1 月 1 日人口估计。",
    )
    population = book(checked(cache, "fr-pop.xlsx", specs))
    for year in (2018, 2019, 2020, 2021, 2023, 2024, 2025):
        data = json.loads(checked(cache, f"france-{year}.json", specs))
        sheet = iter(population[str(year)].values)
        header = [next(sheet) for _ in range(5)]
        if header[3][2] != "Ensemble" or header[4][7] != "Total":
            raise ValueError("INSEE department and sex columns changed")
        people = {f"FR-{r[0]}": r[7] for r in sheet if f"FR-{r[0]}" in s.areas}
        if people.keys() != s.areas.keys() or data["meta"]["total"] != len(s.areas):
            raise ValueError(f"French department observations incomplete for {year}")
        for r in data["data"]:
            if (r["annee"], r["indicateur"], r["unite_de_compte"]) != (
                year,
                "Homicides",
                "Victime",
            ):
                raise ValueError(f"Unexpected French homicide observation in {year}")
            code = f"FR-{r['Code_departement']}"
            if r["nombre"] is not None:
                s.add(
                    code,
                    year,
                    src,
                    r["nombre"] / people[code] * 100000,
                    victims=r["nombre"],
                    population=people[code],
                )
    population.close()
    return s


def india(cache, layers, specs):
    s = Series(layers, "regional", "IND")
    aliases = {
        "Andaman & Nicobar": "A&N Islands",
        "Dadra and Nagar Haveli and Daman and Diu": "D&N Haveli and Daman & Diu",
    }
    for year in [2023, 2024]:
        src = f"in-ncrb-{year}"
        s.sources[src] = dict(
            s.info,
            label=f"NCRB, Crime in India {year}, Tables 1A.1 & 1A.4 · DataMeet / geoBoundaries",
            url=specs[f"india-victims-{year}.xlsx"]["url"],
            populationUrl=specs[f"india-pop-{year}.xlsx"]["url"],
        )
        deaths = book(checked(cache, f"india-victims-{year}.xlsx", specs))
        population = book(checked(cache, f"india-pop-{year}.xlsx", specs))
        death_rows = list(deaths.active.values)
        pop_rows = list(population.active.values)
        deaths.close()
        population.close()
        if year == 2023:
            headings = [
                (3, "Murder (Sec.302 IPC)"),
                (3, "Culpable Homicide not Amounting to Murder (Sec. 304 IPC)"),
                (3, "Dowry Deaths (Sec.304-B IPC)"),
            ]
            offset = 1
            control = [28587, 4198, 6211]
        else:
            # In July 2024 BNS replaced IPC. Each combined heading has a victim column.
            headings = [
                (4, "Murder (Section 103 (1) BNS /Section 302 IPC) (Total a+b+c)"),
                (
                    3,
                    "Culpable Homicide not amounting to Murder (Section 105 BNS/Section 304 IPC)",
                ),
                (3, "Dowry Death (Section 80 BNS/Section 304B IPC)"),
            ]
            offset = 3
            control = [27831, 4343, 5811]
        cols = [death_rows[row].index(label) + offset for row, label in headings]
        if any(death_rows[6][i] != "V" for i in cols):
            raise ValueError(f"NCRB victim columns changed for {year}")
        national = next(r for r in death_rows if r[1] == "TOTAL ALL INDIA")
        indexed = {r[1]: r for r in death_rows if str(r[0]).isdigit()}
        if [national[i] for i in cols] != control or [
            sum(r[i] for r in indexed.values()) for i in cols
        ] != control:
            raise ValueError(f"NCRB geographic totals disagree for {year}")
        pop_field = next(
            i
            for i, v in enumerate(pop_rows[2])
            if str(v).rstrip("+")
            == f"Mid-Year Projected Population (in Lakhs) ({year})"
        )
        people = {
            r[1]: round(r[pop_field] * 100000) for r in pop_rows if str(r[0]).isdigit()
        }
        if people.keys() != indexed.keys() or len(people) != len(s.areas):
            raise ValueError(
                f"Incomplete NCRB state and union territory observations for {year}"
            )
        for code, area in s.areas.items():
            name = aliases.get(area["name"], area["name"])
            row = indexed[name]
            if code != f"IN-{int(row[0]):02d}":
                raise ValueError(f"NCRB reporting code differs for {name}")
            count = sum(row[i] for i in cols)
            s.add(
                code,
                year,
                src,
                count / people[name] * 100000,
                victims=count,
                population=people[name],
            )
    return s


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=Path("/tmp/mundus-crime-input"))
    parser.add_argument("--layers", type=Path, default=Path("/tmp/mundus-crime-layers"))
    args = parser.parse_args()
    specs = json.loads((HERE / "regional-year-sources.json").read_text())
    americas = json.loads((HERE / "americas-sources.json").read_text())
    cache = args.input / "regional-years"
    cache.mkdir(parents=True, exist_ok=True)
    regional = args.input / "regional"
    old = args.input / "americas"
    dest = args.layers / "latest"
    dest.mkdir(parents=True, exist_ok=True)
    series = oecd(cache, args.layers, specs)
    series.extend(
        [
            argentina(old, args.layers, americas),
            colombia(cache, args.layers, specs),
            peru(old, args.layers, americas),
            italy(regional, args.layers),
            malaysia(regional, args.layers),
            india(cache, args.layers, specs),
            france(cache, args.layers, specs),
            mexico(cache, old, args.layers, specs, americas),
        ]
    )
    series.extend(usa(cache, args.layers, specs))
    files = sorted(s.write(dest) for s in series)
    index = dest / "index.json"
    tmp = index.with_suffix(".tmp")
    tmp.write_text(
        json.dumps({"files": files, "firstYear": FIRST, "lastYear": LAST}, indent=2)
        + "\n"
    )
    tmp.replace(index)
    print(f"{len(files)} packs, {sum(len(s.rows) for s in series)} regional series")


if __name__ == "__main__":
    main()
