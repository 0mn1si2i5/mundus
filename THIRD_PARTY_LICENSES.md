# Third-party licenses

Mundus source code is licensed under the repository's [MIT License](LICENSE).
That license applies to Mundus code only. Third-party software and data retain
their own copyright and license terms.

## Runtime software inventory

This is the complete production dependency graph resolved by `pnpm-lock.yaml`
on 2026-10-20. It is intentionally conservative: optional dependencies in the
installed production graph are listed even when a particular build may remove
them. Regenerate the inventory with `pnpm licenses list --prod --json` and
review any diff whenever the lockfile changes.

The applicable standard texts are [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0),
[BSD 3-Clause](https://opensource.org/license/bsd-3-clause),
[ISC](https://opensource.org/license/isc-license-txt), and
[MIT](https://opensource.org/license/mit). Package-specific copyright notices
and source links are available from `pnpm licenses list --prod`. Vite generates
`THIRD_PARTY_NOTICES.md` from the exact packages included in each production
bundle. Three packages that declare MIT but omit a license file from their npm
archive have explicit, reviewed notice overrides under `scripts/`. The build
fails if any bundled entry still lacks license text, then publishes the
complete notices together with this conservative inventory and the Mundus MIT
license.

### Apache-2.0 (5 resolved package versions)

- `@dimforge/rapier3d-compat@0.12.0`
- `@mediapipe/tasks-vision@0.10.17`
- `draco3d@1.5.7`
- `hls.js@1.6.16`
- `promise-worker-transferable@1.0.4`

### BSD-3-Clause (1 resolved package version)

- `ieee754@1.2.1`

### ISC (7 resolved package versions)

- `d3-array@3.2.4`
- `d3-geo@3.1.1`
- `internmap@2.0.3`
- `isexe@2.0.0`
- `potpack@1.0.2`
- `topojson-client@3.1.0`
- `which@2.0.2`

### MIT (59 resolved package versions)

- `@babel/runtime@7.29.7`
- `@monogrid/gainmap-js@3.4.0`
- `@react-three/drei@10.7.7`
- `@react-three/fiber@9.8.1`
- `@tweenjs/tween.js@23.1.3`
- `@types/draco3d@1.4.10`
- `@types/offscreencanvas@2019.7.3`
- `@types/react-reconciler@0.28.9`
- `@types/react@19.2.17`
- `@types/stats.js@0.17.4`
- `@types/three@0.185.1`
- `@types/webxr@0.5.24`
- `@use-gesture/core@10.3.1`
- `@use-gesture/react@10.3.1`
- `base64-js@1.5.1`
- `bidi-js@1.0.3`
- `buffer@6.0.3`
- `camera-controls@3.1.2`
- `commander@2.20.3`
- `cross-env@7.0.3`
- `cross-spawn@7.0.6`
- `csstype@3.2.3`
- `detect-gpu@5.0.70`
- `fflate@0.6.10`
- `fflate@0.8.3`
- `glsl-noise@0.0.0`
- `immediate@3.0.6`
- `is-promise@2.2.2`
- `its-fine@2.1.1`
- `lie@3.3.0`
- `maath@0.10.8`
- `meshline@3.3.1`
- `meshoptimizer@1.1.1`
- `path-key@3.1.1`
- `react-dom@19.2.7`
- `react-use-measure@2.1.7`
- `react@19.2.7`
- `require-from-string@2.0.2`
- `scheduler@0.27.0`
- `scheduler@0.28.0`
- `shebang-command@2.0.0`
- `shebang-regex@3.0.0`
- `stats-gl@2.4.2`
- `stats.js@0.17.0`
- `suspend-react@0.1.3`
- `three-mesh-bvh@0.8.3`
- `three-stdlib@2.36.1`
- `three@0.185.1`
- `troika-three-text@0.52.4`
- `troika-three-utils@0.52.4`
- `troika-worker-utils@0.52.0`
- `tunnel-rat@0.1.2`
- `use-sync-external-store@1.6.0`
- `utility-types@3.11.0`
- `webgl-constants@1.1.1`
- `webgl-sdf-generator@1.1.1`
- `zod@4.4.3`
- `zustand@4.5.7`
- `zustand@5.0.14`

## Data

The owner-approved city-reach pipeline additionally uses MAP's 2019 motorized
friction surface (CC BY 4.0; Weiss et al. 2020,
<https://doi.org/10.1038/s41591-020-1059-1>) and GHS-POP R2023A V1.0, 2020
population (CC BY 4.0). MAP's road inputs include OpenStreetMap (ODbL).
Only calculated ownership outputs are distributed, with **Malaria Atlas
Project** and **© OpenStreetMap contributors** attribution. The owner accepted
the residual derivative-licence interpretation risk on 2026-10-11; this does not
relicense the underlying OSM database. See
<https://www.openstreetmap.org/copyright> and
[docs/data/city-reach.md](docs/data/city-reach.md).

| Material                           | Version                                                  | Terms                                                                                                                                              | Attribution                                                                                             |
| ---------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Natural Earth Admin 0 countries    | 5.1.2, 1:10m China view with Taiwan from default view    | Public domain                                                                                                                                      | Made with Natural Earth                                                                                 |
| GeoNames major-city snapshot       | Captured 2026-08-01T09:39:05.688Z                        | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                                          | Contains GeoNames data, licensed under CC BY 4.0                                                        |
| Community surname observation      | Popular Names by Country v1.2                            | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) plus upstream [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) provenance | Community-compiled source-listed surname records; see `DATA_SOURCES.md`                                 |
| Iranian surname supplement         | `farbodbj/iranian-surname-frequencies` commit `9fb2fdcc` | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)                                                                                          | Iran rank-one record from a community frequency sample; see `DATA_SOURCES.md`                           |
| African surname observations       | Pulse Nigeria article, retrieved 2026-09-23              | Factual country/surname pairs only; article text is not redistributed                                                                              | One source-listed surname per listed African country; see `DATA_SOURCES.md`                             |
| GHSL Urban Centre Database         | GHS-UCDB R2024A V1.1                                     | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                                          | Urban Proximity city centres and 2025 populations; see `DATA_SOURCES.md`                                |
| GHS-POP population grid            | R2023A V1-0, epoch 2020                                  | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                                          | European Commission, Joint Research Centre (JRC); Reshaped Earth population and People in a Circle grid |
| Global downscaled GDP grid         | Kummu et al. v4, 2020 band                               | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                                          | Kummu et al.; Reshaped Earth PPP GDP in 2021 international dollars                                      |
| Fossil and cement CO₂ grid         | GCP-GridFED v2025.1, 2020                                | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                                          | Jones et al.; Reshaped Earth emissions, excluding bunkers and carbonation                               |
| Harmonized DMSP–VIIRS night lights | Li, Zhou, Zhao & Zhao v10, 2020                          | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                                          | Li, Zhou, Zhao & Zhao; Reshaped Earth relative DN index                                                 |
| Köppen-Geiger climate classes      | Beck et al. (2023) V2, 1991–2020, 0.1°                   | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                                          | Beck et al. (2023), Scientific Data 10, 724; Climate Twins class raster                                 |
| Natural Earth admin-1 geometry     | 5.1.2, 1:10m                                             | Public domain                                                                                                                                      | Made with Natural Earth; build-only classification for country totals                                   |
| CIA World Factbook etymologies     | Final edition via factbook.json commit `144d6977`        | Public domain; mirror [CC0](https://creativecommons.org/publicdomain/zero/1.0/)                                                                    | Literal Names backbone, rewritten by Mundus; see `DATA_SOURCES.md`                                      |

Natural Earth source and terms are documented at
<https://www.naturalearthdata.com/about/terms-of-use/>. Exact source URLs,
hashes, transformations, and caveats are in [DATA_SOURCES.md](DATA_SOURCES.md)
and `src/data/manifests/`.

The redistributed GeoNames material includes both the normalized immutable
build input and its compact runtime index. Both remain under CC BY 4.0 with the
attribution above; the large raw rolling downloads are not redistributed.

## Build-only software

- `geotiff@3.0.5`, pinned in `pnpm-lock.yaml`, decodes the offline city-reach
  friction and density GeoTIFFs. It is MIT licensed and is not imported by the
  application runtime; source and notices are at
  <https://github.com/geotiffjs/geotiff.js>. Its resolved build-only graph is
  reviewed with `pnpm licenses list --json` after lockfile changes: float16,
  parse-headers and quick-lru use MIT; lerc and web-worker use Apache-2.0;
  xml-utils uses CC0-1.0; pako uses MIT AND Zlib; zstddec uses MIT AND
  BSD-3-Clause. These decoder dependencies remain build-only.

- `opencc-js@1.4.1`, pinned in `pnpm-lock.yaml`, is used only by the GeoNames
  generator with the OpenCC `t` to `cn` dictionaries. It is not imported by the
  application runtime or production bundle. npm declares `MIT AND Apache-2.0`;
  source and notices are at <https://github.com/nk2028/opencc-js>.
- `topojson-server@3.0.1` and `topojson-simplify@3.0.3`, pinned in
  `pnpm-lock.yaml`, are used only by `scripts/build-mundus-countries.mjs` to
  build and simplify the country topologies. They are ISC licensed and are not
  imported by the application runtime; source and notices are at
  <https://github.com/topojson/topojson-server> and
  <https://github.com/topojson/topojson-simplify>.
- `geotiff@3.0.5`, pinned in `pnpm-lock.yaml`, reads GeoTIFF source windows
  only during Reshaped Earth builds. It is MIT licensed, copyright EOX IT
  Services GmbH; source and notices are at
  <https://github.com/geotiffjs/geotiff.js>. It is not imported by the
  application runtime.
- `h5wasm@0.10.3`, pinned in `pnpm-lock.yaml`, reads the GridFED netCDF4/HDF5
  source only during Reshaped Earth builds. Its package declares
  `SEE LICENSE IN LICENSE.txt`: the actual file contains the **NIST software
  notice and HDF5 permissive licence**, including HDF Group, University of
  Illinois, LBNL and UC LLNL notices. It is not MIT licensed. NIST is
  acknowledged as the source of the h5wasm software; full notices remain in the
  installed package and at
  <https://github.com/usnistgov/h5wasm/blob/v0.10.3/LICENSE.txt>. Neither its
  JavaScript nor its HDF5 WebAssembly binary enters the application runtime.

Reshaped Earth's FFT/DCT and restricted PNG reader/writer are implemented in
this repository. No third-party FFT or PNG runtime package was added.

`meshoptimizer@1.1.1` is also used at runtime to decode the lazy Natural Earth
vector globe buffers and Reshaped Earth inverse fields. It is MIT licensed; its exact bundled notice is emitted
to `THIRD_PARTY_NOTICES.md` by the production build.

## Solar method

Sunline implements mathematical approximations described by NOAA; it does not
redistribute a NOAA dataset. The method reference and limitations are recorded
in [DATA_SOURCES.md](DATA_SOURCES.md).

## Violent Crime Atlas

The combined world vector surfaces incorporate share-alike materials and are distributed under CC BY-SA 4.0. Individual source statistics and boundaries retain the terms named for each country. U.S. county geography comes from the U.S. Census Bureau. County homicide mortality comes from CDC / NCHS. The state and federal police sources are identified for each rate. County search uses GeoNames city names, licensed under CC BY 4.0. The offline adapters match geographic codes, combine reporting areas and simplify boundaries. The application distributes the complete source credits alongside the map. [Attributions and licence notices](public/data/crime/SOURCES.txt) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
