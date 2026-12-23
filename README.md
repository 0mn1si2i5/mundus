# Mundus

[简体中文](README.zh-CN.md)

Mundus is a long-lived personal digital globe for looking at one planet through
different scientific lenses. It is designed as a small digital museum exhibit:
direct enough to explore, explicit about its methods, and careful about the
limits of its data.

The current implementation includes ten observation modes. Other Side, Surname
Atlas, Urban Proximity and Reshaped Earth are the primary observations; Sunline,
True Size, Border Hop, People in a Circle, Literal Names and Climate Twins sit
under More observations:

- **Other Side** calculates exact antipodal endpoints and shows the nearest
  eligible major city to each endpoint in the bundled GeoNames snapshot. These
  are represented major-city results, not nearest settlements, boundaries, or
  built areas.
- **Surname Atlas** places one surname wordmark on every country that has a
  country-specific source record: the rank-one surname where a numeric rank
  exists, otherwise a source-listed or manually compiled common surname, each
  labelled as such. Wordmarks can be shown in the local script, a Latin
  transliteration, or Chinese (forms reviewed by Mundus). Wordmarks
  stay inside their own country and rotate along narrow countries. It uses
  community snapshots, not a unified official global ranking; missing fields
  remain explicit; each country links its source, and dataset licenses are in
  the About dialog.
- **Urban Proximity** has two views. The city view shows the distance to the
  nearest GHSL urban centre that meets a visible population threshold α, with
  a ranked list and step chart; distances are great-circle distances between
  urban-centre points. The global field view assigns each reachable,
  undisputed land cell between 60°S and 85°N to the city with the best size
  advantage minus estimated travel time (MAP 2019 motorised friction surface),
  at seven reach levels k; disputed areas and land that no city reaches have no
  owner. It is a thought experiment, not commuting, healthcare or
  administrative reach: borders are closed outside a reviewed open-border table
  and ferries are not modelled.
- **Sunline** visualizes the day-night boundary and estimates solar position,
  sunrise, and sunset in UTC for educational use.
- **Border Hop** counts the fewest border crossings between two countries or
  territories without boats or planes, and colours the globe by crossings from
  the selected place. Exclaves do not join landmasses, ferries are excluded and
  seven reviewed bridges and tunnels count; see the
  [method notes](docs/data/land-borders.md).
- **Climate Twins** shows the Köppen-Geiger climate class of the selected
  point (Beck et al. 2023, 1991–2020 average), lights up land with the same
  class, and lists large cities on the same latitude with a different climate
  and distant cities with the same climate. See the
  [method notes](docs/data/koppen-geiger.md).
- **Reshaped Earth** changes country areas to compare 2020 population, PPP GDP,
  fossil CO₂ and night lights. Hatched padding marks excess area that continuous
  reshaping could not remove; the solid core represents the target area. Shared
  points retain their real coordinates. The [method notes](docs/data/reshaped-earth.md)
  explain the sources, missing values and numerical precision.

The public site is <https://0mn1si2i5.github.io/mundus/>. Deployment evidence
and known verification limits are recorded in [Implementation status](docs/IMPLEMENTATION.md).
The site follows `main`; formal versioned snapshots are listed in
[GitHub Releases](https://github.com/0mn1si2i5/mundus/releases).

## Run locally

Mundus uses Node.js 22.23.1 and pnpm 11.7.0 for the reproducible data and
release gates.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Before submitting a change, run the complete local gate:

```bash
pnpm check
pnpm test:e2e
```

`pnpm check` verifies formatting, lint, types, generated-data integrity, unit
tests, and the production build. Production source maps are deliberately
disabled for the V1 public artifact.

The product uses reproducibly generated Natural Earth vector spheres: low
quality loads 110m, while medium/high quality loads 50m. Country colors are
supplied by a small palette texture, and the existing raster globe remains the
loading and failure fallback.

## Measure cold startup

After building, measure the neutral lobby and a direct Other Side link in
separate browser contexts. Each run collects at least three desktop and
three Pixel 7 samples from a local gzip server. Run the browser suites
separately so they do not compete for WebGL contexts.

```bash
reports=$(mktemp -d)
pnpm measure:publication-candidate > "$reports/first.json"
pnpm measure:publication-candidate > "$reports/second.json"
pnpm measure:publication-candidate:compare "$reports/first.json" "$reports/second.json"
```

The lobby report separates scripts referenced by the original HTML, first
contentful paint and vector readiness. The Other Side report measures the
cold GeoNames load, the time from focus to visible results and the lookup
itself. The comparison checks build identity, environment and resource
selection across runs. Timing differences are expected. Version 4 reports
can still be compared with each other. Version 5 adds the lobby and requires
both entry points.

The [December 2026 performance baseline](docs/performance/2026-12-23-globe-and-lobby.md)
also covers throttled startup, wordmark draw calls and software-rendered
frame times.

## Data and licensing

The repository's MIT License covers Mundus source code only. Bundled datasets
and third-party packages retain their own terms. See [Data sources](DATA_SOURCES.md)
for provenance, transformations, attribution, and caveats, and
[Third-party licenses](THIRD_PARTY_LICENSES.md) for the dependency and data
license inventory.

Natural Earth boundaries are a cartographic representation, not a legal
authority on territorial status. Solar results are educational
interpretations and must not be used as legal, navigational, or engineering
advice.

## Repository layout

```text
src/
  app/           Application shell and responsive layout
  data/          Data manifests, generated snapshots, and registry
  features/      Globe kernel and domain-oriented modes
  i18n/          Chinese and English interface copy
  state/         Small cross-feature application state
  styles/        Global tokens and base styles
  test/          Unit-test setup
tests/e2e/       Real-browser release checks
tests/release/   Live deployment smoke tests
scripts/         Offline data builds and release verification
docs/            Product decisions and implementation evidence
.github/         CI and GitHub Pages workflows
```

Mundus is a static browser application with one shared 3D globe and no backend
or database. Its architecture and mode contracts are in
[Project plan](docs/PROJECT_PLAN.md). Generated data under `src/data/generated/`
includes both runtime assets and immutable inputs for offline rebuilding;
these are tracked release inputs. Raw downloads, research images, and local
test evidence belong outside the checkout. Dependencies and regenerable
build/test outputs are ignored by Git.

Security issues should be reported privately according to
[SECURITY.md](SECURITY.md).
