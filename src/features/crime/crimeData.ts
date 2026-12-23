import { geoBounds, geoContains } from 'd3-geo';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { countryFeaturesFromTopology } from '../globe/countryData';
import type { GeoPoint } from '../globe/geo';
import { useAppStore } from '../../state/appStore';

export type Metric = 'homicide' | 'us-violent';
type XY = [number, number];
export type Rings = XY[][];
interface Footprint {
  bounds: [number, number, number, number];
  polygons: Rings[];
}
interface Observation {
  rate: number | null;
  victims?: number;
  cases?: number;
  population?: number;
  source?: string;
}
interface DatedObservation extends Observation {
  year?: number;
  baseline?: Observation;
}
export interface Region extends Footprint, DatedObservation {
  id: string;
  name: string;
  nameZh?: string;
  cityNames?: string[];
  level: string;
  point: XY;
}
interface Summary {
  file: string;
  units: number;
  withRate: number;
  baselineWithRate: number;
  firstYear: number;
  lastYear: number;
  levels: string[];
  source: string;
}
interface NationalObservation {
  rate: number | null;
  nationalSource?: string;
  nationalReporter?: string;
  nationalMethod?: 'adjusted' | 'estimated';
}
export interface Country extends NationalObservation {
  year?: number;
  baseline: NationalObservation;
  iso: string | null;
  point: XY;
  homicide?: Summary;
  'us-violent'?: Summary;
}
export interface World {
  year: number;
  window: { start: number; end: number; center: number };
  locator: { transform: unknown; geometries: [string, string, unknown][] };
  islands: (Footprint & { country: string })[];
  disputed: { north: number; step: number; spans: Record<string, number[]> };
  countries: Record<string, Country>;
  nationalSources: Record<
    string,
    { zh: string; en: string; url: string; license: string }
  >;
  palette: string[];
  missingColor: string;
  scales: Record<Metric, number[]>;
}
interface Source {
  label: string;
  url: string;
  license: string;
  boundaryUrl?: string;
  populationUrl?: string;
  licenseUrl?: string;
  shortEn?: string;
  shortZh?: string;
  noteEn?: string;
  noteZh?: string;
}
interface Pack {
  source: Source;
  sources?: Record<string, Source>;
  stateReferences?: Record<string, DatedObservation & { name: string }>;
  rows: Region[];
  tiles?: Record<string, string>;
  tileDegrees?: number;
}

export const asset = (file: string) =>
  import.meta.env.BASE_URL + 'data/crime/' + file;
type Resource<T> =
  { status: 'pending' } | { status: 'ready'; value: T } | { status: 'error' };
const pending = { status: 'pending' } as const;
const resources = new Map<string, Resource<unknown>>();
const listeners = new Set<() => void>();
const inFlight = new Set<string>();
const subscribe = (callback: () => void) => {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
};
function notify() {
  for (const listener of listeners) listener();
}

async function json<T>(file: string): Promise<T> {
  const response = await fetch(asset(file));
  if (!response.ok) throw new Error('Unable to load ' + file);
  return response.json() as Promise<T>;
}

async function loadWorld() {
  const [world, coastlines] = await Promise.all([
    json<World>('world.json'),
    fetch(asset('coastlines.bin')).then(async (response) => {
      if (!response.ok || !response.body)
        throw new Error('Unable to load coastlines');
      const bytes = await new Response(
        response.body.pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer();
      return new Uint8Array(bytes);
    }),
  ]);
  // Variable-length zigzag integers store the original TopoJSON arc deltas.
  let offset = 0;
  function nextInteger() {
    let value = 0,
      factor = 1;
    while (offset < coastlines.length) {
      const byte = coastlines[offset++]!;
      value += (byte & 127) * factor;
      if (byte < 128) return value;
      factor *= 128;
    }
    throw new Error('Incomplete coastline index');
  }
  const lengths = Array.from({ length: nextInteger() }, () => nextInteger());
  const points = lengths.reduce((a, b) => a + b, 0);
  const lowBytes = offset;
  offset += 2 * points;
  function readAxis(axis: number) {
    const values = new Int32Array(points);
    for (let i = 0; i < points; i++) {
      const encoded =
        coastlines[lowBytes + axis * points + i]! + nextInteger() * 256;
      values[i] = encoded % 2 ? -(encoded + 1) / 2 : encoded / 2;
    }
    return values;
  }
  const xs = readAxis(0),
    ys = readAxis(1);
  if (offset !== coastlines.length)
    throw new Error('Inconsistent coastline index');
  let index = 0;
  const arcs = lengths.map((length) =>
    Array.from({ length }, () => {
      const i = index++;
      return [xs[i], ys[i]];
    }),
  );
  const geometries = world.locator.geometries.map(
    ([countryId, type, arcs]) => ({ type, arcs, properties: { countryId } }),
  );
  const topology = {
    type: 'Topology',
    transform: world.locator.transform,
    arcs,
    objects: { countries: { type: 'GeometryCollection', geometries } },
  };
  const units = countryFeaturesFromTopology(topology).map((feature) => ({
    feature,
    extent: geoBounds(feature),
  }));
  return { world, units };
}
type Atlas = Awaited<ReturnType<typeof loadWorld>>;

function useDataset<T>(
  key: string | null,
  loader: (key: string) => Promise<T>,
) {
  const result = useSyncExternalStore(
    subscribe,
    () => ((key && resources.get(key)) || pending) as Resource<T>,
  );
  useEffect(() => {
    if (!key || resources.has(key) || inFlight.has(key)) return;
    inFlight.add(key);
    void loader(key)
      .then(
        (value) => {
          // Geometry for countries the reader has left can be fetched again from the HTTP cache.
          if (key !== 'world' && resources.size >= 7) {
            const oldest = [...resources.keys()].find((k) => k !== 'world');
            if (oldest) resources.delete(oldest);
          }
          resources.set(key, { status: 'ready', value });
        },
        () => resources.set(key, { status: 'error' }),
      )
      .finally(() => {
        inFlight.delete(key);
        notify();
      });
  }, [key, loader, result]);
  return {
    result,
    retry: () => {
      if (key) {
        resources.delete(key);
        notify();
      }
    },
  };
}
const fetchPack = (file: string) => json<Pack>(file);

const fetchTile = (file: string) => json<Record<string, Rings[]>>(file);

function inRing(x: number, y: number, ring: XY[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i]!;
    const [c, d] = ring[j]!;
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
export function findRegion<T extends Footprint>(rows: T[], point: GeoPoint) {
  const { latitude: y, longitude: x } = point;
  return (
    rows.find((row) => {
      const [west, south, east, north] = row.bounds;
      return (
        x >= west &&
        x <= east &&
        y >= south &&
        y <= north &&
        row.polygons.some(
          (rings) =>
            inRing(x, y, rings[0]!) &&
            !rings.slice(1).some((hole) => inRing(x, y, hole)),
        )
      );
    }) ?? null
  );
}
function countryAt(atlas: Atlas, point: GeoPoint) {
  const x = point.longitude,
    y = point.latitude;
  return (
    atlas.units.find(
      ({ feature, extent: [[w, s], [e, n]] }) =>
        y >= s &&
        y <= n &&
        (w <= e ? x >= w && x <= e : x >= w || x <= e) &&
        geoContains(feature, [x, y]),
    )?.feature.properties.countryId ??
    findRegion(atlas.world.islands, point)?.country ??
    null
  );
}
function fixedCountry(country: Country): Country {
  const base = country.baseline;
  return {
    ...country,
    rate: base.rate,
    nationalSource: base.nationalSource,
    nationalReporter: base.nationalReporter,
    nationalMethod: base.nationalMethod,
    year: base.rate === null ? undefined : 2022,
    homicide: country.homicide && {
      ...country.homicide,
      withRate: country.homicide.baselineWithRate,
    },
    'us-violent': country['us-violent'] && {
      ...country['us-violent'],
      withRate: country['us-violent'].baselineWithRate,
    },
  };
}
function fixedRegion<T extends DatedObservation>(row: T): T {
  const found = row.baseline;
  return found
    ? {
        ...row,
        rate: found.rate,
        year: found.rate === null ? undefined : 2022,
        population: found.population,
        victims: found.victims,
        cases: found.cases,
        source: found.source,
      }
    : row;
}

export function useCrimeSelection() {
  const period = useAppStore((s) => s.crimePeriod);
  const requestedMetric = useAppStore((s) => s.crimeMetric);
  const point = useAppStore((s) => s.point);
  const atlas = useDataset('world', loadWorld);
  const content = atlas.result.status === 'ready' ? atlas.result.value : null;
  const id = useMemo(
    () => (content ? countryAt(content, point) : null),
    [content, point],
  );
  const dispute = content?.world.disputed;
  const spans =
    dispute?.spans[Math.floor((dispute.north - point.latitude) / dispute.step)];
  const col = dispute ? Math.floor((point.longitude + 180) / dispute.step) : 0;
  const disputed =
    spans?.some(
      (start, i) => i % 2 === 0 && col >= start && col < spans[i + 1]!,
    ) ?? false;
  const world = useMemo(() => {
    if (!content || period === 'latest') return content?.world ?? null;
    return {
      ...content.world,
      countries: Object.fromEntries(
        Object.entries(content.world.countries).map(([key, c]) => [
          key,
          fixedCountry(c),
        ]),
      ),
    };
  }, [content, period]);
  const country = id && world ? (world.countries[id] ?? null) : null;
  const metric = country?.iso === 'USA' ? requestedMetric : 'homicide';
  useEffect(() => {
    if (
      content &&
      requestedMetric !== metric &&
      useAppStore.getState().crimeMetric !== metric
    )
      useAppStore.getState().setCrimeMetric(metric, undefined, true);
  }, [content, requestedMetric, metric]);
  const summary = country?.[metric] ?? null;
  const pack = useDataset(summary?.file ?? null, fetchPack);
  const raw = pack.result.status === 'ready' ? pack.result.value : null;
  const data = useMemo(
    () =>
      raw && period === '2022'
        ? { ...raw, rows: raw.rows.map(fixedRegion) }
        : raw,
    [raw, period],
  );
  const step = data?.tileDegrees;
  const tileName = step
    ? data?.tiles?.[
        Math.floor((point.longitude + 180) / step) +
          '-' +
          Math.floor((point.latitude + 90) / step)
      ]
    : undefined;
  const tile = useDataset(tileName ?? null, fetchTile);
  const geometryRows = useMemo(() => {
    if (!data) return [];
    if (!data.tiles) return data.rows;
    if (tile.result.status !== 'ready') return [];
    const geometry = tile.result.value;
    return data.rows
      .filter((r) => Object.hasOwn(geometry, r.id))
      .map((r) => ({ ...r, polygons: geometry[r.id]! }));
  }, [data, tile.result]);
  const region = useMemo(
    () => findRegion(geometryRows, point),
    [geometryRows, point],
  );
  const state =
    region?.id !== '11001' && region
      ? data?.stateReferences?.[region.id.slice(0, 2)]
      : undefined;
  return {
    stateReference: state && (period === '2022' ? fixedRegion(state) : state),
    metric,
    point,
    disputed,
    world,
    period,
    geometry:
      content?.units.find((u) => u.feature.properties.countryId === id)?.feature
        .geometry ?? null,
    id,
    country,
    summary,
    pack: data,
    geometryRows,
    region,
    worldStatus: atlas.result.status,
    packStatus: tileName ? tile.result.status : pack.result.status,
    retryWorld: atlas.retry,
    retryPack: tileName ? tile.retry : pack.retry,
  };
}
