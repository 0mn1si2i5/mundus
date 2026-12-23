import * as z from 'zod/mini';
import { cityReachTextureBudget } from './cityReachPixels';
import { ghslCountryById } from '../globe/countryNames';
import {
  CITY_TABLE_FORMAT_VERSION,
  expandCityTable,
  hasReviewedCityName,
} from './cityReachTable';
import { CITY_REACH_DEFAULT, CITY_REACH_LEVELS } from './cityReachLevel';
import type {
  CityReachCity,
  CityReachManifest,
  CityReachMetadata,
} from './cityReachTypes';

const positiveInteger = z.int().check(z.positive());
export const assetSchema = z.object({
  path: z.string(),
  sha256: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
  rawBytes: positiveInteger,
  gzipBytes: positiveInteger,
});
const textureSchema = z.extend(assetSchema, {
  x: z.int().check(z.nonnegative()),
  y: z.int().check(z.nonnegative()),
  width: positiveInteger.check(z.lte(4096)),
  height: positiveInteger.check(z.lte(4096)),
});
const tierSchema = z.object({
  stride: positiveInteger,
  width: positiveInteger,
  height: positiveInteger,
  gpuBytes: positiveInteger,
  densityGpuBytes: positiveInteger,
  cpuOwnerBytes: positiveInteger,
  transitionGpuBytes: positiveInteger,
});
const qualityAssetsSchema = z.strictObject({
  low: z.array(textureSchema).check(z.minLength(1)),
});
const manifestSchema = z.object({
  id: z.literal('city-reach'),
  formatVersion: z.literal(1),
  defaultLevel: z.literal(CITY_REACH_DEFAULT),
  defaultQuality: z.literal('low'),
  universeMinPopulation: z.literal(100_000),
  recordCount: positiveInteger.check(z.lte(65534)),
  grid: z.object({
    width: positiveInteger,
    height: positiveInteger,
    west: z.number(),
    north: z.number().check(z.gte(-90), z.lte(90)),
    step: z.number().check(z.positive()),
    wrapLongitude: z.boolean(),
  }),
  levels: z.array(z.number()),
  cityAsset: z.extend(assetSchema, {
    formatVersion: z.literal(CITY_TABLE_FORMAT_VERSION),
  }),
  densityAsset: textureSchema,
  qualityTiers: z.strictObject({
    low: tierSchema,
  }),
  ownershipAssets: z.object({
    '0.25': qualityAssetsSchema,
    '0.5': qualityAssetsSchema,
    '1': qualityAssetsSchema,
    '2': qualityAssetsSchema,
    '4': qualityAssetsSchema,
    '8': qualityAssetsSchema,
    '16': qualityAssetsSchema,
  }),
  ownerEncoding: z.object({
    format: z.literal('RGB8: R + 256 * G; B = 0'),
    cityIndexOffset: z.literal(1),
    unreachable: z.literal(0),
    disputed: z.literal(65535),
  }),
  densityEncoding: z.object({
    format: z.literal('RGB8: R = log-density; G = B = 0'),
    missing: z.literal(255),
  }),
});

export function decodeCityReachMetadata(
  rawManifest: unknown,
  rawCities: unknown,
): CityReachMetadata {
  const parsed = manifestSchema.parse(rawManifest);
  if (JSON.stringify(parsed.levels) !== JSON.stringify(CITY_REACH_LEVELS))
    throw new Error('City reach levels differ from the supported model');
  const manifest = parsed as CityReachManifest;
  const { grid } = manifest;
  if (
    grid.north - grid.height * grid.step < -90 ||
    grid.width * grid.step > 360 + 1e-8 ||
    (grid.wrapLongitude && Math.abs(grid.width * grid.step - 360) > 1e-8)
  )
    throw new Error('Invalid city reach grid coverage');
  const asset = expandCityTable(rawCities, ghslCountryById);
  if (asset.cities.length !== manifest.recordCount)
    throw new Error('City reach record count mismatch');
  const cities: readonly CityReachCity[] = asset.cities;
  const byId = new Map<number, CityReachCity>();
  for (const [index, city] of cities.entries()) {
    if (city.ownerIndex !== index + 1 || byId.has(city.id))
      throw new Error('Invalid city reach city identity');
    if (!city.country.en.trim() || !city.country.zh?.trim())
      throw new Error('Missing city reach country display name');
    if (
      city.nameMatchType === 'none'
        ? city.name.zh !== null
        : !city.name.zh?.trim()
    )
      throw new Error('Invalid city reach name provenance');
    if (
      city.status === 'ok'
        ? city.threshold === null || city.parentId === null
        : city.threshold !== null || city.parentId !== null
    )
      throw new Error('Invalid city reach threshold state');
    if (
      city.status === 'merged_at_resolution'
        ? city.mergedIntoId === null
        : city.mergedIntoId !== null
    )
      throw new Error('Invalid city reach merge state');
    byId.set(city.id, city);
  }
  for (const city of cities) {
    if (city.parentId !== null) {
      const parent = byId.get(city.parentId);
      if (
        !parent ||
        parent.population <= city.population ||
        !hasReviewedCityName(parent)
      )
        throw new Error('Invalid or unreviewed city reach parent');
    }
    if (
      city.mergedIntoId !== null &&
      (!byId.has(city.mergedIntoId) || city.mergedIntoId === city.id)
    )
      throw new Error('Invalid city reach merged target');
    if (
      (city.status === 'root' || city.status === 'no_larger_reachable') &&
      !hasReviewedCityName(city)
    )
      throw new Error('Unreviewed city reach root');
  }
  for (const [quality, stride] of [['low', 4]] as const) {
    const tier = manifest.qualityTiers[quality];
    const budget = cityReachTextureBudget(tier.width * tier.height);
    if (
      tier.stride !== stride ||
      tier.width !== Math.ceil(grid.width / stride) ||
      tier.height !== Math.ceil(grid.height / stride) ||
      tier.gpuBytes !== budget.gpuBytes ||
      tier.densityGpuBytes !== budget.densityGpuBytes ||
      tier.cpuOwnerBytes !== budget.cpuOwnerBytes ||
      tier.transitionGpuBytes !== budget.transitionGpuBytes
    )
      throw new Error('Invalid city reach quality budget');
    const density = manifest.densityAsset;
    if (
      !/^public\/data\/city-reach\/[a-zA-Z0-9_.-]+\.png$/.test(density.path) ||
      density.x !== 0 ||
      density.y !== 0 ||
      density.width !== tier.width ||
      density.height !== tier.height
    )
      throw new Error('Invalid city reach shared density texture');
    for (const level of CITY_REACH_LEVELS) {
      const tiles = manifest.ownershipAssets[level][quality];
      let pixels = 0;
      for (const [index, tile] of tiles.entries()) {
        if (
          !/^public\/data\/city-reach\/[a-zA-Z0-9_.-]+\.png$/.test(tile.path) ||
          tile.x + tile.width > tier.width ||
          tile.y + tile.height > tier.height
        )
          throw new Error('Invalid city reach texture coverage or path');
        if (
          tiles
            .slice(0, index)
            .some(
              (other) =>
                tile.x < other.x + other.width &&
                tile.x + tile.width > other.x &&
                tile.y < other.y + other.height &&
                tile.y + tile.height > other.y,
            )
        )
          throw new Error('Overlapping city reach textures');
        pixels += tile.width * tile.height;
      }
      if (pixels !== tier.width * tier.height)
        throw new Error('Incomplete city reach textures');
    }
  }
  return {
    manifest,
    cities,
    byId,
    inspectableCities: cities.filter(hasReviewedCityName),
  };
}
