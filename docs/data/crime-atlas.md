# Violent Crime Atlas

Mundus defaults to the most recent comparable annual observation for each place. The year above the place name applies to its rate. A separate 2022 setting shows the fixed historical edition and is preserved when sharing a point. The shared measure is intentional homicide victims per 100,000 people. Local records use each publisher’s counting basis and geographic coverage. Selecting the United States unlocks a second, separate FBI measure, violent offences per 100,000 residents. A shared point restores its reporting area and measure.

## Geography and missing observations

The national lookup uses the exhibit’s Natural Earth 1:50m topology. Small islands with published local boundaries can supplement the coastline. Each regional adapter records the administrative unit or reporting group for the observation. Municipalities and municipality-equivalent units are the finest permitted level. If the publisher combines several administrative units, the rate applies to the full reporting area. Individual municipalities inside that area do not inherit separate rates. Country-specific notes describe changes in boundaries, missing locations, and numerator definitions.

Solid white land indicates an unavailable rate. Once a regional source is selected for a country, a local gap stays white. The card shows a national figure separately where one exists. Without a verified regional layer, the national rate colours the country. Ocean is transparent and the shared disputed-area mask uses hatching. A published zero belongs to the first colour class. A rounded rate of zero alone does not establish that the recorded victim count was zero.

For the fixed 2022 edition, the national base uses World Development Indicators series VC.IHR.PSRC.P5 and fills gaps with country-reported, both-sex 2022 observations in UNdata’s SDG 16.1.1 series VC_IHR_PSRC. The latter excludes records identified as case counts in their footnotes. Regional, estimated and modelled aggregates are excluded from that supplement. The coverage CSV records the international series checked for every map unit, whether a local source has been integrated, its geographic level, and the number of usable rates. [World Bank indicator](https://data.worldbank.org/indicator/VC.IHR.PSRC.P5) · [UNSD data](https://unstats.un.org/sdgs/dataportal/database) · [UNdata terms](https://data.un.org/Host.aspx?Content=UNdataUse) · [Coverage inventory](../../public/data/crime/coverage.csv)

The default view uses one vote per map unit with an eligible national record. The median of their most recent years defines a seven-year window. Each national or local unit uses its latest qualified observation in that window. An unknown local value stays white even if a national or neighbouring value exists. The separately labelled national reference may have a different year. [National observations](crime-years.md) · [Dated regional sources](crime-regional-years.md)

Country-specific sources take precedence over OECD for Colombia (municipalities), Mexico (mixed state and municipal detail), France (overseas coverage), Italy (territorial definitions) and the United States (Census counties and county equivalents). The OECD crosswalk records exact reporting units, including groups of administrative units. Register differences can affect comparisons across borders. See the [OECD crosswalk](crime-oecd.md), [Americas sources](crime-americas.md) [regional sources](crime-regional.md), and [Brazilian municipalities](crime-brazil.md).

The U.S. uses the same Census county boundaries for both measures. The county rate applies to the whole named county, even when a major city name was used for search. This includes independent cities, Louisiana parishes and Alaska boroughs and census areas. The eight historical Connecticut counties match the mortality data. Observations match an exact five-digit FIPS code. Homicide by place of residence and CDC model estimates are identified in the card. The FBI state estimate appears separately, including when the county has no usable value. Washington, DC is a single county equivalent with exactly the district boundary, so its FBI district estimate also applies to the county-equivalent figure. [U.S. county boundaries and city search](crime-us-geography.md) · [County police data](crime-us-counties.md) · [County mortality data](crime-us-mortality.md) · [State-reported county data](crime-us-states.md)

## Assets and reconstruction

The globe draws offline-triangulated vector boundaries and colour classes. As the camera approaches the surface, the visible areas load more detailed boundaries, independently of the selected point. Country boundaries in the lookup index are losslessly encoded as TopoJSON arc deltas. For the result card only the selected country’s statistical index is requested. Larger geometry packages are partitioned into five-degree tiles for point-in-polygon lookup in the picker and card. The release verifier checks the compact overview, the compressed size of each index and initial tile, source links, checksums, missing states and rate arithmetic. The built-in selector and result card also work without WebGL.

To rebuild, use the pinned Python environments declared in each adapter. Keep downloads and intermediate GeoJSON outside the worktree. The adapters for the Americas, OECD and national releases document their inputs, hashes and parameters in the linked method notes. Run the dated regional and Brazilian adapters documented in the linked notes before running the compiler.

```sh
uv run scripts/crime/build.py --cache /tmp/mundus-crime-input --layers /tmp/mundus-crime-layers
pnpm data:verify
```

The final snapshot lives in `public/data/crime`. Its manifest is `src/data/manifests/crime-atlas.json`. Source attribution and applicable terms for the derived geography travel with the preview. [Geographic and statistical credits](../../public/data/crime/SOURCES.txt)
