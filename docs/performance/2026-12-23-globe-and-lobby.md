# Lobby and globe performance · 2026-12-23

Local production builds of [42ca82a](https://github.com/0mn1si2i5/mundus/commit/42ca82ad7d4dbce7d099f97eca4cc38bd244434f)
and [519bfbc](https://github.com/0mn1si2i5/mundus/commit/519bfbcb1358e37aae636a4ede601c8785010038)
ran on a Mac15,6 with Node v22.23.1, pnpm 11.7.0 and headless
Playwright Chromium 149.0.7827.55. The desktop viewport was
1280 × 720 at DPR 1. The emulated Pixel 7 used 412 × 839 at DPR 2.625.
Both used Chinese. These measurements describe this setup. Physical devices,
browser caches and GPU drivers can change the timings.

## Cold lobby

The module script and preload links in the original HTML identified
1,720,357 bytes of JavaScript before and 278,289 after. Gzip sizes fell
from 526,313 to 93,154 bytes, summing the default Node gzip output for
each file. The globe still loads asynchronously.

For each viewport the two builds alternated order across five fresh
contexts per build. Chromium used 10 Mbit/s down, 4 Mbit/s up, 40 ms
latency, disabled cache and reduced motion against a local gzip server.
The table gives medians. Vector readiness requires four reported vector
draws. Asset bytes sum encoded responses under the build's assets directory
450 ms after readiness, including deferred code and geographic data.

| Profile | Build  | First contentful paint (ms) | Vector ready (ms) | Renderer calls | Asset bytes |
| ------- | ------ | --------------------------: | ----------------: | -------------: | ----------: |
| Desktop | Before |                         632 |              2693 |             22 |   1,840,394 |
| Desktop | After  |                         244 |              1852 |              6 |   1,767,479 |
| Pixel 7 | Before |                         628 |              1736 |             22 |     919,151 |
| Pixel 7 | After  |                         240 |              1189 |              6 |     846,236 |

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
| Surname Atlas | Before |                 197 |           416 |           294 |        8.00 |            127.7 |
| Surname Atlas | After  |                   1 |             7 |             7 |        9.59 |            105.7 |
| Literal Names | Before |                 222 |           466 |           292 |        7.79 |            130.3 |
| Literal Names | After  |                   1 |             7 |             7 |        9.32 |            114.2 |

## Direct cartogram entry

The desktop link `?v=2&mode=reshaped` uses its own surface. The
intermediate build [9cf85f9](https://github.com/0mn1si2i5/mundus/commit/9cf85f91b51d26fdda3262fa520ebc1998cee12b)
helps isolate the cost of building and discarding the ordinary globe.
Each row is the median of three fresh contexts on the local gzip server
with animation enabled and no CPU throttling. The limited profile used
the same network settings as the cold lobby. Run order reversed on the second round.
Vector bytes count only the encoded `.mvg` response.

Times start at navigation. The viewport's active flag reports the surface
selection, which can precede a lazy renderer import. The texture column
measures the first WebGL allocation of the 4096 × 2048 country raster via
`texStorage2D`. The last column records the end of the morph.

| Network   | Build     | Vector requests | Vector bytes | Active flag (ms) | Country texture (ms) | Morph settled (ms) |
| --------- | --------- | --------------: | -----------: | ---------------: | -------------------: | -----------------: |
| Local     | Before    |               0 |            0 |              317 |                  615 |               2227 |
| Local     | After #64 |               1 |    1,262,743 |              959 |                 1273 |               2985 |
| Local     | After #65 |               0 |            0 |              423 |                  428 |               2125 |
| 10 Mbit/s | Before    |               1 |    1,262,743 |             3699 |                 4013 |               5613 |
| 10 Mbit/s | After #65 |               0 |            0 |             2153 |                 2156 |               4472 |

The original build sometimes finished its cartogram before requesting
a vector mesh locally. With throttling it fetched both. The final build
waits for code and data before setting the active flag, so the flag appears
later on an unthrottled connection even though the texture allocation and
animation finish earlier.

A slow direct load can show a temporary raster. Switching from an existing
globe keeps that surface while waiting. A failed cartogram or a browser
without PNG decoding can still use ordinary geography.

## Sunline playback

One desktop playback sample per build at 920 × 640 began from noon UTC
on 2024-03-20 at 0°, 0°. The browser recorded animation callbacks, distinct
shader vectors written to `uSunDirection` and calls to `history.replaceState`.
The sample window began after the pause control appeared. The URL, vector
count and history count stayed constant for 650 ms after pausing.

| Build  | Window (ms) | Frame callbacks | Sun vectors | URL replacements |
| ------ | ----------: | --------------: | ----------: | ---------------: |
| Before |       3,343 |              33 |          27 |               27 |
| After  |       3,377 |              34 |          34 |                6 |

## Interaction during loading

On Pixel 7, holding the Sunline controls request open exposed a change in
globe height from 610 to 526 CSS pixels when the collapsed controls arrived.
Reserving the row removes that extra resize. The [Sunline test](../../tests/e2e/sunline.spec.ts)
checks that both the dimensions and projected point stay fixed until the
user opens the controls.

The [keyboard test](../../tests/e2e/globe.spec.ts) sends a right arrow and
zoom key as soon as the globe region enters the document. It checks the
resulting camera distance and centre longitude after the camera attaches.
This also verifies that a shared point cannot take focus back after input.

The [drag test](../../tests/e2e/globe.spec.ts) holds the Other Side module
while the viewport loads. Starting a drag during this interval used to
lose the cross-section as soon as the module arrived. The test keeps the
pointer down through that handoff, checks that the globe becomes transparent
and the centre glows without flickering under reduced motion, then checks
that releasing the pointer restores the opaque globe.

## Published data and texture storage

The table compares the unbundled JSON inputs using Node gzip at level 9.
It isolates the data format from module wrapping and server compression.
The full placement search output remains available to the offline verifier.
The client uses the compact slots for all 1,131 precomputed layouts.

| Input                                                                    | Before (bytes) | After (bytes) | Before gzip (bytes) | After gzip (bytes) |
| ------------------------------------------------------------------------ | -------------: | ------------: | ------------------: | -----------------: |
| [5,944 city records](../data/city-reach.md#encoding-and-frontend-budget) |      2,285,107 |       852,502 |             440,441 |            305,516 |
| [1,183 wordmark slots](../NAMING_OBSERVATION_RESEARCH.md)                |        741,826 |        48,181 |              81,002 |             16,937 |

At 4096 × 2048 pixels the cartogram's country ID, padding, distance and
upload arrays previously needed eight bytes per pixel in total. Sharing
the two-channel ID and padding buffer with the picker and retaining a
single distance byte reduces these CPU arrays from 64 to 24 MiB.

The 2700 × 1088 urban field keeps two owner textures and one shared
density texture during a level transition. Storing the owners in RG8 and
density in R8 takes 14,688,000 bytes, down from 35,251,200 with RGBA8.
These counts cover the specified buffers only. They exclude temporary
decode storage, driver allocations and other layers.

## Repeatable cold-entry checks

Follow [Measure cold startup](../../README.md#measure-cold-startup)
on the candidate build. The two schema 5 reports agreed on all
94 asset identities and selected the 50m and 110m vector
meshes on desktop and mobile respectively. This separate test uses
the local gzip server without throttling. Each row is a median of three
samples. The lobby and direct Other Side link use separate browser contexts.

| Profile | Run | Lobby paint (ms) | Lobby vector (ms) | Other Side city index (ms) | Lookup (ms) | Focus to results (ms) |
| ------- | --- | ---------------: | ----------------: | -------------------------: | ----------: | --------------------: |
| Desktop | 1   |               64 |               745 |                        140 |         2.8 |                  1129 |
| Desktop | 2   |               64 |               745 |                        139 |         2.9 |                  1132 |
| Pixel 7 | 1   |               56 |               596 |                         92 |         2.6 |                   372 |
| Pixel 7 | 2   |               56 |               594 |                         92 |         2.6 |                   372 |

The index time measures navigation to bilateral city readiness. The lookup
measures the query for Tokyo after focus. Focus to results also includes
preparing the search fields, Playwright interactions and waiting for the
option to become visible while the software renderer draws the globe.
