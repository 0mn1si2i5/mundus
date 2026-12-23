# Lobby and globe performance · 2026-12-23

Local production builds of [42ca82a](https://github.com/0mn1si2i5/mundus/commit/42ca82ad7d4dbce7d099f97eca4cc38bd244434f)
and [1e11809](https://github.com/0mn1si2i5/mundus/commit/1e11809e050b5542f8607b231bd3e8f1fb1e9852)
ran on a Mac15,6 with Node v22.23.1, pnpm 11.7.0 and headless
Playwright Chromium 149.0.7827.55. The desktop viewport was
1280 × 720 at DPR 1. The emulated Pixel 7 used 412 × 839 at DPR 2.625.
Both used Chinese. These measurements describe this setup. Physical devices,
browser caches and GPU drivers can change the timings.

## Cold lobby

The module script and preload links in the original HTML identified
1,720,357 bytes of JavaScript before and 278,030 after. Gzip sizes fell
from 526,313 to 92,994 bytes. The globe still loads asynchronously.

For each viewport the two builds alternated order across five fresh
contexts per build. Chromium used 10 Mbit/s down, 4 Mbit/s up, 40 ms
latency, disabled cache and reduced motion against a local gzip server.
The table gives medians. Vector readiness requires four reported vector
draws. Asset bytes sum encoded responses under the build's assets directory
450 ms after readiness, including deferred code and geographic data.

| Profile | Build  | First contentful paint (ms) | Vector ready (ms) | Renderer calls | Asset bytes |
| ------- | ------ | --------------------------: | ----------------: | -------------: | ----------: |
| Desktop | Before |                         628 |              2692 |             22 |   1,840,394 |
| Desktop | After  |                         244 |              1841 |              6 |   1,766,987 |
| Pixel 7 | Before |                         620 |              1738 |             22 |     919,151 |
| Pixel 7 | After  |                         240 |              1351 |              6 |     845,744 |

## Wordmarks

Both observations opened at `point=31.2304,121.4737`. The draw counts
come from WebGL calls in a settled frame after SVG decoding. Each tested
atlas fits on one page. Other scripts and smaller texture limits can require
more pages. A single-channel mipmapped desktop atlas uses about 4.9 MB
for surnames or 5.4 MB for literal names. This excludes the inactive-script
cache, decoded source images and driver overhead.

Desktop frame measurements used SwiftShader software rendering with
`benchmark=1&benchmarkWarmup=4000&benchmarkDuration=4000`. Three runs
per build alternated order. SVG decoding finished during warm-up. FPS
and 95th percentile frame times below are the medians of the three runs.
These sample continuous drawing. Normal idle operation renders on demand.

| Observation   | Build  | Desktop SVG decodes | Desktop draws | Pixel 7 draws | Desktop FPS | Desktop p95 (ms) |
| ------------- | ------ | ------------------: | ------------: | ------------: | ----------: | ---------------: |
| Surname Atlas | Before |                 197 |           416 |           294 |        8.01 |            128.2 |
| Surname Atlas | After  |                   1 |             7 |             7 |        9.57 |            105.9 |
| Literal Names | Before |                 222 |           466 |           292 |        7.77 |            131.1 |
| Literal Names | After  |                   1 |             7 |             7 |        9.36 |            109.0 |

## Repeatable cold-entry checks

Follow [Measure cold startup](../../README.md#measure-cold-startup)
on the candidate build. The two schema 5 reports agreed on all
96 asset identities and selected the 50m and 110m vector
meshes on desktop and mobile respectively. This separate test uses
the local gzip server without throttling. Each row is a median of three
samples. The lobby and direct Other Side link use separate browser contexts.

| Profile | Run | Lobby paint (ms) | Lobby vector (ms) | Other Side city index (ms) | Lookup (ms) | Focus to results (ms) |
| ------- | --- | ---------------: | ----------------: | -------------------------: | ----------: | --------------------: |
| Desktop | 1   |               64 |              1028 |                        390 |         2.9 |                  1129 |
| Desktop | 2   |               68 |              1022 |                        390 |         2.8 |                  1130 |
| Pixel 7 | 1   |               56 |               876 |                        394 |         2.6 |                   371 |
| Pixel 7 | 2   |               56 |               880 |                        389 |         2.6 |                   373 |

The index time measures navigation to bilateral city readiness. The lookup
measures the query for Tokyo after focus. Focus to results also includes
preparing the search fields, Playwright interactions and waiting for the
option to become visible while the software renderer draws the globe.
