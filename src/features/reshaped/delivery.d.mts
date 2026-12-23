import type { InverseField, InverseHeader } from './inverseFormat.mjs';
import type { CountryRaster, PatchRaster } from './pngCore.mjs';

export interface DeliveryDescriptor {
  rawBytes: number;
  sha256: string;
  unpackedBytes?: number;
  header?: InverseHeader;
  width?: number;
  height?: number;
}

export function decodeDisplayRaster(
  bytes: ArrayBuffer | Uint8Array,
  descriptor: DeliveryDescriptor,
  sample: 1 | 2,
): Promise<CountryRaster>;
export function decodeDisplayPatches(
  bytes: ArrayBuffer | Uint8Array,
  descriptor: DeliveryDescriptor,
): Promise<PatchRaster>;
export function decodeDisplayInverse(
  bytes: ArrayBuffer | Uint8Array,
  descriptor: DeliveryDescriptor,
  metric: string,
): Promise<InverseField>;
