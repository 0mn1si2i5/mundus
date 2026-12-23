export const INVERSE_GRID = Object.freeze({ width: 1024, height: 512 });
export const FORMAT_VERSION = 3;
export const ENCODING = 'regular-node-int16';
export const STRIDE = 4;

export function validateInverseHeader(h, metric) {
  if (
    !h ||
    h.formatVersion !== FORMAT_VERSION ||
    h.encoding !== ENCODING ||
    h.width !== INVERSE_GRID.width ||
    h.height !== INVERSE_GRID.height ||
    h.metric !== metric ||
    !['population', 'gdp', 'co2', 'lights'].includes(h.metric) ||
    h.stride !== STRIDE ||
    !Number.isInteger(h.encodedBytes) ||
    h.encodedBytes <= 0 ||
    h.encodedBytes > 1_200_000 ||
    !Number.isFinite(h.stepLongitude) ||
    h.stepLongitude <= 0 ||
    h.stepLongitude > 0.14 ||
    !Number.isFinite(h.stepS) ||
    h.stepS <= 0 ||
    h.stepS > 0.001 ||
    h.level !== undefined
  )
    throw new Error('Invalid cartogram header');
}

/** Both transports expand the same quantized nodes, once, at the original step. */
export function expandInverse(h, values) {
  const count = (h.width + 1) * (h.height + 1);
  if (values.length !== count * 2)
    throw new Error('Invalid inverse node count');
  const data = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 2) {
    data[i] = values[i] * h.stepLongitude;
    data[i + 1] = values[i + 1] * h.stepS;
  }
  for (let y = 0; y <= h.height; y += 1) {
    const a = y * (h.width + 1) * 2,
      b = a + h.width * 2;
    if (data[a] !== data[b] || data[a + 1] !== data[b + 1])
      throw new Error('Invalid cartogram periodic seam');
    if (y === 0 || y === h.height)
      for (let x = 0; x <= h.width; x += 1)
        if (data[a + 2 * x + 1] !== 0)
          throw new Error('Invalid cartogram reflecting pole');
  }
  return {
    width: h.width,
    height: h.height,
    encoding: 'regular-node-float32',
    data,
    header: h,
  };
}
