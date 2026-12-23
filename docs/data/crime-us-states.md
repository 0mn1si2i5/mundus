# U.S. county police statistics from state justice departments

The county layer includes reported murder and non-negligent manslaughter and a separate violent-crime series combining homicide, rape, robbery and aggravated assault. Each observation identifies its own source and calendar year. State police returns assign incidents to reporting jurisdictions, while the CDC mortality series assigns deaths to victims’ counties of residence.

## California

California DOJ’s July 2026 Crimes and Clearances file reports actual offenses by agency, county and year. We sum agency counts once per county. The state counts known victims for homicide, rape and aggravated assault and known incidents for robbery. Rates divide the county totals by the same year's July 1 resident population in the U.S. Census Bureau's Vintage 2025 county estimates. These denominators can differ from population estimates used in state publications. Before filtering, the 2025 totals match the published statewide counts of 1,374 homicides and 170,397 violent crimes. [DOJ annual data](https://data-openjustice.doj.ca.gov/sites/default/files/dataset/2026-07/Crimes_and_Clearances_with_Arson-1985-2025.csv) · [Census population estimates](https://www.census.gov/data/datasets/time-series/demo/popest/2020s-counties-total.html).

We omit county-years in which DOJ identifies missed or incomplete returns from an existing agency. Other sources can supply these county-years under their own names. In 2025, this excludes Fresno, Kern and San Diego counties. Newly reporting agencies contribute from their first report, including Gridley-Biggs in Butte County in July and the Los Angeles Port Police in June. The file covers 55 counties in 2025 and includes eligible annual observations back to 2020. State totals can include police reports assigned to an agency’s home county even when its service area crosses a county line. [DOJ codebook and agency reporting limitations](https://data-openjustice.doj.ca.gov/sites/default/files/dataset/2026-07/Crimes-Clear-Arson%20Context_06222026.pdf) · [Annual statistical release](https://oag.ca.gov/node/625792) · [DOJ terms](https://oag.ca.gov/conditions).

## New York

The New York State Division of Criminal Justice Services (DCJS) publishes a county total for each offense. We join the `County Total` entries to DCJS's violent-crime rates and county populations, supplied annually to DCJS by the FBI. We retain the state's published violent-crime rate and divide the murder count by the same county population for the homicide rate. The two source tables agree on the violent-crime count of every county-year in the 2019–2024 extract. [County and agency counts](https://data.ny.gov/d/ca8h-8gjq) · [County populations and rates](https://data.ny.gov/d/34dd-6g2j).

The five New York City boroughs have separate county totals. DCJS does not publish an agency breakdown within those boroughs in the open-data table. Elsewhere we omit county-years if any listed reporting agency supplied fewer than twelve months. Absent agencies leave no row to audit, so the state's county total remains a count of police-reported crime. The preliminary 2025 state dashboard flags incomplete NYPD murder submissions. The annual open-data snapshot used here goes through 2024. [DCJS dashboard](https://mypublicdashboard.ny.gov/t/OJRP_PUBLIC/views/NYSIndexCrimebyCountyandRegion/IndexDataTable) · [Open NY terms](https://data.ny.gov/dataset/OPEN-NY-Terms-Of-Use/77gx-ii52).

## Rebuild

```sh
python3 scripts/crime/us_county_state_sources.py --cache /tmp/mundus-crime-input/us-counties
```

The importer checks the SHA-256 of five source extracts. It writes the two metric-specific JSON inputs next to the external raw-data cache.
