# Crime atlas · Americas · 2022

The atlas uses annual victim rates per 100,000 people. The U.S. domestic violent crime option uses offenses per 100,000. Each map feature retains its source and level. Counts and populations remain available where the upstream table provides them.

## United States

The U.S. state references use the FBI’s September 2024 _Crime in the United States, 2023_, Table 4. The atlas extracts its revised 2022 rows for the 50 states and the District of Columbia. The homicide layer uses murder and nonnegligent manslaughter. The domestic layer uses the published four-offense total of murder and nonnegligent manslaughter, rape, robbery and aggravated assault. The state figures include FBI estimates for incomplete agency returns. Each count divided by the source population reproduces the published rate to its displayed precision. Geometry comes from the Census Bureau’s 2022 state cartographic boundary file at 1:20 million. [FBI annual tables](https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/downloads) · [FBI methodology](https://cde.ucr.cjis.gov/LATEST/resources/rcn/methodology/cius/CIUS_Methodology.pdf) · [Census cartographic files](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html)

## Colombia

The Ministerio de Defensa Nacional’s SIEDCO dataset records intentional homicide victims by date and municipality of the event. The 2022 register contains 13,536 victims in 820 distinct municipal codes. The denominator comes from DANE’s 2022 municipal population series distributed in OCHA’s humanitarian data archive. Its municipal code column is blank. The build joins department and municipality names together with five reviewed alternative spellings and the longer department name for the islands of San Andrés. It verifies all 1,122 population rows. [Police data and license](https://www.datos.gov.co/Seguridad-y-Defensa/HOMICIDIO/m8fd-ahd9/about_data) · [Official measure](https://www.minjusticia.gov.co/programas-co/politica-criminal/Paginas/SIPC-Tasa-de-Homicidios-Basada-en-reporte-de-homicidios-de-la-Policia-Nacional.aspx) · [DANE population via HDX](https://data.humdata.org/dataset/cod-ps-col)

DANE’s archived municipal boundaries retain the former Mapiripana unit. In 2019 its territory became part of Barrancominas. The build combines the two polygons and uses the 2022 population assigned to Barrancominas. It produces 1,121 municipal or equivalent areas. The 301 areas without a row in the event register have a missing rate. [Administrative divisions](https://data.humdata.org/dataset/cod-ab-col) · [Administrative change](https://www.registraduria.gov.co/IMG/pdf/20230920_resolucion-7730_guainia.pdf#page=2)

## Mexico

The state source is the SESNSP June 2026 edition of its 2022 victim report. The two mutually exclusive categories used here are `Homicidio doloso` and `Feminicidio`. Their totals across the 32 states are 30,986 and 985 victims. Each state uses the sum of its municipal midyear populations in the SGCONAPO projections. Ciudad de México is one unit. [SESNSP reports](https://www.gob.mx/sesnsp/documentos/historico-de-victimas-y-unidades-robadas) · [National open data catalogue](https://www.datos.gob.mx/dataset/groups/incidencia_delictiva) · [SGCONAPO population](https://www.gob.mx/conapo/documentos/reconstruccion-y-proyecciones-de-la-poblacion-de-los-municipios-de-mexico-1990-2040)

INEGI’s 2022 registered deaths release contains 33,287 deaths coded X85–Y09 (assault), including deaths from earlier years registered in 2022. `ent_ocules` and `mun_ocules` give the state and municipality of the injury. Only 20,212 victims (60.7%) have a municipality that matches the official codes. Filling a municipal map across the whole country would seriously undercount victims. The atlas therefore inspects completeness in each state using deaths occurring in the state with a known injury municipality. A municipal layer also has to reconcile with the independent state prosecutor count. Death location is used solely for this completeness check. The numerator on a municipal feature uses the stated place of injury. [INEGI Registered Deaths, 2022](https://www.inegi.org.mx/app/descarga/ficha.html?ag=0&f=csv&tit=1969350) · [INEGI Registered Deaths](https://www.inegi.org.mx/programas/edr/)

Querétaro is the only state passing the 95% completeness threshold and the independent count check. Of 192 people who died in the state, 188 had a known injury municipality. Looking across the country, 186 victims had their injury located in Querétaro, exactly matching the 174 intentional homicides and 12 femicides in the state prosecutor report. Of its 18 municipalities, 16 have at least one victim record and two display a missing rate. The other 31 states use the prosecutor counts. The municipal benchmark cannot identify the true origin of every victim who died elsewhere with a missing injury location.

All 2,475 SGCONAPO municipality codes match the INEGI municipal geometry distributed by webrek. The bound population extraction uses the 2022 column of InfoGobiernos’ 2,475-row reproduction of the SGCONAPO series. The build dissolves municipal geometry for the state-level results. [Municipal population extract](https://infogobiernos.com/datos/poblacion/) · [INEGI geometry processing and source](https://github.com/webrek/mx-geo/tree/02031ccebbf1f49fe7aa0b6ca70d5c4876f004b6)

## Argentina

The Sistema Nacional de Información Criminal publishes the annual number of victims of `Homicidios dolosos` and the victim rate for each department. The state summaries cover 24 jurisdictions and 1,957 victims in 2022. The build uses the official rate directly. SNIC’s provincial projections for the period ending in 2022 are based on INDEC’s 2010–2040 population series. The City of Buenos Aires uses its citywide count and rate. The 15 comuna boundaries are combined. [SNIC department data](https://www.datos.gob.ar/dataset/seguridad-snic---departamental-estadisticas-criminales-republica-argentina-por-departamentos) · [SNIC provincial data](https://www.datos.gob.ar/dataset/seguridad-snic---provincial-estadisticas-criminales-republica-argentina-por-provincias) · [Population methodology](https://snic.minseg.gob.ar/) · [Servicio Georef](https://www.argentina.gob.ar/georef/descarga-de-la-base-completa)

The 513 polygons cover 512 departments or partidos and the autonomous capital. SNIC supplies 512 usable rates. Chical Co in La Pampa has no rate. The 1,957 victims on the mapped features reconcile to the published national total. Four legacy department codes were aligned by province and exact name for Chascomús, Quilmes, Río Grande and Ushuaia.

## Peru

Annex 14 of INEI's _Muertes violentas asociadas a hechos delictivos dolosos, 2022–2024_ gives the number of intentional homicide victims by place of the event. CEIC cross-checks police and prosecutorial records, adjusts the national number for underreporting and allocates the adjusted total proportionally to departments, provinces and districts. Subnational counts are consequently official estimates. The annex reports 2,879 victims nationally in 2022. [INEI release and Excel annexes](https://www.gob.pe/institucion/inei/informes-publicaciones/8310167-peru-muertes-violentas-asociadas-a-hechos-delictivos-dolosos-2022-2024) · [Estimation method, p. 20](https://cdn.www.gob.pe/uploads/document/file/10223496/8310167-peru-muertes-violentas-asociadas-a-hechos-delictivos-dolosos-2022-2024%282%29.pdf?v=1785423055#page=20)

The atlas uses IGN’s 196 provinces and INEI’s 30 June 2022 province populations on identical UBIGEO codes. Eight provinces have no row in the homicide annex and retain a missing value. Explicit zeroes in the annex are preserved. Lima Metropolitana uses its whole province, including its 43 districts. Some other provincial capitals also extend across multiple districts. Rates calculated for provinces of at least 100,000 people reproduce INEI’s independently published Annex 15. [Midyear populations](https://www.gob.pe/institucion/inei/informes-publicaciones/6894980-peru-poblacion-total-proyectada-al-30-de-junio-de-cada-ano-segun-departamento-provincia-y-distrito-2018-2025) · [IGN boundaries via OCHA/HDX](https://data.humdata.org/dataset/cod-ab-per)

## Rebuild

`scripts/crime/americas-sources.json` pins the SHA-256 of every input. The FBI endpoint resolves a short-lived source URL. The build pins the exact annual workbook inside its ZIP. Mexico’s geometry is assembled deterministically from 32 JSON files pinned to one Git commit. Original downloads stay in the supplied cache directory. After fetching, the build runs offline.

```sh
python3 scripts/crime/americas-fetch.py --cache /tmp/mundus-crime-input/americas USA COL MEX ARG PER
uv run --script scripts/crime/americas.py --cache /tmp/mundus-crime-input/americas --layers /tmp/mundus-crime-layers USA COL MEX ARG PER
```

## Reuse and attribution

- U.S. FBI data are U.S. federal government work. U.S. Census Bureau cartographic data are in the public domain.
- Colombian homicide statistics and derivative rates are released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), attributed to Ministerio de Defensa Nacional. The Colombian statistical and geographical archive is attributed to Departamento Administrativo Nacional de Estadística and OCHA/HDX under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).
- Mexico’s SESNSP and SGCONAPO publish under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fuente: INEGI, Estadísticas de Defunciones Registradas 2022 and Marco Geoestadístico. Mundus selected cause and location fields, calculated rates and dissolved geometries under [INEGI’s Open Use Terms](https://www.inegi.org.mx/inegi/terminos.html). The webrek processing is distributed under the MIT License, copyright (c) 2026 webrek. [Original license](https://github.com/webrek/mx-geo/blob/02031ccebbf1f49fe7aa0b6ca70d5c4876f004b6/LICENSE)
- Argentina’s SNIC figures and IGN boundaries processed by Servicio Georef are attributed to their publishers under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Mundus joined the records and combined the capital’s geometries. [Georef terms](https://www.argentina.gob.ar/georef/condiciones-de-uso-y-licencia)

- For Peru, the extracted factual figures are attributed to INEI, Ministerio Público and Policía Nacional del Perú. Article 9(d) of Peru’s copyright statute covers simple facts and data. The geometry is attributed to Instituto Geográfico Nacional and OCHA/HDX under CC BY 3.0 IGO. Mundus joined the statistics, calculated provincial rates and simplified shared boundaries. [Decreto Legislativo 822, art. 9](https://www.bnp.gob.pe/documents/marcolegal/dec_leg822.pdf#page=6) · [HDX license](https://creativecommons.org/licenses/by/3.0/igo/)

## webrek license notice

```text
MIT License

Copyright (c) 2026 webrek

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

---

Este paquete incluye datos geográficos de Natural Earth
(https://www.naturalearthdata.com/), que son de dominio público.
Las claves (CVE_ENT) y la nomenclatura de estados provienen de INEGI.
```
