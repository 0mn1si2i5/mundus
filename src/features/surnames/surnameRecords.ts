export interface SurnameLocalForm {
  value: string;
  script: string | null;
}

export interface SurnameRecord {
  rank: number | null;
  observationKind?: 'rank-one' | 'source-listed' | 'manual-observation';
  localForms: readonly SurnameLocalForm[];
  romanizedForms: readonly string[];
  zhDisplay: string | null;
  zhMethod: 'reviewed' | 'source' | 'missing';
  count: number | null;
  share: number | null;
  statYear: number | null;
}

export interface SurnameCountry {
  countryId: string;
  countryIso2: string;
  sourceUrls: readonly string[];
  records: readonly SurnameRecord[];
  coverageStatus:
    'rank-one' | 'source-listed' | 'manual-observation' | 'no-source';
}

export interface SurnameDataset {
  sourceSnapshot: string;
  sourceKind: 'community';
  sourceUrl: readonly string[];
  license: string;
  coverageNote: string;
  countries: readonly SurnameCountry[];
  countriesById: ReadonlyMap<string, SurnameCountry>;
}

export function getSurnameCoverageStatus(
  country: Pick<SurnameCountry, 'records'> | undefined,
): SurnameCountry['coverageStatus'] {
  if (!country?.records.length) return 'no-source';
  return country.records.some((record) => record.rank === 1)
    ? 'rank-one'
    : country.records.every(
          (record) => record.observationKind === 'manual-observation',
        )
      ? 'manual-observation'
      : 'source-listed';
}

/** Only an explicit numeric rank can support the map's "most common" claim. */
export function getRankOneSurnameRecord(
  country: SurnameCountry | undefined,
): SurnameRecord | null {
  return getRankOneSurnameRecords(country)[0] ?? null;
}

/** Keeps tied or independently sourced rank-one records available to the UI. */
export function getRankOneSurnameRecords(
  country: SurnameCountry | undefined,
): readonly SurnameRecord[] {
  return country?.records.filter((record) => record.rank === 1) ?? [];
}

/** Returns the strongest source-backed map observation, including an explicitly unranked list. */
export function getDisplaySurnameRecord(
  country: SurnameCountry | undefined,
): SurnameRecord | null {
  return getRankOneSurnameRecord(country) ?? country?.records[0] ?? null;
}
