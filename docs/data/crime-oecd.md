# OECD regional homicide figures for 2022

OECD published a 2022 intentional-homicide rate for at least one genuinely subnational reporting area in 40 countries in the Safety – Regions release used here. The adapter supplies 1,633 polygons, of which 1,575 have usable rates. A dedicated national adapter can supply a more detailed geography in the exhibit.

The measure is `HOMIC`, total sex and age, annual, cases per 100,000 people (`CS_10P5PS`). These are the rates reported by OECD. Publication precision varies. A displayed zero can be a rounded rate. Rates are neither reconstructed from rounded values nor added across areas. OECD territorial levels 2 and 3 (TL2, TL3) describe the reporting geography, which can be a statistical grouping of administrative units.

- **TL3 (30 countries)** — Belgium, Bulgaria, Costa Rica, Croatia, Czechia, Denmark, Estonia, Finland, France, Germany, Hungary, Ireland, Italy, Japan, Korea, Latvia, Lithuania, Malta, the Netherlands, Norway, Poland, Portugal, Romania, Serbia, Slovakia, Slovenia, Spain, Switzerland, Türkiye and the United Kingdom.
- **TL2 (10 countries)** — Australia, Austria, Canada, Chile, Colombia, Greece, Iceland, Israel, Mexico and the United States. Mexico's smaller OECD reporting areas group municipalities. Its TL2 pack covers all 32 federal entities. An available municipal source takes priority.
- **Missing** — An area with no 2022 observation, or without a verified correspondence between the source boundary and the OECD region, stays uncoloured. Some boundaries use a different reference year. The 2025 UK definitions, for example, give 182 ITL3 areas, of which 149 have matching 2022 rates. Israel's Northern District carries OECD flag W (includes data from another category) and stays uncoloured. Whole-country-equivalent OECD regions are excluded.

## Input and attribution

OECD (2026), _Safety – Regions_, OECD Regions, Cities and Local Areas Database, 2022 observations, accessed 7 December 2026. Dataset version 2.4. OECD's database terms govern the rates. [Dataset](https://data-explorer.oecd.org/vis?df%5Bag%5D=OECD.CFE.EDS&df%5Bid%5D=DSD_REG_SOC%40DF_SAFETY&df%5Bvs%5D=2.4) · [OECD terms, section 3](https://www.oecd.org/en/about/terms-conditions.html) · [OECD territorial grid correspondence](https://webfs-cfe.oecd.org/files/.Stat/region/OECD%20Territorial%20correspondence%20-%20TL2024c.xlsx)

Each country pack carries its original boundary credit, publisher link and reuse terms. Source URLs and SHA-256 hashes are in `scripts/crime/oecd-boundaries.json`. The map dissolves, simplifies and reprojects boundaries as needed.

- Natural Earth 1:10m, v5.1.2, public domain. The Korean layer uses Natural Earth through geoBoundaries. [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/)
- The geoBoundaries gbOpen snapshot supplies boundaries from the Belgian open-data catalogue (CC0), ČÚZK (CC BY 4.0), Wikimedia/geoBoundaries (Denmark and Israel, public domain), Spain's INE (INE data reuse terms), ISTAT (CC BY 3.0), the Dutch National Georegister (CC0), Kartverket (CC BY 4.0) and the World Bank (Romania, CC BY 4.0). The Spanish island groups are built from identifiable parts of three province geometries. [Pinned geoBoundaries release and source metadata](https://github.com/wmgeolab/geoBoundaries/tree/8ce2700661a28ee944350e2b329bbabb58d2ff83/releaseData/gbOpen) · [Spain's INE terms](https://www.ine.es/ss/Satellite?L=0&c=Page&cid=1254735849170&p=1254735849170&pagename=Ayuda%2FINELayout)
- Germany uses © GeoBasis-DE / BKG (2021), via geoBoundaries, dl-de/by-2-0. Parts of the same district are dissolved, including detached islands and coastal areas. [BKG](https://www.bkg.bund.de/) · [BKG source documentation](https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf) · [Data licence Germany, attribution 2.0](https://www.govdata.de/dl-de/by-2-0)
- The UK uses Office for National Statistics, ITL3 (January 2025) BGC V2. Contains OS data © Crown copyright and database right 2025. Contains National Statistics data © Crown copyright and database right 2025. [ONS boundary dataset](https://geoportal.statistics.gov.uk/datasets/ons::international-territorial-level-3-january-2025-boundaries-uk-bgc-v2/about) · [Open Government Licence v3](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/)
- Poland's GUGiK National Register of Boundaries (PRG) permits reuse for any purpose. Piotr Patrzyk's MIT-licensed GeoJSON conversion supplies 380 powiat boundaries that are grouped into 73 reporting regions. [PRG](https://www.geoportal.gov.pl/en/data/national-register-of-boundaries/) · [Conversion and licence](https://github.com/ppatrzyk/polska-geojson/tree/74a22f97cf822aa1cb49802c1700ccb8b6340eca)
- Portugal's Direção-Geral do Território, Carta Administrativa Oficial de Portugal (CAOP), CC BY 4.0. The adapter dissolves all 308 municipalities into 26 reporting regions, including Madeira and the Azores. [DGT dataset and terms](https://dados.gov.pt/pt/datasets/unidades-administrativas/) · [GeoJSON conversion](https://github.com/nmota/caop_geojson/tree/a13791dd9639304a9f033789b391420ee6684afd/)
- Costa Rica uses the Observatorio del Desarrollo Nacional y Regional, MIDEPLAN, _Regiones de planificación_ (2024). The six planning regions share the OECD definitions. Their adapted boundary collection retains CC BY-SA 4.0. [MIDEPLAN maps](https://sites.google.com/expedientesmideplan.go.cr/odnr/mapas-y-recursos) · [MIDEPLAN licence](https://sites.google.com/expedientesmideplan.go.cr/odnr/licencia-de-uso) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Rebuild

```sh
uv run scripts/crime/oecd.py --cache /tmp/mundus-crime-input/oecd --output /tmp/mundus-crime-layers/oecd
```

The source crosswalk in `scripts/crime/oecd-regions.tsv` lists the precise geometry IDs and constituent units for each published region. The adapter joins those identifiers, checks that no geometry is assigned twice and validates the SHA-256 hashes of the original boundaries. OECD SDMX does not promise row order, so its hash covers the sorted country, level, region code, label, rate and status tuples in the selected release. The build stops when those records change.

### Polish GeoJSON conversion licence

```text
MIT License

Copyright (c) 2019 Piotr Patrzyk

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
