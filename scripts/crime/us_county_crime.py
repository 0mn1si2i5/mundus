"""Build annual US county observations from the FBI's fixed-width Return A master files."""
import argparse
import csv
import hashlib
import json
import re
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

PINS = Path(__file__).with_name("us-county-ucr-sources.json")
FBI = "https://cde.ucr.cjis.gov/LATEST"
CENSUS = "https://www2.census.gov/programs-surveys/popest/datasets"
COUNTY_SUFFIX = re.compile(r" (city and borough|census area|municipality|borough|parish|county)$", re.I)
MULTI_COUNTY = "multiple counties"
NYC = {"36005", "36047", "36061", "36081", "36085"}
SOURCE = "us-fbi-county"
YEARS = range(2019, 2026)
# Coverage gates use the actual single-county, full-reporting resident population.
MIN_COVERAGE = 0.90
MAX_POPULATION_RATIO = 1.10


def normalized(name):
    name = unicodedata.normalize("NFKD", name.casefold()).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", name.replace("saint ", "st "))


def cached(directory, filename, pins):
    path = directory / filename
    if not path.is_file():
        if filename.startswith("reta-"):
            key = "master_files/reta/" + filename
            signed = FBI + "/s3/signedurl?" + urllib.parse.urlencode({"key": key})
            with urllib.request.urlopen(signed, timeout=45) as response:
                url, = json.load(response).values()
        elif filename.startswith("agency-"):
            url = FBI + "/agency/byStateAbbr/" + filename[7:9]
        else:
            periods = {"pep.csv": "2020-2025", "pep-2019.csv": "2010-2019", "pep-2021.csv": "2020-2021"}
            period = periods[filename]
            url = f"{CENSUS}/{period}/counties/totals/co-est{period[-4:]}-alldata.csv"
        with urllib.request.urlopen(url, timeout=120) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != pins[filename]:
            raise ValueError(f"Upstream snapshot changed: {filename}")
        path.write_bytes(data)
    if hashlib.sha256(path.read_bytes()).hexdigest() != pins[filename]:
        raise ValueError(f"Cached snapshot changed: {filename}")
    return path


def indexes(directory, pins):
    geometry = json.loads((directory / "counties.geojson").read_text())["features"]
    names = {}
    for feature in geometry:
        p = feature["properties"]
        short = p["name"].removesuffix(f" ({p['stateCode']})")
        for name in (short, COUNTY_SUFFIX.sub("", short)):
            key = (p["stateCode"], normalized(name))
            if key in names and names[key] != p["id"]:
                raise ValueError(f"Ambiguous Census county name: {key}")
            names[key] = p["id"]

    # An ORI in the master has seven characters. Some separate 9-character
    # identifiers share this prefix. Use it only when all matches agree.
    ori_counties = defaultdict(set)
    for state in sorted({s for s, _ in names}):
        directory_rows = json.loads(cached(directory, f"agency-{state}.json", pins).read_text())
        for group, agencies in directory_rows.items():
            for agency in agencies:
                if group != agency["counties"]:
                    raise ValueError(f"Conflicting FBI county group for {agency['ori']}")
                fips = names.get((state, normalized(group)))
                if "," in group:
                    fips = MULTI_COUNTY
                # MPD has jurisdiction in the District, a single county equivalent.
                # The CDE directory also lists federal agencies headquartered there.
                if agency["ori"] == "DCMPD0000":
                    fips = "11001"
                ori_counties[agency["ori"][:7]].add(fips)

    population = {}
    for filename in ("pep-2019.csv", "pep-2021.csv", "pep.csv"):
        with cached(directory, filename, pins).open(encoding="latin1", newline="") as stream:
            for row in csv.DictReader(stream):
                if row["SUMLEV"] == "050":
                    fips = row["STATE"] + row["COUNTY"]
                    for year in YEARS:
                        if row.get(f"POPESTIMATE{year}"):
                            population[fips, year] = int(row[f"POPESTIMATE{year}"])
    return ori_counties, population


def signed_number(field):
    # FBI negative corrections may use a signed, overpunched final digit.
    if field.isdigit():
        return int(field)
    last = chr(field[-1])
    if last in "}JKLMNOPQR":
        return -(10 * int(field[:-1]) + "}JKLMNOPQR".index(last))
    if last in "{ABCDEFGHI":
        return 10 * int(field[:-1]) + "{ABCDEFGHI".index(last)
    raise ValueError(f"Unknown Return A count encoding: {field!r}")


def spans_counties(record):
    return any(record[pos:pos+3].strip(b" 0") for pos in (68, 83)) or any(
        int(record[pos:pos+9]) for pos in (59, 74)
    )


def county_keys(archive, member, directory_counties):
    # The county codes in the master are FBI codes, distinct from FIPS. Establish
    # a code using at least two independently identified single-county agencies.
    votes = defaultdict(lambda: defaultdict(set))
    covered_by = defaultdict(set)
    with archive.open(member) as stream:
        for record in stream:
            ori = record[3:10].decode("ascii")
            options = directory_counties.get(ori, set())
            county_code = record[53:56].strip()
            receiver = record[23:30].strip().decode("ascii")
            if receiver:
                if spans_counties(record):
                    covered_by[receiver].add(MULTI_COUNTY)
                covered_by[receiver].update(options)
            elif not spans_counties(record) and county_code.strip(b"0") and len(options) == 1:
                fips, = options
                if fips and fips != MULTI_COUNTY:
                    votes[ori[:2], county_code][fips].add(ori)
    keys = {}
    for key, candidates in votes.items():
        if len(candidates) == 1:
            fips, agencies = next(iter(candidates.items()))
            if len(agencies) >= 2:
                keys[key] = fips
    return keys, covered_by


def annual_counts(record):
    murder = rape = robbery = aggravated = 0
    for month in range(12):
        offset = month * 590
        if record[314+offset] not in b"25" or record[319+offset] != ord("P"):
            return None
        first = 462 + offset
        def value(column):
            pos = first + 5 * column
            return signed_number(record[pos:pos+5])
        murder += value(0)
        rape += value(2)
        robbery += value(5)
        aggravated += value(10) - value(15)
    return murder, murder + rape + robbery + aggravated


def observations(path, year, directory_counties, census_population):
    totals = defaultdict(Counter)
    with zipfile.ZipFile(path) as archive:
        member, = [name for name in archive.namelist() if name.lower().endswith((".txt", ".dat"))]
        keys, covered_by = county_keys(archive, member, directory_counties)
        with archive.open(member) as stream:
            for record in stream:
                record = record.rstrip(b"\r\n")
                if len(record) not in (7384, 7385):
                    raise ValueError(f"Unknown master record length in {member}: {len(record)}")
                if int(record[13:15]) != year % 100:
                    raise ValueError(f"Unexpected year in {member}")
                ori = record[3:10].decode("ascii")
                options = directory_counties.get(ori, set())
                if len(options) > 1 or MULTI_COUNTY in options:
                    continue
                fips = next(iter(options), None)
                code = record[53:56].strip()
                if not fips and int(record[44:53]) and code.strip(b"0"):
                    fips = keys.get((ori[:2], code))
                if not fips or fips in NYC or record[23:30].strip() or spans_counties(record):
                    continue
                if any(other is not None and other != fips for other in covered_by.get(ori, ())):
                    continue
                pop = int(record[44:53])
                if not pop:
                    # A transit, park, campus, or state agency's listed county
                    # can be its headquarters rather than its entire territory.
                    continue
                county = totals[fips]
                county["eligible_population"] += pop
                # Month 12 in the header only identifies the last report. Each
                # of the 12 actual-offense cards must have its own valid return.
                offenses = annual_counts(record)
                if offenses is None:
                    continue
                county["homicide"] += offenses[0]
                county["violent"] += offenses[1]
                county["covered_population"] += pop

    result = {}
    for fips, counts in totals.items():
        census = census_population.get((fips, year))
        covered, eligible = counts["covered_population"], counts["eligible_population"]
        if not census or not covered or covered < MIN_COVERAGE * eligible:
            continue
        if not MIN_COVERAGE <= covered / census <= MAX_POPULATION_RATIO:
            continue
        if counts["violent"] < counts["homicide"] or counts["homicide"] < 0:
            continue
        result[fips] = counts
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Raw-file cache and output, including Census counties.geojson")
    args = parser.parse_args()
    pins = json.loads(PINS.read_text())
    directory_counties, census_population = indexes(args.directory, pins)
    metrics = {name: defaultdict(list) for name in ("violent", "homicide")}
    for year in YEARS:
        source_file = cached(args.directory, f"reta-{year}.zip", pins)
        county_rows = observations(source_file, year, directory_counties, census_population)
        for name, rows in metrics.items():
            for fips, counts in county_rows.items():
                pop = counts["covered_population"]
                n = counts[name]
                rows[fips].append({
                    "year": year, "rate": round(n * 100000 / pop, 3), "source": SOURCE,
                    ("cases" if name == "violent" else "victims"): n, "population": pop,
                })
        print(f"{year}: {len(county_rows)} counties", flush=True)
    for name, filename in (("violent", "crime.json"), ("homicide", "homicide-ucr.json")):
        source = {
            "label": "FBI Uniform Crime Reporting · Return A / U.S. Census Bureau",
            "url": FBI + "/webapp/#/pages/downloads",
            "license": "US public domain",
            "noteEn": "Mundus aggregates single-county agencies with a resident jurisdiction and 12 complete monthly returns. Rates use the population those agencies serve, with at least 90% county population coverage.",
            "noteZh": "Mundus 汇总在同一县有常住服务人口且全年 12 个月均已报送的执法机构，以这些机构服务的人口计算发生率，人口覆盖须达到该县的 90%。",
        }
        data = {"sources": {SOURCE: source}, "rows": dict(sorted(metrics[name].items()))}
        (args.directory / filename).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
