// A transition keeps the old and new RG8 ownership maps and one shared R8
// density map. CPU picking and WebGL uploads use the same packed bytes.
export function cityReachTextureBudget(pixels: number) {
  return {
    gpuBytes: pixels * 2,
    densityGpuBytes: pixels,
    cpuOwnerBytes: pixels * 2,
    transitionGpuBytes: pixels * 5,
  };
}

const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** R holds the low byte and G the high byte, regardless of host byte order. */
export function ownerTextureBytes(owners: Uint16Array): Uint8Array {
  if (littleEndian) {
    return new Uint8Array(owners.buffer, owners.byteOffset, owners.byteLength);
  }
  const bytes = new Uint8Array(owners.byteLength);
  for (let i = 0; i < owners.length; i++) {
    bytes[i * 2] = owners[i]! & 255;
    bytes[i * 2 + 1] = owners[i]! >>> 8;
  }
  return bytes;
}
