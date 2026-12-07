# U.S. county homicide mortality

The CDC National Center for Injury Prevention and Control publishes county homicide death rates from the National Vital Statistics System, compiled by the National Center for Health Statistics from state death certificates. Geography is the deceased person's county of residence. A death recorded for a county can follow an assault that occurred elsewhere. [CDC county dataset](https://data.cdc.gov/d/psx4-wq38) · [CDC methodology](https://www.cdc.gov/injury-violence-data/about/index.html).

The November 5, 2026 snapshot includes full calendar years 2019–2024. The extract uses the all-method homicide series (`All_Homicide`) and the published crude rate per 100,000 residents. It excludes rolling twelve-month periods. CDC uses Census population measures and estimates. County populations are absent from this table, so the atlas retains the published rates without reconstructing denominators from rounded values. [Data dictionary](https://data.cdc.gov/api/views/psx4-wq38/files/4cd4fb74-439d-434e-8363-912cb84d1bcc?download=true&filename=Injury_DataDictionary.xlsx).

- **Observed** records retain the published rate and exact count. An explicit zero represents no registered homicide deaths among county residents for that year.
- **Modeled** records use CDC's published Bayesian estimate, which incorporates neighboring areas. CDC supplies a count range, usually 1–9 and occasionally 10–50 in this extract. The atlas identifies the estimate separately and omits the exact count.
- **Unavailable** records have a suppressed, unstable rate (`-999`) and are excluded from that year's observations. Each usable rate retains its own year.

There are 18,359 usable county-year records across 3,142 distinct historical county codes. In 2024, 3,049 of the source's 3,141 counties have usable rates, including 1,427 modeled estimates and 1,246 explicitly reported zero counts. Geography must match the source's five-digit FIPS code and boundary vintage. In particular, Connecticut is reported on the eight historical counties, and Alaska's former Valdez–Cordova Census Area has a record only in 2019.

The CDC catalog identifies this U.S. government work as public domain. Attribution belongs to the Centers for Disease Control and Prevention, National Center for Injury Prevention and Control and National Center for Health Statistics. [Dataset and licence metadata](https://data.cdc.gov/api/views/psx4-wq38.json) · [U.S. government works](https://www.usa.gov/government-works).

## Rebuild

The importer requests one sorted extract per calendar year, verifies its SHA-256 and uses a cache outside the worktree.

```sh
python3 scripts/crime/us_county_homicide.py \
  --cache /tmp/mundus-crime-input/us-counties \
  --output /tmp/mundus-crime-input/us-counties/homicide-health.json
```
