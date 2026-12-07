import { z } from 'zod';
import {
  normalizeLongitude,
  type GeoPoint,
} from '../features/antipodes/geography';
import { type ModeId } from '../features/modes/modeRegistry';
import {
  clampSunlineTime,
  formatSunlineTime,
  parseSunlineTime,
} from '../features/sunline/solar';
import {
  ALPHA_DEFAULT,
  parseAlphaParam,
} from '../features/isolation/isolationMetric';
import {
  RESHAPED_DEFAULT_METRIC,
  isReshapedMetric,
  type ReshapedMetricId,
} from '../features/reshaped/metrics';
import {
  CITY_REACH_DEFAULT,
  parseCityReachParam,
  type CityReachLevel,
} from '../features/isolation/cityReachLevel';
import {
  TRUE_SIZE_DEFAULT_COUNTRY,
  parseTrueSizeCountryParam,
} from '../features/truesize/trueSize';
import { COUNTRY_NAMES } from '../features/globe/countryNames';
import { parseCircleRadiusParam } from '../features/circle/circleRadius';
import {
  DEFAULT_LITERAL_NAME_LABEL,
  type LiteralNameLabel,
} from '../features/names/literalNameWordmark';

export const DEFAULT_POINT: GeoPoint = {
  latitude: 31.2304,
  longitude: 121.4737,
};

/**
 * The V1 fallback mode. A legacy or unversioned URL that carries mode state
 * resolves to Other Side; this constant is not the V2 lobby default.
 */
export const DEFAULT_MODE: ModeId = 'antipodes';
export type SurnameDisplayMode = 'local' | 'latin' | 'chinese';
export const DEFAULT_SURNAME_DISPLAY_MODE: SurnameDisplayMode = 'local';
export type IsolationView = 'city' | 'field';
export const DEFAULT_ISOLATION_VIEW: IsolationView = 'city';
export type SunlineClockMode = 'live' | 'fixed';

export interface ShareableState {
  /** `null` represents the neutral exhibit lobby. */
  activeMode: ModeId | null;
  point: GeoPoint;
  sunlineTimeMs: number;
  sunlineClockMode: SunlineClockMode;
  surnameDisplayMode: SurnameDisplayMode;
  isolationAlpha: number;
  isolationView: IsolationView;
  reshapedMetric?: ReshapedMetricId;
  isolationReach: CityReachLevel;
  /** True Size: the carried country unit id. */
  trueSizeCountry?: string;
  /** Border Hop destination unit id; `null` shows reach from the start. */
  bordersDestination?: string | null;
  /** People in a Circle: a chosen radius in km; `null` is the half circle. */
  circleRadiusKm?: number | null;
  crimePeriod?: 'latest' | '2022';
  crimeMetric?: 'homicide' | 'us-violent';
  namesLabel?: LiteralNameLabel;
}

export type NavigationNotice = 'unknown-mode' | 'retired-mode';

const modeSchema = z.enum([
  'antipodes',
  'sunline',
  'surnames',
  'isolation',
  'reshaped',
  'truesize',
  'borders',
  'circle',
  'names',
  'climate',
  'crime',
]);
/** Observations that once shipped; their links open the lobby with a notice. */
const RETIRED_MODES: ReadonlySet<string> = new Set(['development']);
const surnameDisplayModeSchema = z.enum(['local', 'latin', 'chinese']);
const coordinateSchema = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/)
  .transform((value) => value.split(',').map(Number) as [number, number])
  .refine(
    ([latitude, longitude]) =>
      Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180,
  );

/** A valid explicitly shared point, never the parser's default selection. */
export function sharedPointFocus(search: string): GeoPoint | null {
  const state = parseUrlState(search);
  if (
    !['truesize', 'circle', 'climate', 'crime', 'reshaped'].includes(
      state.activeMode ?? '',
    )
  )
    return null;
  const coordinate = coordinateSchema.safeParse(
    new URLSearchParams(search).get('point'),
  );
  return coordinate.success ? state.point : null;
}

const LEGACY_STATE_KEYS = [
  'mode',
  'point',
  'indicator',
  'year',
  'time',
] as const;

export function parseUrlState(
  search: string,
  nowMs = Date.now(),
): ShareableState {
  const params = new URLSearchParams(search);
  const version = params.get('v');
  const isV2 = version === '2';
  const isV1 = version === '1';
  const modeRaw = params.get('mode');
  const mode = modeSchema.safeParse(modeRaw);
  const hasLegacyState = LEGACY_STATE_KEYS.some((key) => params.has(key));

  let activeMode: ModeId | null;
  if (modeRaw !== null && RETIRED_MODES.has(modeRaw)) {
    activeMode = null;
  } else if (isV2) {
    activeMode = mode.success ? mode.data : null;
  } else if (isV1 || hasLegacyState) {
    activeMode = mode.success ? mode.data : DEFAULT_MODE;
  } else {
    activeMode = null;
  }

  const coordinate = coordinateSchema.safeParse(params.get('point'));
  const parsedSunlineTime = params.get('time');
  const surnameDisplayMode = surnameDisplayModeSchema.safeParse(
    params.get('surname'),
  );
  const sunlineTimeMs =
    activeMode === 'sunline' && parsedSunlineTime
      ? parseSunlineTime(parsedSunlineTime)
      : null;
  const isolationAlpha =
    activeMode === 'isolation'
      ? parseAlphaParam(params.get('alpha'))
      : ALPHA_DEFAULT;
  const isolationView =
    activeMode === 'isolation' && params.get('view') === 'field'
      ? 'field'
      : DEFAULT_ISOLATION_VIEW;
  const rawReshapedMetric = params.get('metric');
  const reshapedMetric =
    activeMode === 'reshaped' && isReshapedMetric(rawReshapedMetric)
      ? rawReshapedMetric
      : RESHAPED_DEFAULT_METRIC;
  const isolationReach =
    activeMode === 'isolation' && isolationView === 'field'
      ? parseCityReachParam(params.get('reach'))
      : CITY_REACH_DEFAULT;
  const rawDestination = params.get('to');
  const bordersDestination =
    rawDestination !== null && Object.hasOwn(COUNTRY_NAMES, rawDestination)
      ? rawDestination
      : null;
  const namesLabel: LiteralNameLabel =
    params.get('label') === 'local' ? 'local' : DEFAULT_LITERAL_NAME_LABEL;

  return {
    activeMode,
    point: coordinate.success
      ? {
          latitude: coordinate.data[0],
          longitude: normalizeLongitude(coordinate.data[1]),
        }
      : DEFAULT_POINT,
    sunlineTimeMs: sunlineTimeMs ?? clampSunlineTime(nowMs),
    sunlineClockMode: sunlineTimeMs === null ? 'live' : 'fixed',
    surnameDisplayMode: surnameDisplayMode.success
      ? surnameDisplayMode.data
      : DEFAULT_SURNAME_DISPLAY_MODE,
    isolationAlpha,
    isolationView,
    ...(activeMode === 'reshaped' ? { reshapedMetric } : {}),
    isolationReach,
    ...(activeMode === 'truesize'
      ? { trueSizeCountry: parseTrueSizeCountryParam(params.get('country')) }
      : {}),
    ...(activeMode === 'borders' ? { bordersDestination } : {}),
    ...(activeMode === 'circle'
      ? { circleRadiusKm: parseCircleRadiusParam(params.get('radius')) }
      : {}),
    ...(activeMode === 'crime'
      ? {
          crimePeriod:
            params.get('period') === '2022'
              ? ('2022' as const)
              : ('latest' as const),
          crimeMetric:
            params.get('metric') === 'us-violent'
              ? ('us-violent' as const)
              : ('homicide' as const),
        }
      : {}),
    ...(activeMode === 'names' ? { namesLabel } : {}),
  };
}

export function parseNavigationNotice(search: string): NavigationNotice | null {
  const params = new URLSearchParams(search);
  const modeRaw = params.get('mode');
  if (modeRaw === null) return null;
  if (RETIRED_MODES.has(modeRaw)) return 'retired-mode';
  if (params.get('v') !== '2') return null;
  if (modeSchema.safeParse(modeRaw).success) return null;
  return 'unknown-mode';
}

export function serializeUrlState(state: ShareableState): string {
  const params = new URLSearchParams();
  const hasPoint =
    state.point.latitude !== DEFAULT_POINT.latitude ||
    state.point.longitude !== DEFAULT_POINT.longitude;

  if (state.activeMode === null) {
    if (hasPoint) {
      params.set('point', formatPoint(state.point));
      params.set('v', '2');
    }
  } else {
    params.set('mode', state.activeMode);
    if (hasPoint) params.set('point', formatPoint(state.point));
    if (state.activeMode === 'sunline' && state.sunlineClockMode === 'fixed') {
      params.set('time', formatSunlineTime(state.sunlineTimeMs));
    }
    if (
      state.activeMode === 'surnames' &&
      (state.surnameDisplayMode ?? DEFAULT_SURNAME_DISPLAY_MODE) !==
        DEFAULT_SURNAME_DISPLAY_MODE
    ) {
      params.set(
        'surname',
        state.surnameDisplayMode ?? DEFAULT_SURNAME_DISPLAY_MODE,
      );
    }
    if (
      state.activeMode === 'isolation' &&
      state.isolationAlpha !== ALPHA_DEFAULT
    ) {
      params.set('alpha', state.isolationAlpha.toFixed(2));
    }
    if (
      state.activeMode === 'isolation' &&
      state.isolationView !== DEFAULT_ISOLATION_VIEW
    ) {
      params.set('view', state.isolationView);
    }
    if (state.activeMode === 'crime' && state.crimePeriod === '2022')
      params.set('period', '2022');
    if (state.activeMode === 'crime' && state.crimeMetric === 'us-violent') {
      params.set('metric', 'us-violent');
    }
    if (state.activeMode === 'reshaped') {
      if (
        (state.reshapedMetric ?? RESHAPED_DEFAULT_METRIC) !==
        RESHAPED_DEFAULT_METRIC
      ) {
        params.set('metric', state.reshapedMetric ?? RESHAPED_DEFAULT_METRIC);
      }
    }
    if (
      state.activeMode === 'isolation' &&
      state.isolationView === 'field' &&
      state.isolationReach !== CITY_REACH_DEFAULT
    ) {
      params.set('reach', String(state.isolationReach));
    }
    if (
      state.activeMode === 'truesize' &&
      (state.trueSizeCountry ?? TRUE_SIZE_DEFAULT_COUNTRY) !==
        TRUE_SIZE_DEFAULT_COUNTRY
    ) {
      params.set('country', state.trueSizeCountry ?? TRUE_SIZE_DEFAULT_COUNTRY);
    }
    if (state.activeMode === 'borders' && state.bordersDestination) {
      params.set('to', state.bordersDestination);
    }
    if (
      state.activeMode === 'circle' &&
      state.circleRadiusKm !== null &&
      state.circleRadiusKm !== undefined
    ) {
      params.set('radius', String(state.circleRadiusKm));
    }
    if (
      state.activeMode === 'names' &&
      (state.namesLabel ?? DEFAULT_LITERAL_NAME_LABEL) !==
        DEFAULT_LITERAL_NAME_LABEL
    ) {
      params.set('label', state.namesLabel ?? DEFAULT_LITERAL_NAME_LABEL);
    }
    params.set('v', '2');
  }

  const query = params.toString();
  return query ? `?${query}` : '';
}

export function sameUrlPoint(left: GeoPoint, right: GeoPoint): boolean {
  // URL parsing canonicalizes the rounded date-line longitude to -180.
  const longitudeKey = (point: GeoPoint) =>
    formatCoordinate(
      normalizeLongitude(Number(formatCoordinate(point.longitude))),
    );
  return (
    formatCoordinate(left.latitude) === formatCoordinate(right.latitude) &&
    longitudeKey(left) === longitudeKey(right)
  );
}

function formatPoint(point: GeoPoint): string {
  return `${formatCoordinate(point.latitude)},${formatCoordinate(point.longitude)}`;
}

function formatCoordinate(value: number): string {
  return Number(value.toFixed(4)).toString();
}
