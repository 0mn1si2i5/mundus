import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { constants, deflateSync } from 'node:zlib';
import {
  decodeCountryPaddingRaster,
  decodePatchRaster,
} from '../../src/features/reshaped/pngCore.mjs';
import { decodeInverseNodes } from '../../src/features/reshaped/inverseFormat.mjs';
import {
  decodeDisplayRaster,
  decodeDisplayPatches,
  decodeDisplayInverse,
  visitInverseNodes,
  predictDistance,
} from '../../src/features/reshaped/delivery.mjs';
import { expandInverse } from '../../src/features/reshaped/inverseGrid.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function packRaster({ idPadding, distance, distanceCap }) {
  const lengths = [],
    labels = [],
    flags = [],
    residuals = [];
  for (let i = 0; i < distance.length;) {
    const start = i,
      id = idPadding[2 * i],
      padding = idPadding[2 * i + 1],
      saturated = distance[i] === distanceCap;
    while (
      i < distance.length &&
      i - start < 256 &&
      idPadding[2 * i] === id &&
      idPadding[2 * i + 1] === padding &&
      (distance[i] === distanceCap) === saturated
    ) {
      if (!saturated)
        residuals.push(
          (distance[i] -
            predictDistance(idPadding, distance, i, id, distanceCap)) &
            255,
        );
      i++;
    }
    lengths.push(i - start - 1);
    labels.push(id);
    flags.push(padding | (saturated ? 16 : 0));
  }
  const count = Buffer.alloc(4);
  count.writeUInt32LE(lengths.length);
  return Buffer.concat([
    count,
    ...[lengths, labels, flags, residuals].map((b) => Buffer.from(b)),
  ]);
}

function packInverse(values) {
  const codes = Buffer.alloc(Math.ceil(values.length / 4)),
    overflow = [];
  let node = 0;
  visitInverseNodes(values, (i, prediction) => {
    // Int16 wrap and ZigZag are reversible even for extreme displacements.
    const error = ((values[i] - prediction) << 16) >> 16;
    const delta = (error << 1) ^ (error >> 15);
    codes[node >> 2] |= Math.min(delta, 3) << ((node & 3) * 2);
    if (delta >= 3) {
      const rest = delta - 3;
      if (rest < 255) overflow.push(rest);
      else overflow.push(255, rest & 255, rest >> 8);
    }
    node++;
  });
  return Buffer.concat([codes, Buffer.from(overflow)]);
}

function assertSame(actual, expected, name) {
  if (Buffer.compare(actual, expected) !== 0)
    throw new Error('Cartogram round trip failed: ' + name);
}

// Keep the audited PNGs, MRE3 packets and their source manifest intact.
// Only the verified display buffers are compiled into the Pages build.
export async function buildDelivery(root) {
  const manifest = JSON.parse(
    await readFile(
      join(root, 'src/data/manifests/reshaped-earth.json'),
      'utf8',
    ),
  );
  if (manifest.formatVersion !== 5)
    throw new Error('Missing cartogram production assets');
  const assets = new Map();
  const source = async (name) => {
    const bytes = await readFile(
      join(root, 'src/data/generated/reshaped-earth', name),
    );
    const pin = manifest.derivedAssets[name];
    if (bytes.length !== pin.rawBytes || sha256(bytes) !== pin.sha256)
      throw new Error('Cartogram source mismatch: ' + name);
    return bytes;
  };
  function add(name, input, extra) {
    // Short image residuals and long runs of zero node corrections have
    // different distributions. Both use native, portable zlib streams.
    const bytes = extra
      ? deflateSync(input, {
          level: 9,
          strategy: extra.header ? constants.Z_RLE : constants.Z_FILTERED,
        })
      : input;
    const descriptor = {
      rawBytes: bytes.length,
      sha256: sha256(bytes),
      ...(extra ? { ...extra, unpackedBytes: input.length } : {}),
    };
    assets.set(name, { bytes, descriptor });
    return { bytes, descriptor };
  }
  for (const name of ['units.json', 'values.json', 'ids-patches.json']) {
    add(name, await source(name));
  }
  const png = Uint8Array.from(await source('ids-country.png')).buffer;
  for (const sample of [1, 2]) {
    // Use the existing runtime sampler, including its odd-pixel convention,
    // distance rounding and saturated lower bound on constrained devices.
    const raster = await decodeCountryPaddingRaster(png, sample);
    const { width, height } = raster;
    const name = 'ids-country-' + width + '.bin';
    const { bytes, descriptor } = add(name, packRaster(raster), {
      width,
      height,
    });
    const decoded = await decodeDisplayRaster(bytes, descriptor, sample);
    assertSame(decoded.idPadding, raster.idPadding, name);
    assertSame(decoded.distance, raster.distance, name);
  }
  const patchPng = Uint8Array.from(await source('ids-patches.png')).buffer;
  const patches = await decodeCountryPaddingRaster(patchPng);
  const atlas = add('ids-patches.bin', packRaster(patches), {
    width: patches.width,
    height: patches.height,
  });
  const restored = await decodeDisplayPatches(atlas.bytes, atlas.descriptor);
  assertSame(
    restored.rgb,
    (await decodePatchRaster(patchPng)).rgb,
    'ids-patches.bin',
  );
  // Publications may omit GDP, while stable metric IDs and bit positions remain.
  for (const metric of manifest.publishedMetrics) {
    if (!['population', 'gdp', 'co2', 'lights'].includes(metric))
      throw new Error('Unknown cartogram metric');
    const name = 'inverse-' + metric + '.bin';
    const { header, values } = await decodeInverseNodes(
      Uint8Array.from(await source(name)).buffer,
      { metric },
    );
    const { bytes, descriptor } = add(name, packInverse(values), { header });
    const decoded = await decodeDisplayInverse(bytes, descriptor, metric);
    assertSame(
      Buffer.from(decoded.data.buffer),
      Buffer.from(expandInverse(header, values).data.buffer),
      name,
    );
  }
  return assets;
}
