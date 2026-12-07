# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5", "pyshp==2.3.1"]
# ///
"""Build calendar-2022 regional homicide layers from hash-checked public inputs."""

import argparse
import csv
import hashlib
import json
from io import BytesIO, StringIO
import subprocess
from pathlib import Path
from zipfile import ZipFile

FR_CATALOG = "https://www.data.gouv.fr/datasets/bases-statistiques-communale-departementale-et-regionale-de-la-delinquance-enregistree-par-la-police-et-la-gendarmerie-nationales"

# Byte hashes cover the uncompressed HTTP entities in the external cache.
SOURCES = {
    "mauritius-victims.xlsx": (
        "https://statsmauritius.govmu.org/Documents/Statistics/Digests/CJS/Digest_CJS_Yr22_281223.xlsx?download=1",
        "2e5e2c211d1ad09cc1e44b0fc7af3a908facf8bbdbfd49fedf650e06cf3eba4a",
    ),
    "mauritius-population.xlsx": (
        "https://statsmauritius.govmu.org/Documents/Census_and_Surveys/Census2022/HPC_TR_Vol2_Demography_Yr22.xlsx?download=1",
        "2ec126bc1dbf0e9424b6498b9f92a4e56e10d5ed4aa24266c7447868452e4351",
    ),
    "mauritius-boundaries.zip": (
        "https://data.humdata.org/dataset/30c13830-6f14-46db-acd9-29eae51c540a/resource/2832fe0a-e89e-44df-84e1-a2c12117cc60/download/mus_adm_2020_v2_shp.zip",
        "db3771e99abb14a4e835fcb5ad32380ee47c9c0845556609ae20fd7bf232c50c",
    ),
    "mauritius-naturalearth.json": (
        "https://services8.arcgis.com/QQGMu3AgoCvivmaQ/arcgis/rest/services/ne_10m_admin_1_states_provinces/FeatureServer/0/query?where=adm0_a3%3D%27MUS%27&outFields=iso_3166_2%2Cname_en%2Cname%2Ctype_en&orderByFields=iso_3166_2&outSR=4326&geometryPrecision=5&maxAllowableOffset=0.001&f=geojson",
        "c5cd7d866d0d591902bb11c76690a3c3c83a959c8fda626f75e52d81f31c08fe",
    ),
    "russia-rates.csv": (
        "https://roschart.ru/api/dataset/rus-sdg-in-russia-2023-chislo-lic-poterpevshih-ot-prestuplen?format=csv",
        "6278397e5ddac156cbfd0318b1902eea06fd0bf571700c5bd88f3c76c02e9581",
    ),
    "russia-boundaries.json": (
        "https://services8.arcgis.com/QQGMu3AgoCvivmaQ/arcgis/rest/services/ne_10m_admin_1_states_provinces/FeatureServer/0/query?where=adm0_a3%3D%27RUS%27&outFields=iso_3166_2%2Cname_en%2Cname_ru%2Ctype_en&orderByFields=iso_3166_2&outSR=4326&geometryPrecision=4&maxAllowableOffset=0.012&f=geojson",
        "f3b1e8c0883ff4b2abc6c840e4d3c032ec286646864dfdf619bfdb326be4bf4b",
    ),
    "malaysia-rates.csv": (
        "https://storage.dosm.gov.my/sdg/sdg_16-1-1.csv",
        "8b60438b44acccb4f81daa7a2c7b64d8112499d34db1d7d04bf455c74a3009e6",
    ),
    "malaysia-boundaries.json": (
        "https://cdn.jsdelivr.net/gh/dosm-malaysia/data-open@b057365ccbf26cbe3db1c043668f6a0efe811cb2/datasets/geodata/administrative_1_state.geojson",
        "538f9301431c9f4a7c9262b419c9f6705fdfc57275aedf44c7bbbd7aff748587",
    ),
    "italy-best.zip": (
        "https://www.istat.it/wp-content/uploads/2025/06/Bes_dei_territori_edizione_2025.zip",
        "90f90043ad3dc3cf190f836851f32f302b08debfa56a2fa1d190a3d28192b72e",
    ),
    "italy-boundaries.json": (
        "https://cdn.jsdelivr.net/gh/openpolis/geojson-italy@4cbabcf507f5de7276dfceadcf7a31ad0f13ea0d/geojson/limits_IT_provinces.geojson",
        "9dc1a91eaabca2c08a0b661243a8c980b4c7b2aa5d3c3b4b8866069a6476dc21",
    ),
    "italy-regions.json": (
        "https://cdn.jsdelivr.net/gh/openpolis/geojson-italy@4cbabcf507f5de7276dfceadcf7a31ad0f13ea0d/geojson/limits_IT_regions.geojson",
        "52c961219041659656d3029fba474e667a9879258e244a3051e1c3c87391e0a7",
    ),
    "india-population.xlsx": (
        "https://www.ncrb.mha.gov.in/uploads/nationalcrimerecordsbureau/custom/1701860481TABLE1A1.xlsx",
        "6d9c6ffb2fe817864c2dbef33b4d5d9cb8b841c4ffe8f456474dffb48275a28a",
    ),
    "india-victims.xlsx": (
        "https://www.ncrb.mha.gov.in/uploads/nationalcrimerecordsbureau/custom/1701860903TABLE1A4.xlsx",
        "64c58691186d1b2427b32e6a65dc8d958b578a49662c53f1e09c04e2cfaa783a",
    ),
    "india-boundaries.json": (
        "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/IND/ADM1/geoBoundaries-IND-ADM1_simplified.geojson",
        "c9a7c06e804b1c9693953d2be6375f26f452ba5ae799a9d407641bcd71b3f2f5",
    ),
    "france-2022.json": (
        "https://tabular-api.data.gouv.fr/api/resources/2b27a675-e3bf-41ef-a852-5fb9ab483967/data/?indicateur__exact=Homicides&annee__exact=2022&page_size=110",
        "3984aa4ef2b5991e5166e518dc9d7476d34d8eef649d50371850cf70155cf42b",
    ),
    "france-boundaries.json": (
        "https://cdn.jsdelivr.net/gh/gregoiredavid/france-geojson@5d34ee6d0140c29f785fdb047d9329f1aab58833/departements-avec-outre-mer.geojson",
        "0c331e85eef244d8014f68a4c256bb732e28776aceec53ddf849624f2eb6c163",
    ),
}


def read_source(cache, filename):
    url, expected = SOURCES[filename]
    path = cache / filename
    if not path.exists():
        part = path.with_suffix(path.suffix + ".download")
        subprocess.run(["curl", "--fail", "--location", "--silent", "--show-error",
                        "--compressed", "--retry", "2", "--max-time", "480",
                        "--output", str(part), url], check=True)
        if hashlib.sha256(part.read_bytes()).hexdigest() != expected:
            part.unlink()
            raise ValueError(f"Downloaded content changed: {filename}")
        part.replace(path)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"Cached content changed: {filename}")
    return data


def feature(geometry, identifier, name, level, source, *, victims, population):
    if type(victims) is not int or victims < 0 or type(population) is not int or population <= 0:
        raise ValueError(f"Invalid count or denominator for {identifier}")
    return {
        "type": "Feature",
        "geometry": geometry,
        "properties": {
            "id": identifier, "name": name, "level": level, "source": source,
            "victims": victims, "population": population,
            "rate": 100_000 * victims / population,
        },
    }


def france(cache):
    rows = json.loads(read_source(cache, "france-2022.json"))["data"]
    by_code = {r["Code_departement"]: r for r in rows}
    if len(rows) != len(by_code) or len(rows) != 101 or sum(r["nombre"] for r in rows) != 958:
        raise ValueError("Unexpected SSMSI snapshot")
    features = []
    for area in json.loads(read_source(cache, "france-boundaries.json"))["features"]:
        code = area["properties"]["code"]
        row = by_code.pop(code)
        if (row["annee"], row["indicateur"], row["unite_de_compte"]) != (2022, "Homicides", "Victime"):
            raise ValueError(f"Invalid France indicator: {code}")
        if row["insee_pop_millesime"] == 2022:
            population = row["insee_pop"]
        elif code == "976" and row["insee_pop_millesime"] == 2017:
            # INSEE Flash Mayotte 142, July 2022, estimates the 1 January 2022 population.
            population = 299_350
        else:
            raise ValueError(f"Unexpected denominator year: {code}")
        features.append(feature(area["geometry"], f"FR-{code}", area["properties"]["nom"],
                                "department", "fr-ssmsi", victims=row["nombre"], population=population))
    if by_code:
        raise ValueError(f"French departments without geometry: {sorted(by_code)}")
    return {
        "label": "SSMSI / INSEE · IGN / Grégoire David",
        "url": FR_CATALOG,
        "license": "Licence Ouverte 2.0",
        "noteEn": "Police and gendarmerie records by place of offence, including fatal intentional assault. Mayotte uses INSEE’s 2022 population estimate.",
        "noteZh": "按案发地统计警方和宪兵登记的受害者，包括故意伤害致死。马约特使用法国统计局的 2022 年人口估计。"
    }, features


def india(cache):
    from openpyxl import load_workbook

    def table(name):
        book = load_workbook(BytesIO(read_source(cache, name)), read_only=True, data_only=True)
        try:
            return list(book.active.values)
        finally:
            book.close()

    population_rows = table("india-population.xlsx")
    count_rows = table("india-victims.xlsx")
    group_names = ("Murder (Sec.302 IPC)", "Culpable Homicide not Amounting to Murder (Sec. 304 IPC)",
                   "Dowry Deaths (Sec.304-B IPC)")
    columns = [count_rows[3].index(label) + 1 for label in group_names]
    if any(count_rows[6][column] != "V" for column in columns):
        raise ValueError("NCRB count column is not a victim count")
    if population_rows[2][5] != "Mid-Year Projected Population (in Lakhs) (2022)":
        raise ValueError("NCRB denominator definition changed")
    populations = {row[1]: round(row[5] * 100_000) for row in population_rows if str(row[0]).isdigit()}
    counts = {row[1]: (sum(row[i] for i in columns), int(row[0])) for row in count_rows if str(row[0]).isdigit()}
    if len(counts) != 36 or counts.keys() != populations.keys() or sum(t[0] for t in counts.values()) != 40_130:
        raise ValueError("India rows do not reconcile to the 36 reporting areas and the UNODC national count")
    names = {
        "Andaman & Nicobar": "A&N Islands",
        "Dadra and Nagar Haveli and Daman and Diu": "D&N Haveli and Daman & Diu",
    }
    features = []
    for area in json.loads(read_source(cache, "india-boundaries.json"))["features"]:
        name = area["properties"]["shapeName"]
        reporting_name = names.get(name, name)
        victims, serial = counts.pop(reporting_name)
        # NCRB numbers 1–28 refer to states and 29–36 to union territories.
        level = "state" if serial <= 28 else "territory"
        features.append(feature(area["geometry"], f"IN-{serial:02d}", name, level, "in-ncrb",
                                victims=victims, population=populations[reporting_name]))
    if counts:
        raise ValueError(f"India reporting areas without geometry: {sorted(counts)}")
    return {
        "label": "National Crime Records Bureau / DataMeet · geoBoundaries",
        "url": "https://www.ncrb.mha.gov.in/crime-in-india-table-content?year=2022",
        "license": "Government Open Data License – India / CC BY 2.5 IN",
        "noteEn": "The UNODC mapping includes murder, culpable homicide not amounting to murder, and dowry deaths. Population projections are reported to the nearest 10,000.",
        "noteZh": "按联合国毒罪办的印度口径，合计谋杀、未构成谋杀的可归责杀人及嫁妆死亡的受害人数。官方年中人口预测精确到万人。"
    }, features


def italy(cache):
    from openpyxl import load_workbook

    with ZipFile(BytesIO(read_source(cache, "italy-best.zip"))) as archive:
        table = archive.read("Indicatori_per_provincia_sesso_ed.2025.xlsx")
    book = load_workbook(BytesIO(table), read_only=True, data_only=True)
    try:
        rows = iter(book.active.values)
        header = next(rows)
        year = header.index("V2022")
        rates = {}
        for row in rows:
            if row[1:4] != ("07SIC001P", "Omicidi volontari", "Totale"):
                continue
            if row[5] != "Per 100.000 abitanti":
                raise ValueError("Unexpected Italian rate unit")
            # W_GEO is a workbook sort key, not the official ISTAT province code.
            subcode = row[-1].split("-")[-1]
            if row[4] == "Sardegna" or (subcode.isdigit() and subcode != "000"):
                value = row[year]
                rates[row[4]] = 0.0 if value == "-" else float(value.replace(",", "."))
    finally:
        book.close()

    def reported(area, code, name, reporting_name, level):
        return {
            "type": "Feature", "geometry": area["geometry"],
            "properties": {"id": f"IT-{code}", "name": name, "level": level,
                           "source": "it-istat", "rate": rates.pop(reporting_name)},
        }

    # Sardinia's four published provincial rates use pre-2006 territories. Use its
    # regional observation on the matching regional boundary, including all islands.
    sardinia = next(f for f in json.loads(read_source(cache, "italy-regions.json"))["features"]
                    if f["properties"]["reg_name"] == "Sardegna")
    features = [reported(sardinia, "R20", "Sardegna", "Sardegna", "region")]
    # A metropolitan city is province-sized and includes its surrounding municipalities.
    metropolitan = {"001", "010", "015", "027", "037", "048", "058", "063", "072", "080", "082", "083", "087"}
    for area in json.loads(read_source(cache, "italy-boundaries.json"))["features"]:
        props = area["properties"]
        if props["reg_name"] == "Sardegna":
            continue
        name, code = props["prov_name"], props["prov_istat_code"]
        reporting_name = "Aosta" if code == "007" else name
        level = "region" if code == "007" else "metropolitan city" if code in metropolitan else "province"
        features.append(reported(area, code, name, reporting_name, level))
    if set(rates) != {"Cagliari", "Nuoro", "Oristano", "Sassari"} or len(features) != 103:
        raise ValueError(f"Italian territorial coverage changed: {sorted(rates)}")
    return {
        "label": "Istat / Ministero dell’Interno · openpolis",
        "url": "https://www.istat.it/notizia/bes-dei-territori-edizione-2025/",
        "license": "CC BY 4.0",
        "noteEn": "Istat counts each victim of a completed intentional homicide and publishes rates to one decimal place. Sardinia uses the island-wide rate because the provincial series follows older boundaries.",
        "noteZh": "意大利统计局按既遂故意杀人受害人数统计，公布的每十万人率保留一位小数。撒丁岛省级序列沿用旧边界，因此使用全岛的大区值。"
    }, features


def malaysia(cache):
    rows = csv.DictReader(StringIO(read_source(cache, "malaysia-rates.csv").decode()))
    rates = {r["state"]: float(r["value"]) for r in rows
             if r["date"] == "2022-01-01" and r["sex"] == "both" and r["state"] != "Malaysia"}
    geometries = {f["properties"]["state"]: f
                  for f in json.loads(read_source(cache, "malaysia-boundaries.json"))["features"]}
    if len(rates) != 14 or len(geometries) != 16:
        raise ValueError("Unexpected 2022 Malaysian reporting coverage")

    # The two pairs each consist of disjoint territories. Retain all their polygons.
    combined = {"Sabah": "W.P. Labuan", "W.P. Kuala Lumpur": "W.P. Putrajaya"}
    features = []
    for name, rate in rates.items():
        area = geometries.pop(name)
        geometry = area["geometry"]
        display_name, level = name, "state"
        if name in combined:
            other_name = combined[name]
            other = geometries.pop(other_name)["geometry"]
            if geometry["type"] != "MultiPolygon" or other["type"] != "MultiPolygon":
                raise ValueError("Unexpected DOSM boundary type")
            geometry = {"type": "MultiPolygon", "coordinates": geometry["coordinates"] + other["coordinates"]}
            display_name, level = f"{name} / {other_name}", "region"
        code = area["properties"]["code_state"]
        features.append({
            "type": "Feature", "geometry": geometry,
            "properties": {"id": f"MY-{code:02d}", "name": display_name, "level": level,
                           "source": "my-dosm", "rate": rate}
        })
    if geometries:
        raise ValueError(f"Unmatched Malaysia boundaries: {sorted(geometries)}")
    return {
        "label": "Royal Malaysia Police / Department of Statistics Malaysia",
        "url": "https://open.dosm.gov.my/data-catalogue/sdg_16-1-1",
        "license": "CC BY 4.0 / Malaysia Open Data License",
        "noteEn": "The police victim rate uses 2022 mid-year population. Sabah includes Labuan, and Kuala Lumpur includes Putrajaya.",
        "noteZh": "警方按 2022 年年中人口计算受害率。沙巴包含纳闽，吉隆坡包含布城。"
    }, features


def mauritius(cache):
    from openpyxl import load_workbook
    import shapefile

    book = load_workbook(BytesIO(read_source(cache, "mauritius-victims.xlsx")), read_only=True, data_only=True)
    try:
        rows = list(book[" Table 17"].values)
        if "victims" not in rows[1][0] or rows[6][0] != "Intentional homicide" or rows[6][11] != 29:
            raise ValueError("Unexpected Mauritius victim table")
        spelling = {"Pamplemouses": "Pamplemousses", "Riviere du Rempart": "Rivière du Rempart"}
        counts = {spelling.get(name, name): victims for name, victims in zip(rows[4][1:11], rows[6][1:11])}
    finally:
        book.close()
    book = load_workbook(BytesIO(read_source(cache, "mauritius-population.xlsx")), read_only=True, data_only=True)
    try:
        rows = list(book["D1"].values)
        if rows[2][1] != "Resident population" or rows[3][1] != "Both sexes":
            raise ValueError("Unexpected Mauritius denominator")
        totals = {rows[i-1][0]: row[1] for i, row in enumerate(rows) if str(row[0]).strip() == "All ages"}
    finally:
        book.close()

    def reported(geometry, code, name, level):
        census_key = "ISLAND OF RODRIGUES" if name == "Rodrigues" else name.upper().replace("È", "E") + " DISTRICT"
        return feature(geometry, code, name, level, "mu-stats", victims=counts.pop(name), population=totals[census_key])

    features = []
    with ZipFile(BytesIO(read_source(cache, "mauritius-boundaries.zip"))) as archive:
        files = {ext: BytesIO(archive.read(f"mus_admbnda_adm1_2020_v2.{ext}")) for ext in ("shp", "dbf", "shx")}
        with shapefile.Reader(**files) as shapes:
            for area in shapes.iterShapeRecords():
                if area.record["ADM1_TYPE"] != "District":
                    continue
                name = area.record["ADM1_EN"]
                name = {"Plaine Wilhems": "Plaines Wilhems", **spelling}.get(name, name)
                features.append(reported(area.shape.__geo_interface__, area.record["ADM1_PCODE"], name, "district"))
    # The three outer shapes in the OCHA zip credit a different third-party
    # source. For island geometry use the public-domain Natural Earth release.
    for area in json.loads(read_source(cache, "mauritius-naturalearth.json"))["features"]:
        code = area["properties"]["iso_3166_2"]
        if code == "MU-RO":
            features.append(reported(area["geometry"], code, "Rodrigues", "territory"))
        elif code == "MU-AG":
            features.append({"type": "Feature", "geometry": area["geometry"],
                             "properties": {"id": code, "name": "Agaléga", "level": "territory",
                                            "source": "mu-stats", "rate": None}})
    if (counts or len(features) != 11 or sum(f["properties"].get("victims", 0) for f in features) != 29
            or sum(f["properties"].get("population", 0) for f in features) != totals["REPUBLIC OF MAURITIUS"]):
        raise ValueError("Mauritius districts and Rodrigues do not reconcile to the two official tables")
    return {
        "label": "Adapted from data from Statistics Mauritius · Mauritius Police Force / NDRRMC / OCHA / Natural Earth",
        "url": SOURCES["mauritius-victims.xlsx"][0],
        "license": "© Government of Mauritius / CC BY 3.0 IGO / Natural Earth public domain",
        "noteEn": "Reported victims by district and the 2022 resident census. Rodrigues is listed separately. The homicide table omits the other outer islands.",
        "noteZh": "按地区登记的受害人数除以 2022 年人口普查的常住人口。罗德里格斯岛单列，其他外岛没有地区受害人数。"
    }, features


def russia(cache):
    rows = csv.reader(StringIO(read_source(cache, "russia-rates.csv").decode("utf-8-sig")), delimiter=";")
    header = next(rows)
    if header[8] != "2022" or header[-1] != "2022":
        raise ValueError("Russian yearbook columns changed")
    data = {r[0]: (int(r[8]), float(r[-1].replace(",", "."))) for r in rows}
    if data["Российкая Федерация"] != (9366, 6.4):
        raise ValueError("Russian yearbook total changed")

    # The shape catalogue and the statistical yearbook use different official,
    # abbreviated or historical spellings for these otherwise identical subjects.
    aliases = {
        "RU-AD": "Республика Адыгея (Адыгея)", "RU-ALT": "Алтайский край",
        "RU-ARK": "Архангельская область (без АО)", "RU-CE": "Чеченская Республика",
        "RU-CU": "Чувашская Республика-Чувашия", "RU-KB": "Кабардино-Балкарская Республика",
        "RU-KC": "Карачаево-Черкесская Республика", "RU-KEM": "Кемеровская область – Кузбасс",
        "RU-KHM": "Ханты-Мансийский автономный округ – Югра", "RU-MOS": "г. Москва",
        "RU-SA": "Республика Саха (Якутия)", "RU-SE": "Республика Северная Осетия- Алания",
        "RU-SPE": "г. Санкт-Петербург", "RU-TYU": "Тюменская область (без АО)",
        "RU-UD": "Удмуртская Республика", "RU-YAN": "Ямало-Hенецкий автономный округ",
    }
    # Natural Earth's codes for Moscow City and Moscow Oblast are interchanged,
    # and it duplicates the Altai Republic label on the adjacent Altai Krai polygon.
    identifiers = {"RU-MOS": "RU-MOW", "RU-MOW": "RU-MOS"}
    names = {"RU-MOS": "Moscow", "RU-MOW": "Moscow Oblast", "RU-ALT": "Altai Krai"}
    features = []
    for area in json.loads(read_source(cache, "russia-boundaries.json"))["features"]:
        props = area["properties"]
        code = props["iso_3166_2"]
        if code in {"UA-40", "UA-43", "RU-X01~"}:
            continue
        key = aliases.get(code, props["name_ru"])
        if key not in data:
            key = "Республика " + key
        victims, rate = data.pop(key)
        if "Республика" in key:
            level = "republic"
        elif "край" in key:
            level = "territory"
        elif "округ" in key:
            level = "district"
        elif key.startswith("г. "):
            level = "municipality"
        else:
            level = "region"
        name = names.get(code, props["name_en"])
        features.append({
            "type": "Feature", "geometry": area["geometry"],
            "properties": {"id": identifiers.get(code, code), "name": name, "level": level,
                           "source": "ru-rosstat", "victims": victims, "rate": rate}
        })
    remaining = {key for key in data if not key.endswith(" федеральный округ")}
    expected = {"Российкая Федерация", "Архангельская область", "Тюменская область",
                "Республика Крым", "г. Севастополь"}
    if remaining != expected or len(features) != 83:
        raise ValueError(f"Unexpected Russian statistical units: {remaining ^ expected}")
    return {
        "label": "Rosstat · Roschart / Natural Earth",
        "url": "https://roschart.ru/dataset/rus-sdg-in-russia-2023-chislo-lic-poterpevshih-ot-prestuplen",
        "license": "Rosstat open data terms / Natural Earth public domain",
        "noteEn": "Rosstat’s criminal justice series includes intentional serious injury causing death. Where autonomous districts are shown individually, the surrounding regions use rates excluding them.",
        "noteZh": "俄罗斯统计局的刑事司法序列包含故意重伤致死。自治区单列，周围州采用已经扣除这些自治区的发生率。"
    }, features


BUILDERS = {"FRA": france, "IND": india, "ITA": italy, "MUS": mauritius, "MYS": malaysia, "RUS": russia}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path("/tmp/mundus-crime-input/regional"))
    parser.add_argument("--out", type=Path, default=Path("/tmp/mundus-crime-layers/regional"))
    parser.add_argument("countries", nargs="*", metavar="ISO3")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    args.out.mkdir(parents=True, exist_ok=True)
    for country in args.countries or BUILDERS:
        if country not in BUILDERS:
            parser.error(f"Unknown regional layer {country}")
        info, features = BUILDERS[country](args.cache)
        features.sort(key=lambda f: f["properties"]["id"])
        layer = {"type": "FeatureCollection", "sourceInfo": info, "features": features}
        output = args.out / f"{country}.json"
        temporary = output.with_suffix(".tmp")
        temporary.write_text(json.dumps(layer, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n")
        temporary.replace(output)
        print(f"{country}: {len(features)} areas")


if __name__ == "__main__":
    main()
