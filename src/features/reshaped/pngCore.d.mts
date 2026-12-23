export function decodePngRgb(
  buffer: ArrayBuffer,
  options?: { sample?: 1 | 2 },
): Promise<{ width: number; height: number; ids: Uint32Array }>;

export function decodePngByteIds(
  buffer: ArrayBuffer,
  maxId: number,
): Promise<{ width: number; height: number; ids: Uint8Array }>;

/** The base map uses RG8 for country/padding and R8 for distance. */
export interface CountryRaster {
  width: number;
  height: number;
  idPadding: Uint8Array;
  distance: Uint8Array;
  distanceCap: number;
}

export interface PatchRaster {
  width: number;
  height: number;
  rgb: Uint8Array;
}

export function decodeCountryPaddingRaster(
  buffer: ArrayBuffer,
  sample?: 1 | 2,
): Promise<CountryRaster>;
export function decodePatchRaster(buffer: ArrayBuffer): Promise<PatchRaster>;
