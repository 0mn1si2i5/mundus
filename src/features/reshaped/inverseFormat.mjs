import { MeshoptDecoder } from 'meshoptimizer/decoder';
import {
  INVERSE_GRID,
  FORMAT_VERSION,
  ENCODING,
  STRIDE,
  expandInverse,
  validateInverseHeader,
} from './inverseGrid.mjs';

export { INVERSE_GRID } from './inverseGrid.mjs';

const MAGIC = 'MRE3';
// Typed-array integer reads use the host byte order. Browsers and Node run on
// little-endian machines today, but keep the DataView path for portability so
// the on-disk little-endian format remains unambiguous.
const HOST_LITTLE_ENDIAN =
  new Uint8Array(new Uint16Array([0x0102]).buffer)[0] === 0x02;

/** Canonical MRE3 envelope used by the solver, delivery build and audits. */
export function encodeInversePacket(payload, { metric, stepLongitude, stepS }) {
  const header = {
    formatVersion: FORMAT_VERSION,
    encoding: ENCODING,
    width: INVERSE_GRID.width,
    height: INVERSE_GRID.height,
    stepLongitude,
    stepS,
    metric,
    stride: STRIDE,
    encodedBytes: payload.length,
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const bytes = new Uint8Array(8 + json.length + payload.length);
  bytes.set(new TextEncoder().encode(MAGIC));
  new DataView(bytes.buffer).setUint32(4, json.length, true);
  bytes.set(json, 8);
  bytes.set(payload, 8 + json.length);
  return { header, bytes };
}

/** MRE3: periodic equal-area nodes, Int16 longitude/sine-latitude deltas. */
export async function decodeInverseNodes(buffer, expected) {
  if (buffer.byteLength < 8 || buffer.byteLength > 1_200_000)
    throw new Error('Invalid cartogram file length');
  const bytes = new Uint8Array(buffer),
    view = new DataView(buffer);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== MAGIC)
    throw new Error('Invalid cartogram magic');
  const length = view.getUint32(4, true);
  if (!length || length > 4096 || length + 8 >= bytes.length)
    throw new Error('Invalid cartogram header length');
  const h = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length)));
  validateInverseHeader(h, expected.metric);
  if (h.encodedBytes !== bytes.length - 8 - length)
    throw new Error('Invalid cartogram header');
  const count = (h.width + 1) * (h.height + 1);
  const decoded = new Uint8Array(count * STRIDE);
  await MeshoptDecoder.ready;
  MeshoptDecoder.decodeVertexBuffer(
    decoded,
    count,
    STRIDE,
    bytes.subarray(8 + length),
  );
  const values = new Int16Array(decoded.buffer);
  if (!HOST_LITTLE_ENDIAN) {
    const view = new DataView(decoded.buffer);
    for (let i = 0; i < values.length; i += 1)
      values[i] = view.getInt16(i * 2, true);
  }
  return { header: h, values };
}

export async function decodeInverse(buffer, expected) {
  const { header, values } = await decodeInverseNodes(buffer, expected);
  return expandInverse(header, values);
}
