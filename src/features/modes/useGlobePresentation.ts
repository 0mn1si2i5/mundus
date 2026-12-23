import { useMemo } from 'react';
import { useAppStore } from '../../state/appStore';
import { bordersCountryColors } from '../borders/bordersPalette';
import { COUNTRY_NAMES } from '../globe/countryNames';
import type { MapWordmarkLabel } from '../globe/mapWordmark';
import { greatCircleArcPoints } from '../isolation/isolationGeometry';
import { resolveLiteralNameWordmark } from '../names/literalNameWordmark';
import { getDisplaySurnameRecord } from '../surnames/surnameRecords';
import { resolveSurnameWordmark } from '../surnames/surnameWordmark';
import { LOBBY_GLOBE } from './globePresentation';
import type {
  GlobePresentation,
  IsolationGlobePresentation,
  ModePresentation,
} from './useModePresentation';

type Isolation = Extract<ModePresentation, { id: 'isolation' }>;

function useIsolationGlobe(
  mode: Isolation | null,
): IsolationGlobePresentation | null {
  const dataset = mode?.dataset.data;
  const metadata = mode?.field.metadata;
  const owners = mode?.field.frame?.ownerIds;
  // The set of sites changes with the dataset or committed field, not with
  // the pointer, selection or a pending level request.
  const focalPoints = useMemo(() => {
    if (metadata && owners) {
      return metadata.cities
        .filter((city) => owners.has(city.ownerIndex))
        .map((city) => city.centrePoint ?? city.point);
    }
    return (
      dataset?.focalIndices.map((index) => dataset.cities[index]!.point) ?? []
    );
  }, [dataset, metadata, owners]);
  const selection = mode?.selection;
  const city = selection && dataset?.cities[selection.cityIndex];
  const competitor =
    selection?.competitor && dataset?.cities[selection.competitor.index];
  // One sampled arc serves both the layer and the viewport diagnostics.
  const arc = useMemo(
    () =>
      city && competitor
        ? greatCircleArcPoints(city.point, competitor.point)
        : [],
    [city, competitor],
  );
  if (!mode) return null;
  const { alpha, view, field, fieldSelection } = mode;
  if (view === 'field') {
    const city =
      fieldSelection?.status === 'owned' ? fieldSelection.city : null;
    return {
      alpha,
      view,
      field,
      fieldSelection,
      focalPoints,
      city: city?.centrePoint ?? city?.point ?? null,
      competitor: null,
      radiusKm: null,
      cityId: city ? String(city.id) : '',
      competitorId: '',
      arc,
      arcStatus: 'none',
    };
  }
  if (!selection || !city) return null;
  return {
    alpha,
    view,
    field,
    fieldSelection: null,
    focalPoints,
    city: city.point,
    competitor: competitor?.point ?? null,
    radiusKm: selection.competitor?.distanceKm ?? null,
    cityId: city.id,
    competitorId: competitor?.id ?? '',
    arc,
    arcStatus: !competitor ? 'none' : arc.length > 1 ? 'drawn' : 'antipodal',
  };
}

/** Derive render inputs from the same snapshot that drives the result card.
 * No observation loads a second dataset or computes a second selection here. */
export function useGlobePresentation(
  mode: ModePresentation | null,
): GlobePresentation {
  const locale = useAppStore((state) => state.locale);
  const shape = useAppStore((state) => state.reshapedShape);
  const replayKey = useAppStore((state) => state.reshapedReplayKey);
  const isolation = useIsolationGlobe(mode?.id === 'isolation' ? mode : null);
  const reach = mode?.id === 'borders' ? mode.reach : null;
  const route = mode?.id === 'borders' ? mode.route : null;
  const borders = mode?.id === 'borders';
  const countryColors = useMemo(
    () => (borders ? bordersCountryColors(reach, route) : null),
    [borders, reach, route],
  );
  const surnames = mode?.id === 'surnames' ? mode.surnameData.data : null;
  const script = mode?.id === 'surnames' ? mode.surnameDisplayMode : null;
  const names = mode?.id === 'names' ? mode.data.data : null;
  const label = mode?.id === 'names' ? mode.label : null;
  const mapWordmarks = useMemo<readonly MapWordmarkLabel[]>(() => {
    if (surnames && script)
      return surnames.countries.flatMap((country) => {
        const record = getDisplaySurnameRecord(country);
        return record
          ? [
              {
                countryId: country.countryId,
                countryName: country.countryIso2,
                wordmark: resolveSurnameWordmark(record, script),
              },
            ]
          : [];
      });
    if (names && label)
      return names.records.map((record) => ({
        countryId: record.id,
        countryName: COUNTRY_NAMES[record.id]?.en ?? record.id,
        wordmark: resolveLiteralNameWordmark(record, label, locale),
      }));
    return LOBBY_GLOBE.mapWordmarks;
  }, [surnames, script, names, label, locale]);

  if (!mode) return LOBBY_GLOBE;
  switch (mode.id) {
    case 'antipodes':
      return {
        ...LOBBY_GLOBE,
        showAntipodes: true,
        antipodeRelation: mode.relation,
      };
    case 'sunline':
      return {
        ...LOBBY_GLOBE,
        sunline: { subsolarPoint: mode.sun.position.subsolarPoint },
      };
    case 'surnames':
      return {
        ...LOBBY_GLOBE,
        mapWordmarks,
        wordmarkKey: `surnames:${script}`,
      };
    case 'names':
      return {
        ...LOBBY_GLOBE,
        mapWordmarks,
        wordmarkKey: `names:${label}:${locale}`,
      };
    case 'borders':
      return { ...LOBBY_GLOBE, countryColors };
    case 'isolation':
      return { ...LOBBY_GLOBE, isolation };
    case 'reshaped':
      return {
        ...LOBBY_GLOBE,
        reshaped: { metric: mode.metric, shape, replayKey, data: mode.data },
      };
    case 'truesize':
      return { ...LOBBY_GLOBE, trueSize: mode.placement };
    case 'circle': {
      const dataset = mode.data.status === 'ready' ? mode.data.data : null;
      return {
        ...LOBBY_GLOBE,
        circle: {
          centre: mode.point,
          radiusKm: mode.selection?.radiusKm ?? null,
          displayDensity: dataset?.displayDensity ?? null,
          gridWidth: dataset?.width ?? 0,
          gridHeight: dataset?.height ?? 0,
        },
      };
    }
    case 'climate':
      return {
        ...LOBBY_GLOBE,
        climate: {
          dataset: mode.data.status === 'ready' ? mode.data.data : null,
          selectedValue: mode.twins?.sample?.value ?? null,
          latitude: mode.point.latitude,
        },
      };
    case 'crime':
      return LOBBY_GLOBE;
    default:
      return mode satisfies never;
  }
}
