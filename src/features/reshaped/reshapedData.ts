import manifest from '../../data/manifests/reshaped-earth.json';
import unitsUrl from '../../data/generated/reshaped-earth/units.json?url';
import valuesUrl from '../../data/generated/reshaped-earth/values.json?url';
import idsUrl from '../../data/generated/reshaped-earth/ids-country.png?url';
import patchIdsUrl from '../../data/generated/reshaped-earth/ids-patches.png?url';
import patchManifestUrl from '../../data/generated/reshaped-earth/ids-patches.json?url';
import populationUrl from '../../data/generated/reshaped-earth/inverse-population.bin?url';
import gdpUrl from '../../data/generated/reshaped-earth/inverse-gdp.bin?url';
import co2Url from '../../data/generated/reshaped-earth/inverse-co2.bin?url';
import lightsUrl from '../../data/generated/reshaped-earth/inverse-lights.bin?url';
import { RESHAPED_METRIC_BITS, type ReshapedMetricId } from './metrics';
import {
  decodeCountryPaddingRaster,
  decodePatchRaster,
  type CountryRaster,
  type PatchRaster,
} from './pngCore.mjs';
import { decodeInverse, type InverseField } from './inverseFormat.mjs';
import { decodeUnits, decodeValues } from './metadata.mjs';
import { getRuntimeQualityProfile } from '../globe/quality';
import { sampleReshapedLabel, type DecodedIdRaster } from './labelSampling.mjs';

export { sampleReshapedLabel } from './labelSampling.mjs';
export type {
  DecodedIdRaster,
  ReshapedRasterSample,
} from './labelSampling.mjs';

export { decodePngRgb, decodeCountryPaddingRaster } from './pngCore.mjs';
export interface ReshapedUnit {
  id: string;
  rasterId: number;
  name: { zh: string | null; en: string };
  areaKm2: number;
  representativePoint: { latitude: number; longitude: number } | null;
  paletteIndex: number;
  excluded?: boolean;
}
export interface ReshapedValueRow {
  id: string;
  values: Record<ReshapedMetricId, number | null>;
  worldShare: Record<ReshapedMetricId, number | null>;
  areaRatio: Record<ReshapedMetricId, number | null>;
  padding?: Partial<
    Record<
      ReshapedMetricId,
      {
        id: string;
        paletteIndex: number;
        actualArea: number;
        targetArea: number;
        coreArea: number;
        rasterActualArea: number;
        paddingArea: number;
        paddingFraction: number;
        onePixelRelativeError: number;
      } | null
    >
  >;
  year: number;
}
export interface ReshapedDataset {
  units: readonly ReshapedUnit[];
  unitsById: ReadonlyMap<string, ReshapedUnit>;
  unitsByRasterId: ReadonlyMap<number, ReshapedUnit>;
  values: ReadonlyMap<string, ReshapedValueRow>;
  ids: CountryRaster | null;
  patchAtlas?: ReshapedPatchAtlas;
  inverse: InverseField | null;
  graphicsUnavailable: boolean;
  metric: ReshapedMetricId;
}
export interface ReshapedPatch {
  countryIds: string[];
  rasterIds: number[];
  groupIndex: number;
  bbox: [number, number, number, number];
  width: number;
  height: number;
  innerWidth: number;
  innerHeight: number;
  transitionWidthPixels: number;
  transitionBoundaryPixels: number;
  labelMismatchPixels: number;
  edgeClearancePixels: number;
  countryPaddingBits: number;
  atlas: { x: number; y: number; width: number; height: number };
}
export interface ReshapedPatchAtlas<
  Raster extends DecodedIdRaster | PatchRaster = PatchRaster,
> {
  width: number;
  height: number;
  scale: number;
  patches: readonly ReshapedPatch[];
  raster: Raster;
}

// These rewritten URLs live in the lazy mode chunk. Fetching an asset remains
// explicit, so the lobby and other observations load no cartogram data.
const urls: Record<string, string> = {
  'units.json': unitsUrl,
  'values.json': valuesUrl,
  'ids-country.png': idsUrl,
  'ids-patches.png': patchIdsUrl,
  'ids-patches.json': patchManifestUrl,
  'inverse-population.bin': populationUrl,
  'inverse-gdp.bin': gdpUrl,
  'inverse-co2.bin': co2Url,
  'inverse-lights.bin': lightsUrl,
};
async function asset(name: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const expected = (
    manifest.derivedAssets as Record<
      string,
      { sha256: string; rawBytes: number }
    >
  )[name];
  const url = urls[name];
  if (!expected || !url)
    throw new Error(`Unknown Reshaped Earth asset: ${name}`);
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error(`Reshaped Earth request failed: ${response.status}`);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== expected.rawBytes)
    throw new Error(`Asset size mismatch: ${name}`);
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const hash = [...new Uint8Array(digest)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
  if (hash !== expected.sha256) throw new Error(`Asset hash mismatch: ${name}`);
  signal?.throwIfAborted();
  return buffer;
}

/** Load the optional high-resolution ID atlas after the first frame. */
export async function loadReshapedPatches(
  signal?: AbortSignal,
): Promise<ReshapedPatchAtlas> {
  const [png, metadata] = await Promise.all([
    asset('ids-patches.png', signal),
    json('ids-patches.json', signal),
  ]);
  const descriptor = metadata as {
    formatVersion?: number;
    encoding?: string;
    width?: number;
    height?: number;
    scale?: number;
    patches?: ReshapedPatch[];
  };
  if (
    descriptor.formatVersion !== 1 ||
    descriptor.encoding !== 'country-padding-distance-rgb8-atlas' ||
    !Number.isInteger(descriptor.width) ||
    !Number.isInteger(descriptor.height) ||
    descriptor.scale !== 8 ||
    !Array.isArray(descriptor.patches) ||
    descriptor.patches.length > 64
  )
    throw new Error('Invalid Reshaped Earth patch atlas metadata');
  const raster = await decodePatchRaster(png);
  if (raster.width !== descriptor.width || raster.height !== descriptor.height)
    throw new Error('Reshaped Earth patch atlas dimensions differ');
  return {
    width: descriptor.width,
    height: descriptor.height,
    scale: descriptor.scale,
    patches: descriptor.patches,
    raster,
  };
}
const json = async (name: string, signal?: AbortSignal): Promise<unknown> =>
  JSON.parse(new TextDecoder().decode(await asset(name, signal)));

async function loadMetadata(signal?: AbortSignal) {
  const [unitAsset, valueAsset] = await Promise.all([
    json('units.json', signal),
    json('values.json', signal),
  ]);
  const units = decodeUnits(unitAsset);
  const values = new Map(
    decodeValues(valueAsset, units).map((row) => [row.id, row]),
  );
  return {
    units,
    values,
    unitsById: new Map(units.map((u) => [u.id, u])),
    unitsByRasterId: new Map(units.map((u) => [u.rasterId, u])),
  };
}

async function loadCountryRaster(signal?: AbortSignal) {
  const sample = getRuntimeQualityProfile().level === 'low' ? 2 : 1;
  const buffer = await asset('ids-country.png', signal);
  const ids = await decodeCountryPaddingRaster(buffer, sample);
  if (ids.width !== 4096 / sample || ids.height !== 2048 / sample)
    throw new Error('Invalid Reshaped Earth ID raster dimensions');
  return ids;
}

export async function loadReshapedData(
  metric: ReshapedMetricId,
  signal?: AbortSignal,
  previous?: ReshapedDataset,
): Promise<ReshapedDataset> {
  if (!('formatVersion' in manifest) || manifest.formatVersion !== 5)
    throw new Error('Reshaped Earth production assets have not been published');
  const graphicsUnavailable = typeof DecompressionStream === 'undefined';
  // All three inputs are pinned independently. Avoid a round trip between
  // metadata and graphics. Metric switches need only a new inverse field.
  const [metadata, ids, inverse] = await Promise.all([
    previous ?? loadMetadata(signal),
    graphicsUnavailable ? null : (previous?.ids ?? loadCountryRaster(signal)),
    graphicsUnavailable
      ? null
      : asset(`inverse-${metric}.bin`, signal).then((buffer) =>
          decodeInverse(buffer, { metric }),
        ),
  ]);
  return {
    ...metadata,
    ids,
    inverse,
    graphicsUnavailable,
    metric,
  };
}

/** Planar reference for verifying the streaming decoder’s low-quality sampling. */
export function displayIdRaster(
  raster: DecodedIdRaster,
  low: boolean,
): DecodedIdRaster {
  if (!low) return raster;
  const width = raster.width / 2,
    height = raster.height / 2;
  if (!Number.isInteger(width) || !Number.isInteger(height))
    throw new Error('Invalid Reshaped Earth low-resolution ID raster');
  const ids = new Uint32Array(width * height);
  const padding = raster.padding ? new Uint8Array(width * height) : undefined;
  const distance = raster.distance ? new Uint8Array(width * height) : undefined;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const source = (y * 2 + 1) * raster.width + x * 2 + 1;
      ids[y * width + x] = raster.ids[source]!;
      if (padding) padding[y * width + x] = raster.padding![source]!;
      if (distance)
        distance[y * width + x] = Math.round(raster.distance![source]! / 2);
    }
  return {
    width,
    height,
    ids,
    padding,
    distance,
    ...(distance
      ? { distanceCap: Math.round((raster.distanceCap ?? 255) / 2) }
      : {}),
  };
}
export function sampleReshapedPadding(
  raster: DecodedIdRaster | CountryRaster | null,
  latitude: number,
  longitude: number,
  metric: ReshapedMetricId,
): boolean {
  if (!raster) return false;
  return (
    (sampleReshapedLabel(raster, latitude, longitude).padding &
      (1 << RESHAPED_METRIC_BITS[metric])) !==
    0
  );
}
export function sampleReshapedId(
  raster: DecodedIdRaster | CountryRaster | null,
  latitude: number,
  longitude: number,
): number {
  return sampleReshapedLabel(raster, latitude, longitude).id;
}

export { sampleReshapedPatchLabel } from './patchSampling.mjs';
