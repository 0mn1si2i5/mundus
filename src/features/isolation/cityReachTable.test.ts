import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ghslCountryNameZh,
  ghslCountryById,
  GHSL_COUNTRY_AREAS,
} from '../globe/countryNames';
import {
  encodeCityTable,
  expandCityTable,
  type CityTable,
} from './cityReachTable';
import type { CityReachCity } from './cityReachTypes';

const header = { referenceYear: 2025, universeMinPopulation: 100_000 };

function rows(): CityReachCity[] {
  return [
    {
      id: 6,
      ownerIndex: 1,
      name: { en: 'Victoria', zh: '维多利亚' },
      nameMatchType: 'exact',
      country: { en: 'Canada', zh: '加拿大' },
      population: 250_759.7761,
      point: { latitude: 48.4458997887983, longitude: -123.36035433881403 },
      centrePoint: { latitude: 48.45, longitude: -123.35 },
      threshold: 7.3544832938269655,
      parentId: 358,
      status: 'ok',
      mergedIntoId: null,
    },
    {
      id: 358,
      ownerIndex: 2,
      name: { en: 'Unnamed', zh: null },
      nameMatchType: 'none',
      country: { en: 'Guinea', zh: '几内亚' },
      population: 1_000_000,
      point: { latitude: -0.00001, longitude: 179.99999 },
      centrePoint: null,
      threshold: null,
      parentId: null,
      status: 'merged_at_resolution',
      mergedIntoId: 6,
    },
  ];
}

describe('columnar city table', () => {
  it('keeps all fields including both coordinates at full precision', () => {
    const table = encodeCityTable(header, rows(), GHSL_COUNTRY_AREAS);
    expect(table.countries).toEqual(['ne-124', 'ne-324']);
    const expanded = expandCityTable(
      JSON.parse(JSON.stringify(table)),
      ghslCountryById,
    );
    expect(expanded).toEqual({
      formatVersion: 2,
      ...header,
      cities: rows(),
    });
    expect(Object.is(expanded.cities[1]!.point.latitude, -0)).toBe(false);
  });

  it('takes Chinese country names from the reviewed table and rejects unknown countries', () => {
    const table = encodeCityTable(header, rows(), GHSL_COUNTRY_AREAS);
    table.countries[1] = 'Atlantis';
    expect(() => expandCityTable(table, ghslCountryById)).toThrow(/Atlantis/);
  });

  it('rejects short columns, unknown codes and owner order changes', () => {
    const short = encodeCityTable(header, rows(), GHSL_COUNTRY_AREAS);
    short.cities.threshold.pop();
    expect(() => expandCityTable(short, ghslCountryById)).toThrow(
      /column threshold/,
    );
    const unknown = encodeCityTable(header, rows(), GHSL_COUNTRY_AREAS);
    unknown.cities.status[0] = 99;
    expect(() => expandCityTable(unknown, ghslCountryById)).toThrow(/row 1/);
    const reordered = {
      ...encodeCityTable(header, rows(), GHSL_COUNTRY_AREAS),
      statuses: [],
    };
    expect(() => expandCityTable(reordered, ghslCountryById)).toThrow(
      /status codes/,
    );
    const swapped = rows().reverse();
    expect(() => encodeCityTable(header, swapped, GHSL_COUNTRY_AREAS)).toThrow(
      /owner index/,
    );
  });

  it('rejects wrong model years, unsafe integers, non-finite and out-of-range coordinates', () => {
    for (const mutate of [
      (table: CityTable) => {
        table.referenceYear = 2024;
      },
      (table: CityTable) => {
        table.universeMinPopulation = 0;
      },
      (table: CityTable) => {
        table.cities.id[0] = 2 ** 53;
      },
      (table: CityTable) => {
        table.cities.latitude[0] = NaN;
      },
      (table: CityTable) => {
        table.cities.longitude[0] = -181;
      },
      (table: CityTable) => {
        table.cities.centreLatitude[0] = 91;
      },
      (table: CityTable) => {
        table.cities.centreLongitude[0] = null;
      },
      (table: CityTable) => {
        table.cities.threshold[0] = Infinity;
      },
      (table: CityTable) => {
        table.cities.population[0] = 99_999;
      },
    ]) {
      const table = encodeCityTable(header, rows(), GHSL_COUNTRY_AREAS);
      mutate(table);
      expect(() => expandCityTable(table, ghslCountryById)).toThrow(
        /Invalid city table/,
      );
    }
  });

  it('reads the published table back to identical bytes', () => {
    const text = readFileSync(
      `${process.cwd()}/src/data/generated/city-reach.json`,
      'utf8',
    );
    const table = JSON.parse(text) as CityTable;
    const expanded = expandCityTable(table, ghslCountryById);
    expect(expanded.cities).toHaveLength(table.cities.id.length);
    for (const city of expanded.cities)
      expect(city.country.zh).toBe(ghslCountryNameZh(city.country.en));
    expect(
      `${JSON.stringify(encodeCityTable(expanded, expanded.cities, GHSL_COUNTRY_AREAS))}\n`,
    ).toBe(text);
  });
});
