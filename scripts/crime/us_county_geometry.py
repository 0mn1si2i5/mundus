# /// script
# requires-python = ">=3.11"
# dependencies = ["pyshp==2.3.1", "shapely==2.1.2"]
# ///
"""Build 2021 U.S. county and county-equivalent boundaries for both crime measures."""

import argparse
import hashlib
import json
from pathlib import Path

import shapefile
import shapely
from shapely.geometry import Point, mapping, shape

from national_years import checked_input

SOURCE_FILE = "cb_2021_us_county_500k.zip"
SOURCE = {
    "url": f"https://www2.census.gov/geo/tiger/GENZ2021/shp/{SOURCE_FILE}",
    "sha256": "0262e163a6b2effa8e73863912814d499f6bdd07a05726960e0f4135ca62df1e",
}
SOURCE_INFO = {
    "label": "U.S. Census Bureau · 2021 Cartographic Boundary Files",
    "url": "https://www.census.gov/geographies/mapping-files/2021/geo/carto-boundary-file.html",
    "license": "U.S. Census Bureau, public domain",
    "noteEn": "County and county-equivalent boundaries, 1:500,000 (2021), generalized by Mundus.",
}
LEVELS = {
    "03": "city and borough",
    "04": "borough",
    "05": "census area",
    "06": "county",
    "12": "municipality",
    "15": "parish",
    "25": "independent city",
}


def add_city_names(attributes, polygons):
    root = Path(__file__).resolve().parents[2]
    manifest = json.loads((root / "src/data/manifests/geonames-major-cities.json").read_text())
    asset = manifest["derivedAsset"]
    raw = (root / asset["path"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != asset["sha256"]:
        raise ValueError("GeoNames city names differ from the reviewed major-city index")
    index = json.loads(raw)
    if index["formatVersion"] != 2:
        raise ValueError("Expected GeoNames city index format 2")
    strings = index["strings"]
    tree = shapely.STRtree(polygons)
    cities = {}
    for row in index["rows"]:
        city, lat, lon, _, _, country, en, zh, _, _, _, _, aliases, _ = row
        if strings[country] != "US":
            continue
        point = Point(lon / 100_000, lat / 100_000)
        matches = tree.query(point, predicate="covered_by")
        if len(matches) != 1:
            raise ValueError(f"GeoNames city {city} has {len(matches)} U.S. county matches")
        county_ids = [attributes[matches[0]]["id"]]
        if city == 5128581:  # New York City comprises five entire counties.
            county_ids = ["36005", "36047", "36061", "36081", "36085"]
        for county in county_ids:
            cities.setdefault(county, set()).update(strings[i] for i in (en, zh, *aliases))
    for county in attributes:
        if names := cities.get(county["id"]):
            county["cityNames"] = sorted(names)


def build_counties(cache, output):
    archive = cache / SOURCE_FILE
    checked_input(archive, SOURCE)
    attributes = []
    polygons = []
    with shapefile.Reader(str(archive)) as reader:
        for record in reader.iterShapeRecords():
            r = record.record.as_dict()
            if int(r["STATEFP"]) > 56:  # All territorial FIPS codes begin at 60.
                continue
            fips = r["GEOID"]
            if fips == "11001":
                level = "district"
            elif fips == "32510":
                level = "independent city"
            else:
                level = LEVELS[r["LSAD"]]
            attributes.append(
                {
                    "id": fips,
                    "name": f'{r["NAMELSAD"]} ({r["STUSPS"]})',
                    "level": level,
                    "stateCode": r["STUSPS"],
                    "stateName": r["STATE_NAME"],
                    "stateFips": r["STATEFP"],
                }
            )
            polygons.append(shape(record.shape.__geo_interface__))

    if len({r["id"] for r in attributes}) != 3143 or len(attributes) != 3143:
        raise ValueError("Expected all 3,143 distinct 2021 counties and county equivalents")
    if len({r["stateFips"] for r in attributes}) != 51:
        raise ValueError("Expected the 50 states and Washington, DC")
    if not shapely.coverage_is_valid(polygons):
        raise ValueError("Unexpected overlaps or unmatched county edges in Census geography")

    add_city_names(attributes, polygons)

    # Simplify each shared edge once. Spatially separate islands and independent-city
    # holes belong to their legal county-equivalent feature throughout the operation.
    simplified = shapely.coverage_simplify(polygons, tolerance=0.005)
    if (
        not shapely.is_valid(simplified).all()
        or shapely.is_empty(simplified).any()
        or not shapely.coverage_is_valid(simplified)
        or (shapely.get_num_geometries(polygons) != shapely.get_num_geometries(simplified)).any()
    ):
        raise ValueError("Generalization changed the county coverage or lost an island")
    features = [
        {"type": "Feature", "properties": p, "geometry": mapping(g)}
        for p, g in zip(attributes, simplified, strict=True)
    ]
    features.sort(key=lambda f: f["properties"]["id"])
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w") as stream:
        json.dump(
            {"type": "FeatureCollection", "sourceInfo": SOURCE_INFO, "features": features},
            stream,
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":"),
        )
        stream.write("\n")
    print(f"Wrote {len(features):,} U.S. county boundaries to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True, help="External Census download directory")
    parser.add_argument("--output", type=Path, required=True, help="Destination GeoJSON file")
    args = parser.parse_args()
    build_counties(args.cache, args.output)
