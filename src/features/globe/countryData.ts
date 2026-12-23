import { geoBounds, geoContains } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import atlas from '../../data/generated/mundus-countries-110m.json';
import type { GeoPoint } from './geo';
import type { CountryRef } from './country';

export type { CountryRef } from './country';

export interface CountryFeatureProperties {
  countryId: string;
  name: string;
}

type CountryTopology = Topology<{
  countries: GeometryCollection<CountryFeatureProperties>;
}>;

export type CountryFeature = Feature<Geometry, CountryFeatureProperties>;

interface IndexedCountry {
  feature: CountryFeature;
  west: number;
  east: number;
  south: number;
  north: number;
}

export interface CountryDataset {
  countries: FeatureCollection<Geometry, CountryFeatureProperties>;
  findCountry: (point: GeoPoint) => CountryRef | null;
}

let cachedDataset: CountryDataset | undefined;

export const COUNTRY_TEXTURE_STYLE = {
  oceanColor: '#c7d2cd',
  landColor: '#ddd2b5',
  borderColor: 'rgba(67, 66, 58, 0.82)',
} as const;

export const COUNTRY_VECTOR_BORDER_COLOR = '#43423a';

export function getCountryDataset(): CountryDataset {
  const cached = cachedDataset;
  if (cached) return cached;

  const countries: FeatureCollection<Geometry, CountryFeatureProperties> = {
    type: 'FeatureCollection',
    features: [...countryFeaturesFromTopology(atlas)],
  };
  const index: IndexedCountry[] = countries.features.map((country) => {
    const [[west, south], [east, north]] = geoBounds(country);
    return { feature: country, west, east, south, north };
  });

  // A click and the independent keyboard/URL selection resolver can ask
  // about the same point in succession. Keep just that last result.
  let last: (GeoPoint & { result: CountryRef | null }) | undefined;

  const dataset: CountryDataset = {
    countries,
    findCountry: ({ latitude, longitude }) => {
      if (last && latitude === last.latitude && longitude === last.longitude)
        return last.result;
      const point: [number, number] = [longitude, latitude];
      const match = index.find(
        ({ feature, west, east, south, north }) =>
          latitude >= south &&
          latitude <= north &&
          // D3 encodes extents that cross the antimeridian with west > east.
          // Leave wrapped longitudes to geoContains, as before.
          (Math.abs(longitude) >= 180 ||
            (west > east
              ? longitude >= west || longitude <= east
              : longitude >= west && longitude <= east)) &&
          geoContains(feature, point),
      );
      const result = match ? match.feature.properties : null;
      last = { latitude, longitude, result };
      return result;
    },
  };

  cachedDataset = dataset;
  return cachedDataset;
}

/**
 * Reads a generated Mundus country topology; each unit already carries its
 * stable `countryId` (see scripts/build-mundus-countries.mjs).
 */
export function countryFeaturesFromTopology(
  countryTopology: unknown,
): readonly CountryFeature[] {
  const topology = countryTopology as CountryTopology;
  const raw = feature(
    topology,
    topology.objects.countries,
  ) as unknown as FeatureCollection<Geometry, CountryFeatureProperties>;
  return raw.features;
}
