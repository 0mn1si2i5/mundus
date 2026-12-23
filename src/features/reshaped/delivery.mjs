import {
  expandInverse,
  INVERSE_GRID,
  validateInverseHeader,
} from './inverseGrid.mjs';

// The Vite build supplies both lengths and a digest. Bound the output as well
// as the input without materializing the 25 MB of interleaved source pixels.
async function inflate(bytes, length) {
  if (!Number.isInteger(length) || length <= 0 || length > 4_000_000)
    throw new Error('Invalid cartogram unpacked length');
  const result = new Uint8Array(length);
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader();
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.length > length)
        throw new Error('Oversized cartogram payload');
      result.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel();
  }
  if (offset !== length) throw new Error('Truncated cartogram payload');
  return result;
}

// The signed distance typically changes linearly across a border. Predict
// from the previous two pixels, flipping the sign for other labels. The
// stored byte is the exact residual modulo 256, including at row seams.
export function predictDistance(
  ids,
  distance,
  i,
  id,
  cap,
  interleaved = false,
) {
  if (i < 2) return 0;
  const labels = interleaved ? 3 : 2,
    step = interleaved ? 3 : 1;
  const a = distance[(i - 1) * step] * (ids[(i - 1) * labels] === id ? 1 : -1);
  const b = distance[(i - 2) * step] * (ids[(i - 2) * labels] === id ? 1 : -1);
  return Math.max(0, Math.min(cap, 2 * a - b));
}

export async function decodeDisplayRaster(bytes, descriptor, sample) {
  if (
    (sample !== 1 && sample !== 2) ||
    descriptor.width !== 4096 / sample ||
    descriptor.height !== 2048 / sample
  )
    throw new Error('Unexpected cartogram raster resolution');
  return unpackRaster(bytes, descriptor, Math.round(255 / sample), false);
}

export async function decodeDisplayPatches(bytes, descriptor) {
  const { width, height } = descriptor;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 4096 ||
    height > 2048
  )
    throw new Error('Unexpected cartogram atlas resolution');
  return unpackRaster(bytes, descriptor, 255, true);
}

async function unpackRaster(
  bytes,
  { width, height, unpackedBytes },
  cap,
  interleaved,
) {
  const packet = await inflate(bytes, unpackedBytes);
  // Three columns of equal length precede the non-saturated distance bytes.
  if (packet.length < 4) throw new Error('Missing cartogram run count');
  const runs = new DataView(packet.buffer).getUint32(0, true);
  let cursor = 4 + runs * 3;
  if (!runs || cursor > packet.length)
    throw new Error('Invalid cartogram run count');
  // The base map uses RG8 + R8. For the RGB8 atlas the distance view
  // starts at the first blue byte, with no staging buffers or repacking.
  const length = width * height,
    labels = interleaved ? 3 : 2,
    step = interleaved ? 3 : 1;
  const idPadding = new Uint8Array(length * labels);
  const distance = interleaved ? idPadding.subarray(2) : new Uint8Array(length);
  let i = 0;
  for (let r = 4; r < 4 + runs; r++) {
    const end = i + packet[r] + 1;
    const id = packet[r + runs],
      flags = packet[r + 2 * runs],
      bits = flags & 15;
    if (end > length || id > 239 || flags > 31 || (!id && bits))
      throw new Error('Invalid cartogram label run');
    if (id)
      for (let j = i; j < end; j++) {
        idPadding[j * labels] = id;
        idPadding[j * labels + 1] = bits;
      }
    if (flags & 16) {
      if (interleaved) {
        for (; i < end; i++) distance[i * step] = cap;
      } else {
        distance.fill(cap, i, end);
        i = end;
      }
    } else {
      if (cursor + end - i > packet.length)
        throw new Error('Missing cartogram distances');
      for (; i < end; i++) {
        const d =
          (predictDistance(idPadding, distance, i, id, cap, interleaved) +
            packet[cursor++]) &
          255;
        if (d >= cap) throw new Error('Invalid cartogram distance');
        distance[i * step] = d;
      }
    }
  }
  if (i !== length || cursor !== packet.length)
    throw new Error('Invalid cartogram raster length');
  return interleaved
    ? { width, height, rgb: idPadding }
    : { width, height, idPadding, distance, distanceCap: cap };
}

// Interpolating subdivision on the *integer* grid. Each step predicts the
// missing column midpoints, then row midpoints, using only restored nodes.
// Use linear prediction at the perimeter and four-point cubic inside.
function midpoint(grid, i, stride, edge) {
  const sum = grid[i - stride] + grid[i + stride];
  if (edge) return (sum + 1) >> 1;
  return (9 * sum - grid[i - 3 * stride] - grid[i + 3 * stride] + 8) >> 4;
}

export function visitInverseNodes(grid, visit) {
  const { width, height } = INVERSE_GRID;
  const row = (width + 1) * 2;
  const step = 64;
  for (let c = 0; c < 2; c++) {
    for (let y = 0; y <= height; y += step)
      for (let x = 0; x <= width; x += step) visit(y * row + x * 2 + c, 0);
    for (let k = step / 2; k >= 1; k /= 2) {
      for (let y = 0; y <= height; y += 2 * k)
        for (let x = k; x < width; x += 2 * k) {
          const i = y * row + x * 2 + c;
          visit(i, midpoint(grid, i, 2 * k, x === k || x === width - k));
        }
      for (let y = k; y < height; y += 2 * k)
        for (let x = 0; x <= width; x += k) {
          const i = y * row + x * 2 + c;
          visit(i, midpoint(grid, i, k * row, y === k || y === height - k));
        }
    }
  }
}

export async function decodeDisplayInverse(bytes, descriptor, metric) {
  const { header, unpackedBytes } = descriptor;
  validateInverseHeader(header, metric);
  const packet = await inflate(bytes, unpackedBytes);
  const grid = new Int16Array((header.width + 1) * (header.height + 1) * 2);
  let cursor = Math.ceil(grid.length / 4),
    node = 0;
  if (cursor > packet.length) throw new Error('Missing inverse codes');
  visitInverseNodes(grid, (i, prediction) => {
    // Four two-bit codes per byte: 0, -1, +1, or a larger signed residual.
    const code = (packet[node >> 2] >> ((node & 3) * 2)) & 3;
    node++;
    let delta = code;
    if (code === 3) {
      if (cursor >= packet.length) throw new Error('Missing inverse residual');
      const escape = packet[cursor++];
      if (escape === 255 && cursor + 2 > packet.length)
        throw new Error('Truncated inverse residual');
      delta =
        3 +
        (escape === 255 ? packet[cursor++] | (packet[cursor++] << 8) : escape);
      if (delta > 65535) throw new Error('Invalid inverse residual');
    }
    grid[i] = prediction + ((delta >>> 1) ^ -(delta & 1));
  });
  if (cursor !== packet.length) throw new Error('Trailing inverse data');
  return expandInverse(header, grid);
}
