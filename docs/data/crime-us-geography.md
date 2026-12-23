# U.S. county geography

Both U.S. measures use the same 3,143 counties and county equivalents in the 50 states and Washington, DC. Los Angeles and Chicago appear in Los Angeles County and Cook County respectively. New York City's five boroughs each correspond to a county. Baltimore, St. Louis, Carson City and Virginia's independent cities are separate county equivalents. Louisiana uses parishes. Alaska uses boroughs, cities and boroughs, municipalities and census areas. [U.S. Census Bureau geographic definitions](https://www.census.gov/programs-surveys/economic-census/geographies/levels/2022-levels.html)

County search includes English and available Chinese city names and aliases from the exhibit's reviewed GeoNames major-city index, captured August 1, 2026. Mundus matches a city center to its containing county. Searching for Chicago or 芝加哥 finds the rate for all of Cook County. The citywide aliases for New York City lead to its five counties, and borough names lead to the corresponding county. GeoNames geographical data are licensed under CC BY 4.0. [GeoNames](https://www.geonames.org/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [GeoNames snapshot method](geonames-major-cities.md) · [New York City boroughs and counties](https://portal.311.nyc.gov/article/?kanumber=KA-02877)

The boundary vintage is 2021. Connecticut's mortality series still uses its eight historical counties. These counties are displayed under their original five-digit FIPS codes. The nine planning regions adopted in the 2022 Census boundary release have different boundaries. Alaska's 2021 geography includes the Chugach and Copper River census areas that replaced Valdez-Cordova. Observations using incompatible reporting areas are left unmatched. The year shown on a rate is the observation year. [Census county changes](https://www.census.gov/programs-surveys/geography/technical-documentation/county-changes.html)

The source is the U.S. Census Bureau's public-domain cartographic boundary file at 1:500,000. Mundus simplifies shared edges together. A county can have many separate islands. The globe retains those polygons, and the picker downloads only the five-degree tile containing the selected point. The two U.S. measures share these tile files. [2021 cartographic boundaries](https://www.census.gov/geographies/mapping-files/2021/geo/carto-boundary-file.html) · [Original county archive](https://www2.census.gov/geo/tiger/GENZ2021/shp/cb_2021_us_county_500k.zip)

```sh
uv run scripts/crime/us_county_geometry.py \
  --cache /tmp/mundus-crime-input/us-counties \
  --output /tmp/mundus-crime-input/us-counties/counties.geojson
```

The archive SHA-256 is `0262e163a6b2effa8e73863912814d499f6bdd07a05726960e0f4135ca62df1e`.
