"""Select the latest comparable national homicide observation near the reporting-year median."""

import csv
import hashlib
import io
import json
import math
import statistics
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
WINDOW_RADIUS = 3


def checked_input(path, manifest, member=None):
    """Verify the source entity, or the extracted CSV for the WDI archive."""
    if path.is_file():
        raw = path.read_bytes()
    else:
        request = Request(manifest["url"])
        if "selection" in manifest:
            request.data = json.dumps(
                {
                    "query": [
                        {
                            "code": code,
                            "selection": {"filter": "item", "values": values},
                        }
                        for code, values in manifest["selection"].items()
                    ],
                    "response": {"format": "json-stat2"},
                }
            ).encode()
            request.add_header("Content-Type", "application/json")
        with urlopen(request, timeout=120) as response:
            raw = response.read()
        if member:
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                raw = archive.read(member)
    if hashlib.sha256(raw).hexdigest() != manifest["sha256"]:
        raise ValueError(f"National homicide source changed: {path.name}")
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    return raw


def victim_rate(value):
    rate = float(value)
    if not math.isfinite(rate) or rate < 0:
        raise ValueError(f"Unexpected homicide rate: {value!r}")
    return rate


def wdi_records(cache, units):
    source = json.loads((HERE / "world-source.json").read_text())
    data = checked_input(cache / "global/wdi-wide.csv", source, source["member"])
    with io.StringIO(data.decode("utf-8-sig"), newline="") as stream:
        for _ in range(4):
            next(stream)
        reader = csv.DictReader(stream)
        years = [field for field in reader.fieldnames if field.isdigit()]
        unit_by_iso = {iso: unit for unit, iso in units.items() if iso}
        records = {}
        for row in reader:
            unit = unit_by_iso.get(row["Country Code"])
            if row["Indicator Code"] != "VC.IHR.PSRC.P5" or not unit:
                continue
            for year in years:
                if row[year]:
                    records[unit, int(year)] = {
                        "year": int(year),
                        "rate": victim_rate(row[year]),
                        "source": "wdi",
                    }
    return records


def who_records(cache, units, source):
    data = checked_input(cache / "global" / source["file"], source)
    rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline="")))
    if len(rows) != source["count"]:
        raise ValueError("Incomplete WHO homicide series")
    records = {}
    for row in rows:
        if (
            row["IND_CODE"] != source["indicator"]
            or row["DIM_TIME_TYPE"] != "YEAR"
            or row["DIM_PUBLISH_STATE_CODE"] != "PUBLISHED"
        ):
            raise ValueError("Unexpected WHO indicator, release state or annual period")
        unit = "ne-" + row["DIM_GEO_CODE_M49"].zfill(3)
        if row["DIM_SEX"] != "TOTAL" or unit not in units:
            continue
        year = int(row["DIM_TIME"])
        key = unit, year
        value = victim_rate(row["RATE_PER_100000_N"])
        lower = victim_rate(row["RATE_PER_100000_NL"])
        upper = victim_rate(row["RATE_PER_100000_NU"])
        if key in records or not lower <= value <= upper:
            raise ValueError(f"Invalid WHO national estimate: {key}")
        records[key] = {
            "year": year,
            "rate": value,
            "source": "who",
            "method": "estimated",
        }
    return records


def greenland_records(cache, source):
    data = {
        key: json.loads(
            checked_input(cache / "global" / source[key]["file"], source[key])
        )
        for key in ("deaths", "population")
    }
    years = source["deaths"]["selection"]["time"]
    for key, doc in data.items():
        dimensions = source[key]["selection"]
        if doc["id"] != list(dimensions):
            raise ValueError(f"Unexpected Greenland dimensions: {key}")
        for axis, values in dimensions.items():
            if doc["dimension"][axis]["category"]["index"] != {
                value: index for index, value in enumerate(values)
            }:
                raise ValueError(f"Unexpected Greenland categories: {key}, {axis}")
    deaths, population = data["deaths"]["value"], data["population"]["value"]
    sources = source["deaths"]["selection"]["datasource"]
    if len(population) != len(years) or len(deaths) != len(years) * len(sources):
        raise ValueError("Incomplete Greenland homicide deaths or population")
    records = {}
    for index, year in enumerate(years):
        # The three register coverage categories are mutually exclusive (both,
        # National Board of Health only, Statistics Greenland only).
        count = sum(deaths[index :: len(years)])
        records["ne-304", int(year)] = {
            "year": int(year),
            "source": "statgl",
            "rate": victim_rate(100_000 * count / population[index]),
        }
    return records


def comparable_sdg(row):
    if row["attributes"] != {"Nature": "C", "Units": "PER_100000_POP"}:
        return False
    text = " ".join([row["source"], *row["footnotes"]]).casefold()
    # Some provider notes attach an offence proxy, multi-year average,
    # partial territory, or deaths outside the homicide definition to the series.
    # The Palestinian police source covers only the West Bank or has no
    # breakdown of intentional vs unintentional deaths for Gaza (see methods).
    if row["geoAreaCode"] == "275" and row["timePeriodStart"] >= 2015:
        return False
    excluded = (
        "murder cases",
        "number of offences",
        "number of offenses",
        "сведения по зарегистрированным преступлениям",
        "national surveys on quality and integrity",
        "financial year april",
        "earthquake disaster",
        "deaths by police intervention",
        "resistencia a la autoridad",
        "represent only the west bank",
        "estimated average yearly",
        "victims from the cases solved by sending to court",
        "saps crime stats april",
        "criminal incidents and hostilities",
    )
    return not any(note in text for note in excluded)


def latest_national(cache, units):
    """Return ({center, start, end}, {Mundus unit: {year, rate, source, ...}}).

    `units` maps Mundus country IDs to ISO alpha-3 or None. Each unit with at
    least one eligible observation contributes exactly once to the median.
    """
    records = wdi_records(cache, units)
    manifest = json.loads((HERE / "national-year-sources.json").read_text())
    keys = set()
    expected = manifest["totalElements"]
    for page_number, page in enumerate(manifest["pages"], start=1):
        doc = json.loads(checked_input(cache / "global" / page["file"], page))
        if (
            doc["pageNumber"] != page_number
            or doc["totalPages"] != len(manifest["pages"])
            or doc["totalElements"] != expected
        ):
            raise ValueError("Incomplete or reordered national SDG series")
        for row in doc["data"]:
            if row["series"] != "VC_IHR_PSRC" or row["dimensions"] != {
                "Sex": "BOTHSEX",
                "Reporting Type": "G",
            }:
                raise ValueError("Unexpected SDG series or dimensions")
            unit = "ne-" + row["geoAreaCode"].zfill(3)
            year = int(row["timePeriodStart"])
            key = (unit, year)
            if key in keys or row["timePeriodStart"] != year:
                raise ValueError(f"Non-unique calendar-year observation: {key}")
            keys.add(key)
            if unit not in units:
                continue
            if not comparable_sdg(row):
                # Both feeds republish UNODC. Falling back to the same country
                # and year through WDI could silently reintroduce a case count.
                records.pop(key, None)
                continue
            records[key] = {
                "year": year,
                "rate": victim_rate(row["value"]),
                "source": "unsd",
                "reporter": row["source"],
            }
            notes = " ".join([row["source"], *row["footnotes"]]).casefold()
            if "unodc adjustment" in notes or "statistical modification" in notes:
                records[key]["method"] = "adjusted"
            if "estimates with confidence intervals" in notes and year >= 2021:
                records[key]["method"] = "estimated"
    if len(keys) != expected:
        raise ValueError("Missing entries in the paginated national SDG extract")

    # WHO provides a separate annual country estimate, with its own provenance.
    # An ineligible UNODC proxy cannot invalidate an independent WHO estimate.
    # Keep an eligible country-reported observation where the years coincide.
    for key, estimate in who_records(cache, units, manifest["who"]).items():
        records.setdefault(key, estimate)

    if "ne-304" in units:
        records.update(greenland_records(cache, manifest["greenland"]))

    latest = {}
    for (unit, year), record in records.items():
        if unit not in latest or year > latest[unit]["year"]:
            latest[unit] = record
    center = math.floor(statistics.median(row["year"] for row in latest.values()) + 0.5)
    start, end = center - WINDOW_RADIUS, center + WINDOW_RADIUS
    # A very recent outlier may still have another observation inside the window.
    chosen = {}
    for (unit, year), record in records.items():
        if start <= year <= end and (unit not in chosen or year > chosen[unit]["year"]):
            chosen[unit] = record
    return {"center": center, "start": start, "end": end}, chosen
