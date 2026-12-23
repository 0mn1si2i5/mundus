import * as z from 'zod/mini';
import { SURNAME_NAME_FORMS } from './surnameNameForms';
import {
  getSurnameCoverageStatus,
  type SurnameDataset,
  type SurnameRecord,
} from './surnameRecords';
export * from './surnameRecords';

const localFormSchema = z.object({
  value: z.string().check(z.minLength(1)),
  script: z.nullable(z.string().check(z.minLength(1))),
});

const surnameRecordSchema = z.object({
  rank: z.nullable(z.int().check(z.positive())),
  observationKind: z._default(
    z.enum(['rank-one', 'source-listed', 'manual-observation']),
    'source-listed',
  ),
  localForms: z.array(localFormSchema),
  romanizedForms: z.array(z.string().check(z.minLength(1))),
  zhDisplay: z.nullable(z.string().check(z.minLength(1))),
  zhMethod: z.enum(['reviewed', 'source', 'missing']),
  count: z.nullable(z.number().check(z.nonnegative())),
  share: z.nullable(z.number().check(z.gte(0), z.lte(1))),
  statYear: z.nullable(z.int().check(z.gte(1900), z.lte(2100))),
});

const surnameDatasetSchema = z.object({
  schemaVersion: z.literal(1),
  sourceSnapshot: z.string().check(z.minLength(1)),
  sourceKind: z.literal('community'),
  sourceUrl: z.array(z.url()).check(z.minLength(1)),
  license: z.string().check(z.minLength(1)),
  coverageNote: z.string().check(z.minLength(1)),
  countries: z.record(
    z.string().check(z.minLength(1)),
    z.object({
      countryIso2: z.string().check(z.regex(/^[A-Z]{2}$/)),
      // An empty source list is intentional for a country with no auditable
      // country-specific observation. Such countries must remain unlabelled.
      sourceUrls: z.array(z.url()),
      records: z.array(surnameRecordSchema),
    }),
  ),
});

/** Key of a record in SURNAME_NAME_FORMS. */
export function surnameNameFormsKey(
  countryId: string,
  record: Pick<SurnameRecord, 'romanizedForms' | 'localForms'>,
): string {
  return `${countryId}|${record.romanizedForms[0] ?? record.localForms[0]?.value ?? ''}`;
}

/**
 * Applies Mundus's reviewed Chinese, local-script and corrected Latin forms
 * (see surnameNameForms.ts) on top of the community snapshot's record.
 */
export function applyReviewedNameForms(
  countryId: string,
  record: SurnameRecord,
): SurnameRecord {
  const forms = SURNAME_NAME_FORMS[surnameNameFormsKey(countryId, record)];
  if (!forms) return record;
  // A corrected Latin form replaces the snapshot's first spelling outright,
  // including where the same wrong spelling was copied as a local form.
  const replaced = forms.latin ? record.romanizedForms[0] : undefined;
  const sourceLocalForms = record.localForms.filter(
    (form) => form.value !== replaced,
  );
  const localForms = forms.local
    ? [
        { value: forms.local, script: forms.script ?? null },
        ...sourceLocalForms.filter((form) => form.value !== forms.local),
      ]
    : sourceLocalForms;
  const romanizedForms = forms.latin
    ? [
        forms.latin,
        ...record.romanizedForms
          .slice(1)
          .filter((form) => form !== forms.latin),
      ]
    : record.romanizedForms;
  return {
    ...record,
    localForms,
    romanizedForms,
    zhDisplay: forms.zh,
    zhMethod: 'reviewed',
  };
}

export function decodeSurnameDataset(input: unknown): SurnameDataset {
  const parsed = surnameDatasetSchema.parse(input);
  const countries = Object.entries(parsed.countries)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([countryId, country]) => ({
      countryId,
      countryIso2: country.countryIso2,
      sourceUrls: country.sourceUrls,
      records: country.records.map((record) =>
        applyReviewedNameForms(countryId, record),
      ),
      coverageStatus: getSurnameCoverageStatus(country),
    }));
  return {
    sourceSnapshot: parsed.sourceSnapshot,
    sourceKind: parsed.sourceKind,
    sourceUrl: parsed.sourceUrl,
    license: parsed.license,
    coverageNote: parsed.coverageNote,
    countries,
    countriesById: new Map(
      countries.map((country) => [country.countryId, country]),
    ),
  };
}
