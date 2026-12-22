import { useMemo } from 'react';
import { useReshapedDataset } from '../reshaped/useReshapedDataset';
import { useAppStore } from '../../state/appStore';
import type { GeoPoint } from '../globe/geo';
import type { CountryRef } from '../globe/countryData';
import {
  createAntipodeRelation,
  type AntipodeRelation,
} from '../antipodes/relation';
import { observeSun, solarEventsUtc, solarPosition } from '../sunline/solar';
import type { SunlineRenderState } from '../globe/GlobeScene';
import {
  useGeoNamesCityIndex,
  type GeoNamesCityLoadState,
} from '../antipodes/useGeoNamesCityIndex';
import {
  useSurnameDataset,
  type SurnameLoadState,
} from '../surnames/useSurnameDataset';
import type { MapWordmarkLabel } from '../globe/mapWordmark';
import {
  useLiteralNames,
  type LiteralNamesLoadState,
} from '../names/useLiteralNames';
import {
  DEFAULT_LITERAL_NAME_LABEL,
  type LiteralNameLabel,
} from '../names/literalNameWordmark';
import type { SurnameDisplayMode } from '../../state/urlState';
import { DEFAULT_SURNAME_DISPLAY_MODE } from '../../state/urlState';
import {
  useIsolationDataset,
  type IsolationLoadState,
} from '../isolation/useIsolationDataset';
import {
  computeIsolationSelection,
  type IsolationDataset,
} from '../isolation/isolationData';
import type { RecordHolder } from '../isolation/isolationMetric';
import type { IsolationView } from '../../state/urlState';
import type {
  ReshapedDataset,
  ReshapedPatchAtlas,
} from '../reshaped/reshapedData';
import { sampleReshapedLabel } from '../reshaped/labelSampling.mjs';
import { sampleReshapedPatchLabel } from '../reshaped/patchSampling.mjs';
import {
  RESHAPED_DEFAULT_METRIC,
  type ReshapedMetricId,
} from '../reshaped/metrics';
import {
  useCityReachField,
  type CityReachFieldState,
} from '../isolation/useCityReachField';
import { cityReachPointSelection } from '../isolation/cityReachData';
import type { CityReachPointSelection } from '../isolation/cityReachTypes';
import type { CityReachLevel } from '../isolation/cityReachLevel';
import {
  placeTrueSizeCountry,
  type TrueSizePlacement,
} from '../truesize/trueSize';
import {
  useLandBorders,
  type LandBordersLoadState,
} from '../borders/useLandBorders';
import {
  summarizeReach,
  type ReachSummary,
  type RouteResult,
} from '../borders/landBorders';
import {
  useCircleDataset,
  type CircleLoadState,
} from '../circle/useCircleDataset';
import {
  circleProfileAt,
  selectionFromProfile,
  type CircleSelection,
} from '../circle/circleSelection';
import {
  useClimateDataset,
  type ClimateLoadState,
} from '../climate/useClimateDataset';
import {
  findClimateTwins,
  type ClimateDataset,
  type ClimateTwins,
} from '../climate/climateMetrics';

export interface GlobePresentation {
  showAntipodes: boolean;
  trueSize: TrueSizePlacement | null;
  sunline: SunlineRenderState | null;
  antipodeRelation: AntipodeRelation | null;
  mapWordmarks: readonly MapWordmarkLabel[];
  /** Identifies the wordmark text source, so the label layer can reset. */
  wordmarkKey: string;
  isolation: IsolationGlobePresentation | null;
  reshaped: {
    metric: ReshapedMetricId;
    shape: 'true' | 'reshaped';
    data: ReshapedLoadState;
    replayKey: number;
  } | null;
  /** Per-unit land colours; `null` keeps the base land colour. */
  countryColors: ReadonlyMap<string, string> | null;
  circle: CircleGlobePresentation | null;
  climate: ClimateGlobePresentation | null;
}

export interface CircleGlobePresentation {
  centre: GeoPoint;
  radiusKm: number | null;
  displayDensity: Uint8Array | null;
  gridWidth: number;
  gridHeight: number;
}

export interface ClimateGlobePresentation {
  dataset: ClimateDataset | null;
  selectedValue: number | null;
  latitude: number;
}

export interface IsolationGlobePresentation {
  alpha: number;
  view: IsolationView;
  field: CityReachFieldState;
  fieldSelection: CityReachPointSelection | null;
  focalPoints: readonly GeoPoint[];
  city: GeoPoint | null;
  competitor: GeoPoint | null;
  radiusKm: number | null;
  cityId: string;
  competitorId: string;
  arc: readonly GeoPoint[];
  arcStatus: 'drawn' | 'none' | 'antipodal';
}

export interface ReshapedLoadState {
  status: 'idle' | 'loading' | 'error' | 'ready';
  data?: ReshapedDataset;
  retry: () => void;
  onPatchesReady?: (atlas: ReshapedPatchAtlas) => void;
}

export type AntipodeRelationLoadState = 'idle' | 'loading' | 'error' | 'ready';

export type ModePresentation =
  | { id: 'crime' }
  | {
      id: 'antipodes';
      selectedCountry: CountryRef | null;
      antipodeCountry: CountryRef | null;
      relation: AntipodeRelation;
      relationStatus: AntipodeRelationLoadState;
      cityIndex: GeoNamesCityLoadState;
    }
  | {
      id: 'sunline';
      point: GeoPoint;
      selectedCountry: CountryRef | null;
      sun: {
        position: ReturnType<typeof solarPosition>;
        observation: ReturnType<typeof observeSun>;
        events: ReturnType<typeof solarEventsUtc>;
      };
    }
  | {
      id: 'surnames';
      surnameDisplayMode: SurnameDisplayMode;
      selectedCountry: CountryRef | null;
      surnameData: SurnameLoadState;
    }
  | {
      id: 'isolation';
      alpha: number;
      view: IsolationView;
      reach: CityReachLevel;
      field: CityReachFieldState;
      fieldSelection: CityReachPointSelection | null;
      dataset: IsolationLoadState;
      selection: {
        cityIndex: number;
        distanceFromPointKm: number;
        competitor: RecordHolder | null;
        rank: { position: number; total: number } | null;
      } | null;
      ranking: readonly {
        city: IsolationDataset['cities'][number];
        distanceKm: number;
      }[];
    }
  | {
      id: 'reshaped';
      metric: ReshapedMetricId;
      point: GeoPoint;
      selectedCountry: CountryRef | null;
      data: ReshapedLoadState;
      selectedUnit: import('../reshaped/reshapedData').ReshapedUnit | null;
      selectedValue: import('../reshaped/reshapedData').ReshapedValueRow | null;
      ranking: readonly import('../reshaped/reshapedData').ReshapedValueRow[];
    }
  | {
      id: 'truesize';
      point: GeoPoint;
      selectedCountry: CountryRef | null;
      placement: TrueSizePlacement | null;
    }
  | {
      id: 'borders';
      selectedCountry: CountryRef | null;
      destination: string | null;
      data: LandBordersLoadState;
      reach: ReachSummary | null;
      route: RouteResult | null;
    }
  | {
      id: 'circle';
      point: GeoPoint;
      selectedCountry: CountryRef | null;
      radiusKm: number | null;
      data: CircleLoadState;
      selection: CircleSelection | null;
    }
  | {
      id: 'names';
      selectedCountry: CountryRef | null;
      label: LiteralNameLabel;
      data: LiteralNamesLoadState;
    }
  | {
      id: 'climate';
      point: GeoPoint;
      selectedCountry: CountryRef | null;
      data: ClimateLoadState;
      cities: GeoNamesCityLoadState;
      twins: ClimateTwins | null;
    };

/**
 * Returns the active-mode presentation, or `null` when the shell is in the
 * neutral lobby. Inactive-mode resources stay idle and inactive-mode
 * computations are skipped.
 */
export function useModePresentation(): ModePresentation | null {
  const activeMode = useAppStore((state) => state.activeMode);
  const point = useAppStore((state) => state.point);
  const selectedCountry = useAppStore((state) => state.selectedCountry);
  const antipodeCountry = useAppStore((state) => state.antipodeCountry);
  const sunlineTimeMs = useAppStore((state) => state.sunlineTimeMs);
  const surnameDisplayMode =
    useAppStore((state) => state.surnameDisplayMode) ??
    DEFAULT_SURNAME_DISPLAY_MODE;
  const cityIndex = useGeoNamesCityIndex(
    activeMode === 'antipodes' || activeMode === 'climate',
  );
  const surnameData = useSurnameDataset(activeMode === 'surnames');
  const literalNames = useLiteralNames(activeMode === 'names');
  const namesLabel =
    useAppStore((state) => state.namesLabel) ?? DEFAULT_LITERAL_NAME_LABEL;
  const isolationView = useAppStore((state) => state.isolationView);
  const isolationData = useIsolationDataset(
    activeMode === 'isolation' && isolationView === 'city',
  );
  const isolationAlpha = useAppStore((state) => state.isolationAlpha);
  const isolationReach = useAppStore((state) => state.isolationReach);
  const field = useCityReachField(
    isolationReach,
    activeMode === 'isolation' && isolationView === 'field',
  );
  const reshapedMetric = useAppStore(
    (state) => state.reshapedMetric ?? RESHAPED_DEFAULT_METRIC,
  );
  const reshapedLoad = useReshapedDataset(
    activeMode === 'reshaped',
    reshapedMetric,
  );
  const values = reshapedLoad.data?.values;
  const topTen = useMemo(
    () =>
      values
        ? [...values.values()]
            .filter((row) => row.worldShare[reshapedMetric] !== null)
            .sort(
              (a, b) =>
                b.worldShare[reshapedMetric]! - a.worldShare[reshapedMetric]!,
            )
            .slice(0, 10)
        : [],
    [values, reshapedMetric],
  );
  const selectedUnitId = useAppStore((state) => state.reshapedSelectedUnitId);
  const bordersDestination = useAppStore((state) => state.bordersDestination);
  const landBorders = useLandBorders(activeMode === 'borders');
  const borders = useBordersAnalysis(
    activeMode === 'borders',
    landBorders,
    selectedCountry?.countryId ?? null,
    bordersDestination,
  );
  const circleRadiusKm = useAppStore((state) => state.circleRadiusKm);
  const circleData = useCircleDataset(activeMode === 'circle');
  // The profile depends only on the place; slider ticks reuse it.
  const circleProfile = useMemo(
    () =>
      activeMode === 'circle' && circleData.status === 'ready'
        ? circleProfileAt(circleData.data, point)
        : null,
    [activeMode, circleData, point],
  );
  const circleSelection = useMemo(
    () =>
      circleProfile && circleData.status === 'ready'
        ? selectionFromProfile(circleData.data, circleProfile, circleRadiusKm)
        : null,
    [circleData, circleProfile, circleRadiusKm],
  );
  const climateData = useClimateDataset(activeMode === 'climate');
  const climateTwins = useMemo(
    () =>
      activeMode === 'climate' && climateData.status === 'ready'
        ? findClimateTwins(
            climateData.data,
            cityIndex.status === 'ready' ? cityIndex.data : [],
            point,
          )
        : null,
    [activeMode, cityIndex, climateData, point],
  );

  const relation = useMemo(
    () =>
      activeMode === 'antipodes'
        ? createAntipodeRelation(
            point,
            cityIndex.status === 'ready' ? cityIndex.data : undefined,
          )
        : null,
    [activeMode, cityIndex, point],
  );
  const utcDay = Math.floor(sunlineTimeMs / 86_400_000);
  const events = useMemo(
    () =>
      activeMode === 'sunline'
        ? solarEventsUtc(point, utcDay * 86_400_000)
        : null,
    [activeMode, point, utcDay],
  );
  const sun = useMemo(() => {
    if (activeMode !== 'sunline') return null;
    const position = solarPosition(sunlineTimeMs);
    return {
      position,
      observation: observeSun(point, sunlineTimeMs, position),
      events: events!,
    };
  }, [activeMode, events, point, sunlineTimeMs]);
  const isolation = useMemo(() => {
    if (activeMode !== 'isolation' || isolationData.status !== 'ready')
      return null;
    return computeIsolationSelection(point, isolationAlpha, isolationData.data);
  }, [activeMode, isolationAlpha, isolationData, point]);
  const trueSizeCountry = useAppStore((state) => state.trueSizeCountry);
  const trueSizePlacement = useMemo(
    () =>
      activeMode === 'truesize'
        ? placeTrueSizeCountry(trueSizeCountry, point)
        : null,
    [activeMode, point, trueSizeCountry],
  );
  const fieldSelection = useMemo(
    () =>
      field.metadata && field.frame
        ? cityReachPointSelection(point, field.metadata, field.frame)
        : null,
    [point, field.metadata, field.frame],
  );
  switch (activeMode) {
    case null:
      return null;
    case 'antipodes':
      return {
        id: activeMode,
        selectedCountry,
        antipodeCountry,
        // activeMode === 'antipodes' guarantees a non-null relation.
        relation: relation!,
        relationStatus: cityIndex.status,
        cityIndex,
      };
    case 'sunline':
      return {
        id: activeMode,
        point,
        selectedCountry,
        // activeMode === 'sunline' guarantees a non-null sun.
        sun: sun!,
      };
    case 'surnames':
      return {
        id: activeMode,
        selectedCountry,
        surnameData,
        surnameDisplayMode,
      };
    case 'isolation':
      return {
        id: activeMode,
        alpha: isolationAlpha,
        view: isolationView,
        reach: isolationReach,
        field,
        fieldSelection,
        dataset: isolationData,
        selection: isolation
          ? {
              cityIndex: isolation.cityIndex,
              distanceFromPointKm: isolation.distanceFromPointKm,
              competitor: isolation.competitor,
              rank: isolation.rank,
            }
          : null,
        ranking: isolation?.ranking ?? [],
      };
    case 'reshaped': {
      const dataset = reshapedLoad.data;
      const selectedId =
        sampleReshapedPatchLabel(
          dataset?.patchAtlas ?? null,
          point.latitude,
          point.longitude,
        )?.id ??
        sampleReshapedLabel(
          dataset?.ids ?? null,
          point.latitude,
          point.longitude,
        ).id;
      const rasterUnit = dataset?.unitsByRasterId.get(selectedId);
      const unit =
        selectedUnitId !== undefined
          ? selectedUnitId === null
            ? null
            : (dataset?.unitsById.get(selectedUnitId) ?? null)
          : (rasterUnit ??
            (selectedCountry
              ? dataset?.unitsById.get(selectedCountry.countryId)
              : null) ??
            null);
      const selectedValue = unit
        ? (dataset?.values.get(unit.id) ?? null)
        : null;
      const ranking =
        selectedValue && !topTen.some((row) => row.id === selectedValue.id)
          ? [...topTen, selectedValue]
          : topTen;
      return {
        id: activeMode,
        metric: reshapedMetric,
        point,
        selectedCountry,
        data: reshapedLoad,
        selectedUnit: unit,
        selectedValue,
        ranking,
      };
    }
    case 'truesize':
      return {
        id: activeMode,
        point,
        selectedCountry,
        placement: trueSizePlacement,
      };
    case 'borders':
      return {
        id: activeMode,
        selectedCountry,
        destination: bordersDestination,
        data: landBorders,
        reach: borders.reach,
        route: borders.route,
      };
    case 'circle':
      return {
        id: activeMode,
        point,
        selectedCountry,
        radiusKm: circleRadiusKm,
        data: circleData,
        selection: circleSelection,
      };
    case 'names':
      return {
        id: activeMode,
        selectedCountry,
        label: namesLabel,
        data: literalNames,
      };
    case 'crime':
      return { id: activeMode };
    case 'climate':
      return {
        id: activeMode,
        point,
        selectedCountry,
        data: climateData,
        cities: cityIndex,
        twins: climateTwins,
      };
    default:
      return assertNever(activeMode);
  }
}

function useBordersAnalysis(
  enabled: boolean,
  data: LandBordersLoadState,
  startId: string | null,
  destination: string | null,
): { reach: ReachSummary | null; route: RouteResult | null } {
  const graph = enabled && data.status === 'ready' ? data.data : null;
  const reach = useMemo(
    () => (graph && startId ? summarizeReach(graph, startId) : null),
    [graph, startId],
  );
  const route = useMemo(
    () => (reach && destination ? reach.routeTo(destination) : null),
    [reach, destination],
  );
  return { reach, route };
}

function assertNever(value: never): never {
  throw new Error(`Unhandled mode: ${String(value)}`);
}
