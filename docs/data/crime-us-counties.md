# U.S. county crime from FBI Uniform Crime Reports

Mundus reconstructs annual reported violent offenses and murder/nonnegligent manslaughter from the FBI's 2019–2025 Return A master files. It joins participating agencies to 2021 Census counties and county equivalents. The result measures crime known to law enforcement in the reporting jurisdictions. Each rate is per 100,000 residents served by the included agencies. [FBI Crime Data Explorer, annual master files](https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/downloads) · [Census county geography](crime-us-geography.md)

## Offenses and reporting

- Each calendar month must have an actual-offenses card marked as a normal return or adjustment with the offense breakdown. The master file's header gives the **last reporting month**. A December header alone can represent a single month of data. An unavailable month disqualifies that agency-year.
- Murder counts include murder and nonnegligent manslaughter. Violent offenses sum murder/nonnegligent manslaughter, rape, robbery and aggravated assault. The FBI's assault total includes simple assaults, so the parser subtracts the simple-assault field. It reads rape and robbery totals once each. The FBI discontinued reporting under the legacy rape definition beginning in 2017. The annual sums preserve signed monthly corrections. [FBI Table 8 data declaration](https://ucr.fbi.gov/crime-in-the-u.s/2019/crime-in-the-u.s.-2019/tables/table-8/table-8-data-declaration.pdf)
- A genuine annual zero from qualifying agencies remains zero. No population minimum is imposed. CDC homicide deaths used elsewhere in the atlas have a different definition and geography. [Mortality source](crime-us-mortality.md)

## County assignment and coverage

1. Match the master file's seven-character agency identifier to the FBI agency directory. Every matching nine-character identifier must agree on the county. Independent cities retain their distinct names and codes, including Baltimore city, St. Louis city and Fairfax city. Washington's Metropolitan Police Department serves the District of Columbia, which has exactly one county equivalent. [FBI agency directory example](https://cde.ucr.cjis.gov/LATEST/agency/byStateAbbr/MD)
2. For an agency without an identified county in the directory, the master's county code can resolve it when at least two independently matched agencies in that state and year establish one unambiguous FIPS match. An explicit multi-county directory listing or multiple county slots in the master disqualifies the agency. The five New York City counties need separate borough-level source data. A citywide NYPD total cannot locate its offenses by borough.
3. Exclude agencies covered by another reporting agency. Exclude the receiving agency as well if its covered jurisdictions identify a different county. Exclude records with zero assigned resident population, including campus, transit and other special-purpose agencies. A headquarters address alone cannot locate their offenses.
4. Sum the **served population** of participating single-county agencies with 12 complete monthly returns. It must reach 90% of the resident population assigned to eligible agencies in the FBI file and fall within 90–110% of the independent Census county population for that year. The upper bound detects incompatible or overlapping denominators. Census population is used for this coverage check, while the FBI served population is the rate denominator. The Census inputs are the 2019, 2021 and 2025 vintages, preferring the latest available estimate for each county-year. [Census population estimates](https://www.census.gov/programs-surveys/popest/data/data-sets.html)
5. Sum observed offenses from those same agencies. There is no population apportionment of multi-county offenses or extrapolation to uncovered areas. Differences in reporting, police practices and coverage affect comparisons. This is a Mundus aggregation of FBI records. FBI Table 10 contains individual county agencies and on its own omits crimes handled by city agencies.

## Snapshot

The FBI input contributes both measures in 9,210 county-years across 1,970 counties. Other sources and the atlas's date-selection rules determine the final map coverage. Official complete zero observations include 3,420 county-years for murder and 17 for violent offenses.

| Year | Eligible counties |
| ---: | ----------------: |
| 2019 |             1,298 |
| 2020 |             1,256 |
| 2021 |             1,186 |
| 2022 |             1,387 |
| 2023 |             1,403 |
| 2024 |             1,406 |
| 2025 |             1,274 |

Independent checks against the FBI's published city tables reproduce San Francisco's 2019 figures of 5,933 violent offenses and 40 murders. A 2025 comparison across California, Florida, Illinois, Texas and Washington matched 1,292 city-table rows by city name and exact served population. Both the violent-offense and homicide totals agreed in every match. In 2025 Tampa reported 1,400 and 17, San Francisco 3,964 and 28, and Chicago 11,417 and 346. The FBI can revise historical master records after publication of a year's tables. [FBI 2019 California city table](https://ucr.fbi.gov/crime-in-the-u.s/2019/crime-in-the-u.s.-2019/tables/table-8/table-8-state-cuts/california.xls) · [FBI 2025 city tables, downloadable archive resolver](https://cde.ucr.cjis.gov/LATEST/s3/signedurl?key=cius%2F2025%2Foffenses-known-to-le-2025.zip)

## Rebuild

Generate `counties.geojson` in the external cache as described in the geography note, then run this command. It writes `crime.json` and `homicide-ucr.json` in that directory. Raw files are cached outside the worktree. The source list pins the FBI annual archives, FBI state directories, FBI record layout and Census population files by SHA-256. A changed input requires review. FBI and Census federal statistical data are public domain. [FBI master-file layout, downloadable archive resolver](https://cde.ucr.cjis.gov/LATEST/s3/signedurl?key=master_files%2Freta%2Freta-help.zip) · [Source checksums](../../scripts/crime/us-county-ucr-sources.json)

```sh
python3 scripts/crime/us_county_crime.py /tmp/mundus-crime-input/us-counties
```
