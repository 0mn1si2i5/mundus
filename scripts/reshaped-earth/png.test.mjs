import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { writeRgbPng } from './png.mjs';
import { decodeRgbPng } from './png-test-helpers.mjs';

test('RGB PNG writer round-trips byte-exact IDs through the runtime decoder', async () => {
  const pixels = Uint8Array.from([
    0, 1, 2, 3, 4, 5, 200, 201, 202, 253, 254, 255,
  ]);
  const encoded = writeRgbPng(2, 2, pixels);
  const decoded = await decodeRgbPng(encoded);
  assert.equal(decoded.width, 2);
  assert.equal(decoded.height, 2);
  assert.deepEqual(decoded.data, pixels);
  assert.deepEqual(writeRgbPng(2, 2, pixels), encoded);
  // The constrained writer has only the PNG signature and IHDR/IDAT/IEND.
  assert.equal(Buffer.from(encoded).includes(Buffer.from('gAMA')), false);
  assert.equal(Buffer.from(encoded).includes(Buffer.from('sRGB')), false);
});

test('Sub filtering preserves smooth distances and country/padding bytes', async () => {
  const width = 64;
  const height = 8;
  const pixels = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3;
      pixels[offset] = x < width / 2 ? 1 : 2;
      pixels[offset + 1] = y % 2 ? 3 : 8;
      pixels[offset + 2] = (x + y) * 3;
    }
  const encoded = writeRgbPng(width, height, pixels);
  assert.deepEqual((await decodeRgbPng(encoded)).data, pixels);
  assert.deepEqual(writeRgbPng(width, height, pixels), encoded);
});

test('decodes successive rows across IDAT chunks with the previous row intact', async () => {
  const frame = writeRgbPng(1, 4, new Uint8Array(12));
  // One column with successive None, Up, Average and Paeth filters.
  const packed = deflateSync(
    Buffer.from([0, 10, 20, 30, 2, 2, 4, 6, 3, 1, 1, 1, 4, 1, 2, 3]),
  );
  function idat(part) {
    const chunk = Buffer.alloc(12 + part.length);
    chunk.writeUInt32BE(part.length);
    chunk.write('IDAT', 4);
    part.copy(chunk, 8);
    chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
    return chunk;
  }
  const image = Buffer.concat([
    frame.subarray(0, 33),
    idat(packed.subarray(0, 5)),
    idat(packed.subarray(5)),
    frame.subarray(-12),
  ]);
  assert.deepEqual(
    (await decodeRgbPng(image)).data,
    Uint8Array.from([10, 20, 30, 12, 24, 36, 7, 13, 19, 8, 15, 22]),
  );
});

test('runtime decoder rejects non-RGB and malformed PNG input', async () => {
  await assert.rejects(decodeRgbPng(Uint8Array.of(1, 2, 3)), /signature/i);
  const encoded = writeRgbPng(1, 1, Uint8Array.of(1, 2, 3));
  const corrupted = Uint8Array.from(encoded);
  corrupted[corrupted.length - 1] ^= 1;
  await assert.rejects(decodeRgbPng(corrupted), /CRC|IEND/i);
});
