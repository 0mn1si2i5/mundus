const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1)
    crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  return crc >>> 0;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// Population counts and the offline audit need the full 24-bit range.
// Narrow rasters below write straight into the arrays used by WebGL.
export function decodePngRgb(buffer, options = {}) {
  const sample = options.sample ?? 1;
  return decodePngRows(buffer, sample, (width, height) => {
    const ids = new Uint32Array(width * height);
    return {
      raster: { width, height, ids },
      write(row, target) {
        for (let i = (sample - 1) * 3; i < row.length; i += 3 * sample)
          ids[target++] = row[i] * 65536 + row[i + 1] * 256 + row[i + 2];
      },
    };
  });
}

// Categorical IDs use only blue. Check the entire value before narrowing
// so corruption in either high byte cannot turn into a plausible class.
export function decodePngByteIds(buffer, maxId) {
  if (!Number.isInteger(maxId) || maxId < 0 || maxId > 255)
    throw new RangeError('Invalid byte ID limit');
  return decodePngRows(buffer, 1, (width, height) => {
    const ids = new Uint8Array(width * height);
    return {
      raster: { width, height, ids },
      write(row, target) {
        for (let i = 0; i < row.length; i += 3) {
          if (row[i] !== 0 || row[i + 1] !== 0 || row[i + 2] > maxId)
            throw new Error('Invalid categorical PNG value');
          ids[target++] = row[i + 2];
        }
      },
    };
  });
}

function checkCountryChannels(id, bits) {
  if (id > 239 || bits > 15 || (id === 0 && bits !== 0))
    throw new Error('Invalid country/padding PNG channels');
}

export function decodeCountryPaddingRaster(buffer, sample = 1) {
  return decodePngRows(buffer, sample, (width, height) => {
    const idPadding = new Uint8Array(width * height * 2);
    const distance = new Uint8Array(width * height);
    return {
      raster: {
        width,
        height,
        idPadding,
        distance,
        distanceCap: Math.round(255 / sample),
      },
      write(row, target) {
        for (let i = (sample - 1) * 3; i < row.length; i += 3 * sample) {
          const id = row[i],
            bits = row[i + 1];
          checkCountryChannels(id, bits);
          idPadding[target * 2] = id;
          idPadding[target * 2 + 1] = bits;
          distance[target++] = Math.round(row[i + 2] / sample);
        }
      },
    };
  });
}

export function decodePatchRaster(buffer) {
  return decodePngRows(buffer, 1, (width, height) => {
    const rgb = new Uint8Array(width * height * 3);
    return {
      raster: { width, height, rgb },
      write(row, target) {
        for (let i = 0; i < row.length; i += 3)
          checkCountryChannels(row[i], row[i + 1]);
        rgb.set(row, target * 3);
      },
    };
  });
}

/** Opaque ID bytes never pass through canvas or browser colour management. */
async function decodePngRows(buffer, sample, allocate) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 33 || !SIGNATURE.every((value, i) => bytes[i] === value))
    throw new Error('Invalid ID PNG signature');
  const view = new DataView(buffer);
  let offset = 8,
    width = 0,
    height = 0,
    ended = false;
  const chunks = [];
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) throw new Error('Truncated ID PNG chunk');
    const length = view.getUint32(offset);
    if (length > bytes.length - offset - 12)
      throw new Error('ID PNG chunk exceeds input');
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (
      crc32(bytes.subarray(offset + 4, offset + 8 + length)) !==
      view.getUint32(offset + 8 + length)
    )
      throw new Error('ID PNG CRC mismatch');
    const start = offset + 8;
    if (type === 'IHDR') {
      if (offset !== 8 || length !== 13)
        throw new Error('Invalid ID PNG header');
      width = view.getUint32(start);
      height = view.getUint32(start + 4);
      if (
        !width ||
        !height ||
        width > 4096 ||
        height > 2048 ||
        bytes[start + 8] !== 8 ||
        bytes[start + 9] !== 2 ||
        bytes[start + 10] !== 0 ||
        bytes[start + 11] !== 0 ||
        bytes[start + 12] !== 0
      )
        throw new Error('Unsupported ID PNG format');
    } else if (type === 'IDAT') {
      if (!width) throw new Error('ID PNG data before header');
      chunks.push(bytes.subarray(start, start + length));
    } else if (type === 'IEND') {
      if (length !== 0 || offset + 12 !== bytes.length)
        throw new Error('Invalid ID PNG ending');
      ended = true;
      break;
    } else throw new Error(`Unsupported ID PNG chunk ${type}`);
    offset += length + 12;
  }
  if (!ended || !chunks.length) throw new Error('Incomplete ID PNG');
  if (typeof DecompressionStream !== 'function')
    throw new Error('DECOMPRESSION_UNAVAILABLE');
  if (![1, 2].includes(sample) || width % sample || height % sample)
    throw new Error('Unsupported ID PNG sample factor');
  const reader = new Blob(chunks)
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader();
  const outputWidth = width / sample,
    outputHeight = height / sample,
    { raster, write } = allocate(outputWidth, outputHeight),
    stride = width * 3,
    scanline = new Uint8Array(stride + 1);
  let previous = new Uint8Array(stride),
    row = new Uint8Array(stride),
    scanlineOffset = 0,
    rowIndex = 0;
  const decodeRow = () => {
    if (rowIndex >= height)
      throw new Error('ID PNG decompressed length mismatch');
    const filter = scanline[0];
    if (filter > 4) throw new Error('Unsupported ID PNG filter');
    const filtered = scanline.subarray(1);
    if (filter === 1) {
      // Published ID rasters use Sub filtering. Keep this hot path branchless
      // per byte; the general filters below remain for verified fixtures.
      row[0] = filtered[0];
      row[1] = filtered[1];
      row[2] = filtered[2];
      for (let i = 3; i < stride; i += 1)
        row[i] = (filtered[i] + row[i - 3]) & 255;
    } else {
      for (let i = 0; i < stride; i += 1) {
        const left = i >= 3 ? row[i - 3] : 0,
          up = previous[i],
          corner = i >= 3 ? previous[i - 3] : 0;
        let prediction = 0;
        if (filter === 2) prediction = up;
        if (filter === 3) prediction = Math.floor((left + up) / 2);
        if (filter === 4) {
          const p = left + up - corner,
            a = Math.abs(p - left),
            b = Math.abs(p - up),
            c = Math.abs(p - corner);
          prediction = a <= b && a <= c ? left : b <= c ? up : corner;
        }
        row[i] = (filtered[i] + prediction) & 255;
      }
    }
    if (rowIndex % sample === sample - 1) {
      const outputY = (rowIndex - (sample - 1)) / sample;
      write(row, outputY * outputWidth);
    }
    // Each filter writes a complete row. Reuse the older buffer as scratch.
    const scratch = previous;
    previous = row;
    row = scratch;
    rowIndex += 1;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let valueOffset = 0;
      while (valueOffset < value.length) {
        const take = Math.min(
          scanline.length - scanlineOffset,
          value.length - valueOffset,
        );
        scanline.set(
          value.subarray(valueOffset, valueOffset + take),
          scanlineOffset,
        );
        scanlineOffset += take;
        valueOffset += take;
        if (scanlineOffset === scanline.length) {
          decodeRow();
          scanlineOffset = 0;
        }
      }
    }
  } finally {
    await reader.cancel();
  }
  if (rowIndex !== height || scanlineOffset !== 0)
    throw new Error('ID PNG decompressed length mismatch');
  return raster;
}
