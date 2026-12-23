# Reshaped Earth cold loads · 2026-12-23

## Where the time went

On the [previous build](https://github.com/0mn1si2i5/mundus/commit/84277b735b06ba7bee9e9e3ead7f10f6baa97c17),
a new visitor waited for the panel module and geography imports before
the cartogram loader started. Both tested profiles fetched the same
1,182,541-byte country PNG. On a cold direct night-lights link to Pages,
the desktop browser started its map downloads at 8.70 s and received the
last one at 20.31 s. The cartogram issued its first draw at 20.465 s.
The emulated phone started at 6.23 s, received the last map at 18.16 s and
drew at 18.245 s. Those individual network observations motivated the work.
The controlled comparisons below isolate the effect of the code change.

The active mode now starts its data loader alongside the renderer and
panels. The [delivery contract](../data/reshaped-earth.md#browser-delivery)
describes how the build packs the existing display buffers and verifies
their exact reconstruction. The lobby has no cartogram requests. One
visit shares in-flight metadata and the base map across metric changes.

## Transfer size

These totals sum the encoded response bodies of the units, values, country
map, one field and both deferred atlas files. They exclude application code,
response headers and the ordinary globe.

| Measure      | Previous, both profiles |     Desktop |   Pixel 7 |
| ------------ | ----------------------: | ----------: | --------: |
| Population   |             1,885,181 B | 1,044,258 B | 559,855 B |
| Night lights |             1,817,461 B | 1,024,923 B | 540,520 B |

## Cold timings

For direct links, elapsed time starts at navigation. For entry from the
lobby it starts at the click after the ordinary globe is ready. Each cell
reports **first cartogram draw / first draw with the detail atlas**, in
milliseconds. Both require a WebGL draw using the cartogram program.
A loading indicator, an ordinary globe and the result card do not count.

| Network             | Entry              |  Desktop before |   Desktop after |  Pixel 7 before | Pixel 7 after |
| ------------------- | ------------------ | --------------: | --------------: | --------------: | ------------: |
| 5 Mbit/s, 90 ms     | Population         |   4,268 / 5,470 |   3,152 / 4,247 |   4,231 / 5,352 | 2,035 / 2,905 |
| 5 Mbit/s, 90 ms     | Night lights       |   4,166 / 5,394 |   2,813 / 3,885 |   4,127 / 5,155 | 2,075 / 2,954 |
| 5 Mbit/s, 90 ms     | Lobby → Population |   3,315 / 4,167 |   1,865 / 2,522 |   3,226 / 4,071 | 1,054 / 1,794 |
| 1.28 Mbit/s, 180 ms | Population         | 15,242 / 16,527 | 10,226 / 11,228 | 15,204 / 16,411 | 7,175 / 8,070 |
| 1.28 Mbit/s, 180 ms | Night lights       | 14,815 / 15,943 | 10,116 / 11,165 | 14,795 / 16,006 | 7,046 / 7,866 |
| 1.28 Mbit/s, 180 ms | Lobby → Population | 11,792 / 13,051 |   6,693 / 7,488 | 11,750 / 12,946 | 3,623 / 4,350 |

The earlier map transfers compete with renderer code on constrained direct
links. At 1.28 Mbit/s on the night-lights route, the first indexed WebGL
draw of the temporary scene moved from about 4.5 s to 6.3 s on both
profiles. The requested map still drew 4.7 s earlier on desktop and 7.7 s
earlier on the emulated phone. Entry from the lobby keeps its existing
globe visible while the map loads.

## Method

Production builds ran from a local, relative `/mundus/` mount with gzip
level 6 for compressible responses. Playwright Chromium used a new context
for each case, Chinese locale and reduced motion to isolate loading from the
1.6 s morph. Chromium's Network domain applied each bandwidth and latency
profile. Each number is the median of three observations from the same
harness, profile and local server settings. Desktop used 1280 × 720 at DPR 1. The
emulated Pixel 7 used 412 × 839 at DPR 2.625. Hardware was a Mac15,6 with
Node v22.23.1, pnpm 11.7.0 and Playwright 1.61.1.

Direct links selected 50.8503° N, 4.3517° E. A test-side probe identified
the shader by `inverseMapping` and `uIds`, tracked the linked program and
recorded `drawElements` after that program became current. The second
milestone additionally required the RGB8 atlas upload. These are draw
submission times. GPU completion, physical phones and public network
conditions can give different results.

The delivery tests compare both ID/padding and distance buffers, the full
RGB8 atlas and all four Float32 node arrays with the source decoders. An
independent check used the previous commit's decoder. Settled canvas
screenshots and result text matched byte for byte on both profiles for
population (Hong Kong), GDP (Bahrain), CO₂ (Belgium) and night lights
(Tokyo).
