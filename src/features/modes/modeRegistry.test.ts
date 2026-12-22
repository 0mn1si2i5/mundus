import { MODE_STATE_SCHEMAS } from './modeStateSchemas';
import { describe, expect, it } from 'vitest';
import {
  MODE_DEFINITIONS,
  MODE_ORDER,
  modeIndex,
  modesInTier,
} from './modeRegistry';

describe('mode registry', () => {
  it('defines a versioned contract for every compile-time mode', () => {
    expect(Object.keys(MODE_DEFINITIONS)).toEqual(MODE_ORDER);
    expect(
      Object.values(MODE_DEFINITIONS).every(
        (mode) => mode.version === 1 && mode.cameraPolicy === 'preserve',
      ),
    ).toBe(true);
  });

  it('provides one explicit product order with unique identifiers', () => {
    expect(MODE_ORDER.map(modeIndex)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(new Set(MODE_ORDER).size).toBe(MODE_ORDER.length);
  });

  it('defines complete Chinese title phrase units', () => {
    expect(MODE_DEFINITIONS.antipodes.titlePhrases.zh).toEqual([
      '地球',
      '另一端',
    ]);
    expect(MODE_DEFINITIONS.sunline.titlePhrases.zh).toEqual(['日照线']);
    expect(MODE_DEFINITIONS.surnames.titlePhrases.zh).toEqual(['姓氏观察']);
    expect(MODE_DEFINITIONS.isolation.titlePhrases.zh).toEqual([
      '城市',
      '邻近性',
    ]);
    for (const mode of Object.values(MODE_DEFINITIONS)) {
      expect(mode.titlePhrases.zh.join('')).toBe(mode.title.zh);
    }
  });

  it('offers Reshaped Earth as a primary observation and Sunline, True Size, Border Hop, People in a Circle, Literal Names, Climate Twins and Violent Crime Atlas under More', () => {
    expect(modesInTier('primary').map((mode) => mode.id)).toEqual([
      'antipodes',
      'surnames',
      'isolation',
      'reshaped',
    ]);
    expect(modesInTier('more').map((mode) => mode.id)).toEqual([
      'sunline',
      'truesize',
      'borders',
      'circle',
      'names',
      'climate',
      'crime',
    ]);
  });

  it('accepts only known country units as the carried True Size country', () => {
    const point = { latitude: 30, longitude: 120 };
    const schema = MODE_STATE_SCHEMAS.truesize;
    expect(schema.parse({ point, country: 'ne-304' })).toEqual({
      point,
      country: 'ne-304',
    });
    expect(schema.safeParse({ point, country: 'ne-999' }).success).toBe(false);
  });

  it('keeps Reshaped Earth state country-only while ignoring a legacy level', () => {
    const point = { latitude: 30, longitude: 120 };
    expect(
      MODE_STATE_SCHEMAS.reshaped.parse({
        point,
        metric: 'gdp',
        level: 'admin1',
      }),
    ).toEqual({ point, metric: 'gdp' });
  });

  it('gives every mode a bilingual question and summary', () => {
    for (const mode of Object.values(MODE_DEFINITIONS)) {
      for (const text of [mode.question, mode.summary]) {
        expect(text.zh.trim()).not.toBe('');
        expect(text.en.trim()).not.toBe('');
      }
    }
  });
});
