import { COUNTRY_NAMES } from '../globe/countryNames';
import { LOW_DETAIL_COUNTRY_IDS } from '../globe/lowDetailCountryIds.mjs';

export const TRUE_SIZE_DEFAULT_COUNTRY = 'ne-304';

// Share the builder's reviewed 1:110m inventory without loading the topology.
// COUNTRY_NAMES also contains units with only a high-detail outline.
export const TRUE_SIZE_COUNTRY_IDS: ReadonlySet<string> = new Set(
  [...LOW_DETAIL_COUNTRY_IDS].filter((id) => Object.hasOwn(COUNTRY_NAMES, id)),
);

export function isTrueSizeCountry(value: string | null): value is string {
  return value !== null && TRUE_SIZE_COUNTRY_IDS.has(value);
}

export function parseTrueSizeCountryParam(value: string | null): string {
  return isTrueSizeCountry(value) ? value : TRUE_SIZE_DEFAULT_COUNTRY;
}
