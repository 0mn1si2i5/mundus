import { create } from 'zustand';
import type { Locale } from '../i18n/messages';
import type { ModeId } from '../features/modes/modeRegistry';
import type { CountryRef } from '../features/globe/country';
import { antipodeOf, type GeoPoint } from '../features/antipodes/geography';
import {
  parseNavigationNotice,
  parseUrlState,
  sharedPointFocus,
  DEFAULT_SURNAME_DISPLAY_MODE,
  type NavigationNotice,
  type SurnameDisplayMode,
  type IsolationView,
} from './urlState';
import type { SunlineClockMode } from './urlState';
import {
  clampSunlineTime,
  SUNLINE_MAX_TIME_MS,
} from '../features/sunline/solar';
import { playbackTime, type SunlineSample } from '../features/sunline/playback';
import { clampAlpha } from '../features/isolation/isolationMetric';
import type { ReshapedMetricId } from '../features/reshaped/metrics';
import { RESHAPED_DEFAULT_METRIC } from '../features/reshaped/metrics';
import {
  TRUE_SIZE_DEFAULT_COUNTRY,
  isTrueSizeCountry,
} from '../features/truesize/trueSizeCountry';
import {
  CITY_REACH_DEFAULT,
  isCityReachLevel,
  type CityReachLevel,
} from '../features/isolation/cityReachLevel';
import { isCircleRadius } from '../features/circle/circleRadius';
import {
  DEFAULT_LITERAL_NAME_LABEL,
  type LiteralNameLabel,
} from '../features/names/literalNameWordmark';

export type ReshapedMorphState = 'pending' | 'animating' | 'settled';

export interface CameraFocusIntent {
  side: 'origin' | 'antipode' | 'free' | 'major-city';
  target: GeoPoint | null;
  /** One-time navigation request; may wait for the cartogram mapping. */
  source?: 'shared';
}

interface AppState {
  locale: Locale;
  activeMode: ModeId | null;
  navigationNotice: NavigationNotice | null;
  point: GeoPoint;
  sunlineTimeMs: number;
  sunlineClockMode: SunlineClockMode;
  sunlinePlaying: boolean;
  sunlineSample: SunlineSample;
  surnameDisplayMode: SurnameDisplayMode;
  isolationAlpha: number;
  isolationView: IsolationView;
  reshapedMetric: ReshapedMetricId;
  reshapedShape: 'true' | 'reshaped';
  reshapedReplayKey: number;
  reshapedSelectedUnitId: string | null | undefined;
  /** pending: the requested cartogram has not been drawn yet. */
  reshapedMorphState: ReshapedMorphState;
  reshapedGraphicsUnavailable: boolean;
  replayReshaped: () => void;
  setReshapedSelectedUnitId: (id: string | null | undefined) => void;
  setReshapedMorphState: (state: ReshapedMorphState) => void;
  setReshapedGraphicsUnavailable: (unavailable: boolean) => void;
  isolationReach: CityReachLevel;
  trueSizeCountry: string;
  bordersDestination: string | null;
  setBordersDestination: (countryId: string | null) => void;
  /** Moves the start and the destination in one history entry. */
  selectBordersTrip: (point: GeoPoint, destination: string | null) => void;
  circleRadiusKm: number | null;
  setCircleRadiusKm: (value: number | null) => void;
  /** Moves the circle and returns it to the half circle in one history entry. */
  selectCircleHalfAt: (point: GeoPoint) => void;
  crimeMetric: 'homicide' | 'us-violent';
  crimeMetricLocationReset: boolean;
  crimePeriod: 'latest' | '2022';
  setCrimePeriod: (crimePeriod: 'latest' | '2022') => void;
  setCrimeMetric: (
    value: 'homicide' | 'us-violent',
    point?: GeoPoint,
    locationReset?: boolean,
  ) => void;
  namesLabel: LiteralNameLabel;
  selectedCountry: CountryRef | null;
  antipodeCountry: CountryRef | null;
  hoveredCountry: CountryRef | null;
  cameraFocusIntent: CameraFocusIntent;
  hasInteracted: boolean;
  hasMeaningfulInteraction: boolean;
  selectMode: (mode: ModeId) => void;
  exitMode: () => void;
  dismissNavigationNotice: () => void;
  selectPoint: (point: GeoPoint) => void;
  selectSunlineTime: (timestampMs: number) => void;
  advanceSunlineTime: (now: number) => void;
  syncSunlineLiveTime: (timestampMs?: number) => void;
  setSunlinePlaying: (playing: boolean) => void;
  returnSunlineToLive: (timestampMs?: number) => void;
  setSurnameDisplayMode: (
    mode: import('./urlState').SurnameDisplayMode,
  ) => void;
  setIsolationAlpha: (value: number) => void;
  setIsolationView: (view: IsolationView) => void;
  setReshapedMetric: (metric: ReshapedMetricId) => void;
  setReshapedShape: (shape: 'true' | 'reshaped') => void;
  setIsolationReach: (value: number) => void;
  setTrueSizeCountry: (countryId: string) => void;
  setNamesLabel: (label: LiteralNameLabel) => void;
  setLocale: (locale: Locale) => void;
  setSelectedCountry: (country: CountryRef | null) => void;
  setAntipodeCountry: (country: CountryRef | null) => void;
  setHoveredCountry: (country: CountryRef | null) => void;
  toggleAntipodeFocus: () => void;
  requestCameraFocus: (point: GeoPoint) => void;
  clearCameraTarget: (completedTarget?: GeoPoint) => void;
  setCameraFocusFree: () => void;
  markInteraction: () => void;
  markMeaningfulInteraction: () => void;
}

function preferredLocale(): Locale {
  if (typeof navigator === 'undefined') return 'zh';
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

const initialSearch =
  typeof window === 'undefined' ? '' : window.location.search;
const initialUrlState = parseUrlState(initialSearch);
const initialFocus = sharedPointFocus(initialSearch);

export const useAppStore = create<AppState>((set) => ({
  locale: preferredLocale(),
  ...initialUrlState,
  reshapedMetric: initialUrlState.reshapedMetric ?? RESHAPED_DEFAULT_METRIC,
  trueSizeCountry: initialUrlState.trueSizeCountry ?? TRUE_SIZE_DEFAULT_COUNTRY,
  surnameDisplayMode:
    initialUrlState.surnameDisplayMode ?? DEFAULT_SURNAME_DISPLAY_MODE,
  isolationAlpha: initialUrlState.isolationAlpha,
  bordersDestination: initialUrlState.bordersDestination ?? null,
  circleRadiusKm: initialUrlState.circleRadiusKm ?? null,
  crimePeriod: initialUrlState.crimePeriod ?? 'latest',
  setCrimePeriod: (crimePeriod) => set({ crimePeriod }),
  crimeMetric: initialUrlState.crimeMetric ?? 'homicide',
  crimeMetricLocationReset: false,
  setCrimeMetric: (crimeMetric, point, locationReset = false) =>
    set({
      crimeMetric,
      crimeMetricLocationReset: locationReset,
      ...(point
        ? {
            point,
            cameraFocusIntent: { side: 'origin' as const, target: point },
            hasInteracted: true,
            hasMeaningfulInteraction: true,
          }
        : {}),
    }),
  namesLabel: initialUrlState.namesLabel ?? DEFAULT_LITERAL_NAME_LABEL,
  navigationNotice: parseNavigationNotice(initialSearch),
  selectedCountry: null,
  antipodeCountry: null,
  hoveredCountry: null,
  cameraFocusIntent: {
    side: 'origin',
    target: initialFocus,
    ...(initialFocus ? { source: 'shared' as const } : {}),
  },
  hasInteracted: Boolean(initialFocus),
  hasMeaningfulInteraction: false,
  sunlinePlaying: false,
  sunlineSample: { timeMs: initialUrlState.sunlineTimeMs, sampledAt: 0 },
  selectMode: (activeMode) =>
    set(() => {
      return {
        activeMode,
        hoveredCountry: null,
        cameraFocusIntent: { side: 'free', target: null },
        sunlinePlaying: false,
      };
    }),
  exitMode: () =>
    set((state) => ({
      activeMode: null,
      ...(state.cameraFocusIntent.source === 'shared'
        ? { cameraFocusIntent: { side: 'free' as const, target: null } }
        : {}),
      hoveredCountry: null,
      sunlinePlaying: false,
    })),
  dismissNavigationNotice: () => set({ navigationNotice: null }),
  selectPoint: (point) =>
    set({
      point,
      reshapedSelectedUnitId: undefined,
      cameraFocusIntent: { side: 'origin', target: point },
      hasInteracted: true,
      hasMeaningfulInteraction: true,
    }),
  selectSunlineTime: (sunlineTimeMs) =>
    set({
      sunlineTimeMs: clampSunlineTime(sunlineTimeMs),
      sunlineClockMode: 'fixed',
      sunlinePlaying: false,
    }),
  advanceSunlineTime: (now) =>
    set((state) => {
      if (!state.sunlinePlaying) return state;
      const timeMs = playbackTime(state.sunlineSample, now);
      return {
        sunlineSample: { timeMs, sampledAt: now },
        sunlineTimeMs: clampSunlineTime(timeMs),
        sunlinePlaying: timeMs < SUNLINE_MAX_TIME_MS,
      };
    }),
  syncSunlineLiveTime: (timestampMs = Date.now()) =>
    set((state) => {
      if (state.sunlineClockMode !== 'live') return state;
      const sunlineTimeMs = clampSunlineTime(timestampMs);
      return state.sunlineTimeMs === sunlineTimeMs ? state : { sunlineTimeMs };
    }),
  setSunlinePlaying: (playing) =>
    set((state) => {
      if (state.sunlinePlaying === playing) return state;
      const now = performance.now();
      if (!playing)
        return {
          sunlinePlaying: false,
          sunlineTimeMs: clampSunlineTime(
            playbackTime(state.sunlineSample, now),
          ),
        };
      return {
        sunlinePlaying: state.sunlineTimeMs < SUNLINE_MAX_TIME_MS,
        sunlineSample: { timeMs: state.sunlineTimeMs, sampledAt: now },
        sunlineClockMode: 'fixed',
      };
    }),
  setSurnameDisplayMode: (surnameDisplayMode) => set({ surnameDisplayMode }),
  setNamesLabel: (namesLabel) => set({ namesLabel }),
  setIsolationAlpha: (value) => set({ isolationAlpha: clampAlpha(value) }),
  setIsolationView: (isolationView) => set({ isolationView }),
  reshapedShape: 'reshaped',
  reshapedReplayKey: 0,
  reshapedSelectedUnitId: undefined,
  reshapedMorphState: 'pending',
  reshapedGraphicsUnavailable: false,
  replayReshaped: () =>
    set((state) => ({
      reshapedShape: 'reshaped',
      reshapedReplayKey: state.reshapedReplayKey + 1,
    })),
  setReshapedSelectedUnitId: (reshapedSelectedUnitId) =>
    set({ reshapedSelectedUnitId }),
  setReshapedMorphState: (reshapedMorphState) => set({ reshapedMorphState }),
  setReshapedGraphicsUnavailable: (reshapedGraphicsUnavailable) =>
    set({ reshapedGraphicsUnavailable }),
  setReshapedMetric: (reshapedMetric) => set({ reshapedMetric }),
  setBordersDestination: (bordersDestination) => set({ bordersDestination }),
  selectBordersTrip: (point, bordersDestination) =>
    set({
      point,
      bordersDestination,
      reshapedSelectedUnitId: undefined,
      cameraFocusIntent: { side: 'origin', target: point },
      hasInteracted: true,
      hasMeaningfulInteraction: true,
    }),
  setReshapedShape: (reshapedShape) => set({ reshapedShape }),
  setIsolationReach: (value) =>
    set({
      isolationReach: isCityReachLevel(value) ? value : CITY_REACH_DEFAULT,
    }),
  setTrueSizeCountry: (countryId) =>
    set((state) =>
      isTrueSizeCountry(countryId) && countryId !== state.trueSizeCountry
        ? { trueSizeCountry: countryId }
        : state,
    ),
  setCircleRadiusKm: (value) =>
    set({ circleRadiusKm: isCircleRadius(value) ? value : null }),
  selectCircleHalfAt: (point) =>
    set({
      point,
      circleRadiusKm: null,
      reshapedSelectedUnitId: undefined,
      cameraFocusIntent: { side: 'origin', target: point },
      hasInteracted: true,
      hasMeaningfulInteraction: true,
    }),
  returnSunlineToLive: (timestampMs = Date.now()) =>
    set({
      sunlineTimeMs: clampSunlineTime(timestampMs),
      sunlineClockMode: 'live',
      sunlinePlaying: false,
    }),
  setLocale: (locale) => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    set({ locale });
  },
  setSelectedCountry: (selectedCountry) =>
    set((state) =>
      state.selectedCountry?.countryId === selectedCountry?.countryId
        ? state
        : { selectedCountry },
    ),
  setAntipodeCountry: (antipodeCountry) =>
    set((state) =>
      state.antipodeCountry?.countryId === antipodeCountry?.countryId
        ? state
        : { antipodeCountry },
    ),
  setHoveredCountry: (hoveredCountry) =>
    set((state) =>
      state.hoveredCountry?.countryId === hoveredCountry?.countryId
        ? state
        : { hoveredCountry },
    ),
  toggleAntipodeFocus: () =>
    set((state) => {
      const side =
        state.cameraFocusIntent.side === 'antipode' ? 'origin' : 'antipode';
      return {
        cameraFocusIntent: {
          side,
          target: side === 'origin' ? state.point : antipodeOf(state.point),
        },
        hasInteracted: true,
      };
    }),
  requestCameraFocus: (target) =>
    set({
      cameraFocusIntent: { side: 'major-city', target },
      hasInteracted: true,
    }),
  clearCameraTarget: (completedTarget) =>
    set((state) => {
      const current = state.cameraFocusIntent.target;
      if (
        completedTarget &&
        current &&
        (current.latitude !== completedTarget.latitude ||
          current.longitude !== completedTarget.longitude)
      ) {
        return state;
      }
      return {
        cameraFocusIntent: { ...state.cameraFocusIntent, target: null },
      };
    }),
  setCameraFocusFree: () =>
    set({ cameraFocusIntent: { side: 'free', target: null } }),
  markInteraction: () => set({ hasInteracted: true }),
  markMeaningfulInteraction: () =>
    set((state) => ({
      hasInteracted: true,
      hasMeaningfulInteraction: true,
      ...(state.cameraFocusIntent.source === 'shared'
        ? { cameraFocusIntent: { side: 'free' as const, target: null } }
        : {}),
    })),
}));
