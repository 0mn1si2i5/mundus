import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeRgbPng } from './png.mjs';
import { readFile } from 'node:fs/promises';
import { sampleRasterLabelAtPixel } from '../../src/features/reshaped/labelSampling.mjs';
import {
  decodePngRgb,
  decodeCountryPaddingRaster,
  decodePatchRaster,
} from '../../src/features/reshaped/pngCore.mjs';
import { decodeInverse } from '../../src/features/reshaped/inverseFormat.mjs';

test('build RGB8 writer roundtrips byte-exact IDs through browser decoder', async () => {
  const png = writeRgbPng(
    2,
    2,
    Uint8Array.from([0, 0, 0, 0, 1, 255, 1, 0, 0, 255, 255, 255]),
  );
  const raster = await decodePngRgb(
    png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
  );
  assert.deepEqual([...raster.ids], [0, 511, 65536, 16777215]);
});

test('runtime decoder samples odd source pixels for the low-quality raster', async () => {
  const png = writeRgbPng(
    4,
    2,
    Uint8Array.from([
      1, 1, 10, 1, 2, 20, 2, 4, 30, 2, 8, 40, 1, 1, 50, 1, 2, 100, 2, 4, 150, 2,
      8, 200,
    ]),
  );
  const raster = await decodePngRgb(
    png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
    { sample: 2 },
  );
  assert.equal(raster.width, 2);
  assert.equal(raster.height, 1);
  assert.deepEqual([...raster.ids], [0x010264, 0x0208c8]);
});

test('production CPU and GPU buffers preserve every sampled country, padding bit and distance', async () => {
  for (const patch of [false, true]) {
    const path = patch ? 'ids-patches.png' : 'ids-country.png';
    const bytes = await readFile(`src/data/generated/reshaped-earth/${path}`);
    const png = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
    const reference = await decodePngRgb(png);
    for (const sample of patch ? [1] : [1, 2]) {
      const image = patch
        ? await decodePatchRaster(png)
        : await decodeCountryPaddingRaster(png, sample);
      assert.equal(image.width, reference.width / sample);
      assert.equal(image.height, reference.height / sample);
      assert.equal(
        patch
          ? image.rgb.byteLength
          : image.idPadding.byteLength + image.distance.byteLength,
        3 * image.width * image.height,
      );
      if (!patch) assert.equal(image.distanceCap, Math.round(255 / sample));
      for (let y = 0; y < image.height; y++) {
        let source = ((y + 1) * sample - 1) * reference.width + sample - 1;
        for (let x = 0; x < image.width; x++, source += sample) {
          const target = y * image.width + x;
          const pixel = reference.ids[source];
          const id = patch
            ? image.rgb[target * 3]
            : image.idPadding[target * 2];
          const bits = patch
            ? image.rgb[target * 3 + 1]
            : image.idPadding[target * 2 + 1];
          const distance = patch
            ? image.rgb[target * 3 + 2]
            : image.distance[target];
          if (
            id !== pixel >>> 16 ||
            bits !== ((pixel >>> 8) & 255) ||
            distance !== Math.round((pixel & 255) / sample)
          ) {
            assert.fail(`${path} sample ${sample} differs at ${x},${y}`);
          }
        }
      }
    }
  }
});

test('binary and planar label sampling agree across seams and at fractional pixels', async () => {
  const pixels = Uint8Array.from([239, 15, 9, 0, 0, 70, 2, 3, 2, 4, 12, 245]);
  const bytes = writeRgbPng(2, 2, pixels);
  const png = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  );
  const base = await decodeCountryPaddingRaster(png);
  const patch = await decodePatchRaster(png);
  const reference = {
    width: 2,
    height: 2,
    ids: [239, 0, 2, 4],
    padding: [15, 0, 3, 12],
    distance: [9, 70, 2, 245],
  };
  for (const y of [-0.2, 0, 0.25, 0.5, 1, 1.5]) {
    for (const x of [-0.25, 0, 0.5, 0.98, 1, 1.25]) {
      const expected = sampleRasterLabelAtPixel(reference, x, y);
      assert.deepEqual(sampleRasterLabelAtPixel(base, x, y), expected);
      assert.deepEqual(sampleRasterLabelAtPixel(patch, x, y), expected);
    }
  }
});

test('streaming country and patch readers reject out-of-range IDs and invalid padding', async () => {
  for (const pixel of [
    [240, 0, 0],
    [1, 16, 0],
    [0, 1, 10],
  ]) {
    const bytes = writeRgbPng(1, 1, Uint8Array.from(pixel));
    const png = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
    await assert.rejects(decodeCountryPaddingRaster(png), /Invalid country/);
    await assert.rejects(decodePatchRaster(png), /Invalid country/);
  }
});

test('runtime PNG rejects changed bytes before decoding', async () => {
  const png = writeRgbPng(1, 1, Uint8Array.from([0, 0, 2]));
  png[40] ^= 1;
  await assert.rejects(
    decodePngRgb(
      png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
    ),
    /CRC/,
  );
});
test('runtime inverse rejects prototype and inconsistent headers', async () => {
  await assert.rejects(
    decodeInverse(new ArrayBuffer(32), {
      metric: 'population',
    }),
    /magic/,
  );
  const header = Buffer.from(
    JSON.stringify({
      formatVersion: 3,
      encoding: 'regular-node-int16',
      width: 1,
      height: 1,
      metric: 'gdp',
      stride: 4,
      encodedBytes: 1,
      stepLongitude: 0.01,
      stepS: 0.001,
    }),
  );
  const bytes = Buffer.concat([
    Buffer.from('MRE3'),
    Buffer.alloc(4),
    header,
    Buffer.alloc(1),
  ]);
  bytes.writeUInt32LE(header.length, 4);
  await assert.rejects(
    decodeInverse(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      { metric: 'gdp' },
    ),
    /header/,
  );
});

test('MRE3 decoder rejects a broken periodic seam or moving pole', async () => {
  const { MeshoptEncoder } = await import('meshoptimizer/encoder');
  await MeshoptEncoder.ready;
  const width = 1024,
    height = 512,
    count = (width + 1) * (height + 1);
  const packet = (raw) => {
    const payload = MeshoptEncoder.encodeVertexBuffer(raw, count, 4);
    const header = Buffer.from(
      JSON.stringify({
        formatVersion: 3,
        encoding: 'regular-node-int16',
        width,
        height,
        metric: 'co2',
        stride: 4,
        encodedBytes: payload.length,
        stepLongitude: 0.001,
        stepS: 0.00001,
      }),
    );
    const bytes = Buffer.concat([
      Buffer.from('MRE3'),
      Buffer.alloc(4),
      header,
      payload,
    ]);
    bytes.writeUInt32LE(header.length, 4);
    return bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
  };
  const seam = Buffer.alloc(count * 4);
  seam.writeInt16LE(1, (width + 1) * 4);
  await assert.rejects(decodeInverse(packet(seam), { metric: 'co2' }), /seam/);
  const pole = Buffer.alloc(count * 4);
  pole.writeInt16LE(1, 6);
  await assert.rejects(decodeInverse(packet(pole), { metric: 'co2' }), /pole/);
});
