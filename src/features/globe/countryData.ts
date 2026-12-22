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
    const [[, south], [, north]] = geoBounds(country);
    return { feature: country, south, north };
  });

  const dataset: CountryDataset = {
    countries,
    findCountry: ({ latitude, longitude }) => {
      const match = index.find(
        ({ feature: candidate, south, north }) =>
          latitude >= south &&
          latitude <= north &&
          geoContains(candidate, [longitude, latitude]),
      );
      return match
        ? {
            countryId: match.feature.properties.countryId,
            name: match.feature.properties.name,
          }
        : null;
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
