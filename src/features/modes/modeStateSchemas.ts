import { z } from 'zod';
import { SUNLINE_MAX_TIME_MS, SUNLINE_MIN_TIME_MS } from '../sunline/solar';
import { ALPHA_MAX, ALPHA_MIN } from '../isolation/isolationMetric';
import {
  CITY_REACH_DEFAULT,
  isCityReachLevel,
} from '../isolation/cityReachLevel';
import { isTrueSizeCountry } from '../truesize/trueSizeCountry';
import { isCircleRadius } from '../circle/circleRadius';

import type { ModeId } from './modeRegistry';

// Full validation contracts for tooling. The lobby needs only mode metadata.
const point = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const MODE_STATE_SCHEMAS = {
  antipodes: z.object({
    point,
  }),
  surnames: z.object({
    point,
  }),
  isolation: z.object({
    point,
    alpha: z.number().min(ALPHA_MIN).max(ALPHA_MAX),
    view: z.enum(['city', 'field']),
    reach: z.number().refine(isCityReachLevel).default(CITY_REACH_DEFAULT),
  }),
  reshaped: z.object({
    point,
    metric: z.enum(['population', 'gdp', 'co2', 'lights']),
  }),
  sunline: z.object({
    timeMs: z.number().int().min(SUNLINE_MIN_TIME_MS).max(SUNLINE_MAX_TIME_MS),
    clockMode: z.enum(['live', 'fixed']),
  }),
  truesize: z.object({
    point,
    country: z.string().refine(isTrueSizeCountry),
  }),
  borders: z.object({
    point,
    to: z.string().nullable(),
  }),
  circle: z.object({
    point,
    radiusKm: z.number().refine(isCircleRadius).nullable(),
  }),
  names: z.object({
    point,
    label: z.enum(['literal', 'local']),
  }),
  climate: z.object({
    point,
  }),
  crime: z.object({
    point,
    period: z.enum(['latest', '2022']).default('latest'),
    metric: z.enum(['homicide', 'us-violent']).default('homicide'),
  }),
} satisfies Record<ModeId, z.ZodType>;
