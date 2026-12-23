import { geoBounds, geoContains, geoDistance, geoCentroid } from 'd3-geo';
import { Vector3 } from 'three';
import type { CountryFeature } from '../src/features/globe/countryData';
import {
  geoToVector3,
  vector3ToGeo,
  type GeoPoint,
} from '../src/features/globe/geo';
import {
  getSurnameWordmarkAngularFootprintDegrees,
  getSurnameWordmarkHeightRatio,
  getSurnameWordmarkWorldWidth,
  type SurnameWordmark,
} from '../src/features/surnames/surnameWordmark';
import type {
  SurnameLabelSlot,
  SurnameLabelSlotLayout,
} from '../src/features/globe/surnameLabelSlots';

// Wordmarks below this height/width ratio use the generated long envelope;
// at or above the square ratio they use the square envelope.
const LONG_WORDMARK_HEIGHT_RATIO = 0.42;
const SQUARE_WORDMARK_HEIGHT_RATIO = 0.82;

const DIRECTIONS: ReadonlyArray<{
  name: SurnameLabelSlot['oceanDirection'];
  latitude: number;
  longitude: number;
}> = [
  { name: 'south', latitude: -1, longitude: 0 },
  { name: 'east', latitude: 0, longitude: 1 },
  { name: 'west', latitude: 0, longitude: -1 },
  { name: 'north', latitude: 1, longitude: 0 },
  { name: 'none', latitude: 0, longitude: 0 },
];

const MIN_SEARCH_ANGULAR_DEGREES = 0.02;
// Search the actual wordmark envelope beyond the old country-card bound, but
// keep the center on the selected country. Its glyphs may still overflow into
// ocean, which is the useful peninsula/island case without drifting offshore.
const MAX_SEARCH_ANGULAR_DEGREES = 20;
const SEARCH_STEPS = 12;
const POLE_SAFE_COSINE = 0.12;
const POLE_SAFE_LONGITUDE_SPAN = Math.PI * 0.75;

type CountryBounds = readonly [[number, number], [number, number]];
const COUNTRY_BOUNDS_CACHE = new WeakMap<
  object,
  ReadonlyMap<string, CountryBounds>
>();

/**
 * Creates a small deterministic candidate set. The geometry build can use the
 * same function with 50m features; the runtime only receives the selected
 * compact candidate rather than raw country polygons.
 */
export function createSurnameLabelSlotCandidates(
  anchor: GeoPoint,
  clearanceDegrees: number,
  layout: SurnameLabelSlotLayout,
): readonly SurnameLabelSlot[] {
  const base = Math.max(0.45, Math.min(18, clearanceDegrees * 2.4));
  // Longitude is the only stable reading direction for a globe label. A
  // narrow country gets a smaller wordmark; rotating it makes the atlas
  // visually noisy and breaks the parallel rule.
  const rotations = [0];
  return rotations.flatMap((rotationDegrees) =>
    DIRECTIONS.map((direction) => ({
      layout,
      center: {
        latitude: clampLatitude(
          anchor.latitude + direction.latitude * base * 0.18,
        ),
        longitude: normalizeLongitude(
          anchor.longitude +
            (direction.longitude * base * 0.18) /
              Math.max(0.2, Math.cos((anchor.latitude * Math.PI) / 180)),
        ),
      },
      rotationDegrees,
      curvature: layout === 'arched' ? 0.24 : 0,
      maxAngularDegrees: base,
      oceanDirection: direction.name,
      countryScaleCap: Math.min(20, Math.max(0.35, base)),
    })),
  );
}

/**
 * A candidate's center stays on its own country while sampled glyph envelope
 * points must stay out of other country land. This permits island and
 * peninsula labels to read into ocean without drifting offshore.
 */
export function isSurnameLabelSlotAllowed(
  slot: SurnameLabelSlot,
  countryId: string,
  countries: readonly CountryFeature[],
  wordmarkOrAngular?: SurnameWordmark | number,
  angularDegrees?: number,
): boolean {
  const wordmark =
    typeof wordmarkOrAngular === 'object' ? wordmarkOrAngular : undefined;
  const radius =
    typeof wordmarkOrAngular === 'number'
      ? wordmarkOrAngular
      : (angularDegrees ??
        (wordmark
          ? getSurnameWordmarkAngularFootprintDegrees(
              getSurnameWordmarkWorldWidth(slot.maxAngularDegrees, wordmark),
              wordmark,
            )
          : slot.maxAngularDegrees));
  const samples = sampleSurnameLabelEnvelope(slot, radius, wordmark);
  const ownCountry = countries.find(
    (country) => country.properties.countryId === countryId,
  );
  if (
    ownCountry &&
    !geoContains(ownCountry, [slot.center.longitude, slot.center.latitude])
  ) {
    return false;
  }
  const possibleNeighbors = countriesNearSamples(countries, samples);
  if (
    possibleNeighbors.some(
      (country) =>
        country.properties.countryId !== countryId &&
        samples.some((point) =>
          geoContains(country, [point.longitude, point.latitude]),
        ),
    )
  ) {
    return false;
  }
  if (!ownCountry) return true;
  const ownSamples = samples.every((point) =>
    geoContains(ownCountry, [point.longitude, point.latitude]),
  );
  if (ownSamples) return true;
  return isAllowedIsolatedOverflow(
    slot,
    countryId,
    countries,
    radius,
    wordmark,
  );
}

function isAllowedIsolatedOverflow(
  slot: SurnameLabelSlot,
  countryId: string,
  countries: readonly CountryFeature[],
  radius: number,
  wordmark?: SurnameWordmark,
): boolean {
  if (!slot.isolatedOverflow) return false;
  const strict = getStrictSlotRadius(slot, wordmark);
  if (radius <= strict + 1e-6) return false;
  const equivalentRadius = slot.areaSteradians
    ? (Math.acos(
        Math.max(-1, Math.min(1, 1 - slot.areaSteradians / (2 * Math.PI))),
      ) *
        180) /
      Math.PI
    : strict / 1.6;
  const foreignClearance =
    slot.foreignClearance ??
    nearestForeignLandDegrees(slot, countryId, countries);
  const threshold = Math.max(
    strict * 2.5,
    strict + 0.75,
    strict + equivalentRadius * 0.9,
  );
  const cap = Math.min(
    strict + equivalentRadius * 0.8,
    foreignClearance * 0.75,
    Math.max(0.35, equivalentRadius * 2.8),
    20,
  );
  return foreignClearance >= threshold && radius <= cap + 1e-6;
}

function nearestForeignLandDegrees(
  slot: SurnameLabelSlot,
  countryId: string,
  countries: readonly CountryFeature[],
): number {
  const foreign = countries.filter(
    (country) => country.properties.countryId !== countryId,
  );
  if (foreign.length === 0) return Number.POSITIVE_INFINITY;
  const center: [number, number] = [
    slot.center.longitude,
    slot.center.latitude,
  ];
  let nearest = Number.POSITIVE_INFINITY;
  for (const country of foreign) {
    nearest = Math.min(nearest, geoDistance(center, geoCentroid(country)));
    const [[west, south], [east, north]] = geoBounds(country);
    for (const point of [
      [west, south],
      [west, north],
      [east, south],
      [east, north],
    ] as Array<[number, number]>) {
      nearest = Math.min(nearest, geoDistance(center, point));
    }
  }
  return (nearest * 180) / Math.PI;
}

function countriesNearSamples(
  countries: readonly CountryFeature[],
  samples: readonly GeoPoint[],
): readonly CountryFeature[] {
  if (countries.length === 0) return countries;
  const boundsById = getCountryBounds(countries);
  const latitudes = samples.map((point) => point.latitude);
  const longitudes = samples.map((point) => point.longitude);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  const crossesDateLine = east - west > 180;
  return countries.filter((country) => {
    const bounds = boundsById.get(country.properties.countryId);
    if (!bounds) return true;
    const [[countryWest, countrySouth], [countryEast, countryNorth]] = bounds;
    if (countryNorth < south || countrySouth > north) return false;
    if (crossesDateLine || countryEast - countryWest > 180) return true;
    return countryEast >= west && countryWest <= east;
  });
}

function getCountryBounds(
  countries: readonly CountryFeature[],
): ReadonlyMap<string, CountryBounds> {
  const cached = COUNTRY_BOUNDS_CACHE.get(countries);
  if (cached) return cached;
  const bounds = new Map<string, CountryBounds>();
  for (const country of countries) {
    bounds.set(country.properties.countryId, geoBounds(country));
  }
  COUNTRY_BOUNDS_CACHE.set(countries, bounds);
  return bounds;
}

export function sampleSurnameLabelEnvelope(
  slot: SurnameLabelSlot,
  angularDegrees = slot.maxAngularDegrees,
  wordmark?: SurnameWordmark,
  samples: readonly number[] = [-1, -0.5, 0, 0.5, 1],
): readonly GeoPoint[] {
  const radius = (Math.max(0.0001, angularDegrees) * Math.PI) / 180;
  const heightRatio = wordmark ? getSurnameWordmarkHeightRatio(wordmark) : 0.42;
  const halfWidth = radius / Math.sqrt(1 + heightRatio ** 2);
  const halfHeight = halfWidth * heightRatio;
  const angle = (slot.rotationDegrees * Math.PI) / 180;
  const center = geoToVector3(slot.center).normalize();
  const latitude = (slot.center.latitude * Math.PI) / 180;
  const longitude = (slot.center.longitude * Math.PI) / 180;
  const east = new Vector3(Math.cos(longitude), 0, -Math.sin(longitude));
  const north = new Vector3(
    -Math.sin(latitude) * Math.sin(longitude),
    Math.cos(latitude),
    -Math.sin(latitude) * Math.cos(longitude),
  );
  const rotatedEast = east
    .clone()
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(north, Math.sin(angle));
  const rotatedNorth = north
    .clone()
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(east, -Math.sin(angle));
  const followsLatitude = Math.abs(slot.rotationDegrees) < 1e-8;
  const points: GeoPoint[] = [];
  // Sample the full envelope, not only its six corner/edge points. A large
  // wordmark can cross a neighbouring polygon through its middle while all
  // six old probes remain outside it.
  for (const along of samples) {
    for (const across of samples) {
      if (followsLatitude) {
        const rowLatitude = Math.max(
          -Math.PI / 2 + 1e-5,
          Math.min(Math.PI / 2 - 1e-5, latitude + across * halfHeight),
        );
        const safeCosine = Math.max(
          Math.abs(Math.cos(rowLatitude)),
          POLE_SAFE_COSINE,
        );
        const longitudeOffset = Math.max(
          -POLE_SAFE_LONGITUDE_SPAN,
          Math.min(POLE_SAFE_LONGITUDE_SPAN, (along * halfWidth) / safeCosine),
        );
        points.push({
          latitude: (rowLatitude * 180) / Math.PI,
          longitude: normalizeLongitude(
            ((longitude + longitudeOffset) * 180) / Math.PI,
          ),
        });
        continue;
      }
      const tangent = rotatedEast
        .clone()
        .multiplyScalar(along * halfWidth)
        .addScaledVector(rotatedNorth, across * halfHeight);
      const tangentLength = tangent.length();
      const surface =
        tangentLength < 1e-8
          ? center.clone()
          : center
              .clone()
              .multiplyScalar(Math.cos(tangentLength))
              .addScaledVector(tangent.normalize(), Math.sin(tangentLength));
      points.push(vector3ToGeo(surface));
    }
  }
  return points;
}

function getStrictSlotRadius(
  slot: SurnameLabelSlot,
  wordmark?: SurnameWordmark,
): number {
  if (!wordmark) return slot.strictMaxAngularDegrees ?? slot.maxAngularDegrees;
  const heightRatio = getSurnameWordmarkHeightRatio(wordmark);
  if (heightRatio >= SQUARE_WORDMARK_HEIGHT_RATIO) {
    return (
      slot.strictSquareMax ??
      slot.strictMaxAngularDegrees ??
      slot.maxAngularDegrees
    );
  }
  if (heightRatio >= LONG_WORDMARK_HEIGHT_RATIO) {
    return (
      slot.strictMediumMax ??
      slot.strictMaxAngularDegrees ??
      slot.maxAngularDegrees
    );
  }
  return slot.strictMaxAngularDegrees ?? slot.maxAngularDegrees;
}

/**
 * Expands a candidate until its actual SVG envelope reaches neighbouring land.
 * The previous build used one conservative anchor clearance for every word;
 * that made wide countries render labels far below their available area. The
 * search is deterministic and bounded, for the offline compiler, while the
 * selected word receives the largest safe footprint for its own aspect ratio.
 */
export function maximizeSurnameLabelSlot(
  slot: SurnameLabelSlot,
  countryId: string,
  countries: readonly CountryFeature[],
  wordmark: SurnameWordmark,
): SurnameLabelSlot | null {
  const minimum = Math.min(
    MAX_SEARCH_ANGULAR_DEGREES,
    Math.max(MIN_SEARCH_ANGULAR_DEGREES, slot.maxAngularDegrees * 0.01),
  );
  const maximum = Math.min(
    MAX_SEARCH_ANGULAR_DEGREES,
    slot.countryScaleCap ?? MAX_SEARCH_ANGULAR_DEGREES,
  );
  const isAllowedAt = (angularDegrees: number) =>
    isSurnameLabelSlotAllowed(
      { ...slot, maxAngularDegrees: angularDegrees },
      countryId,
      countries,
      wordmark,
    );

  if (!isAllowedAt(minimum)) return null;
  if (isAllowedAt(maximum)) {
    return { ...slot, maxAngularDegrees: maximum, landSafe: true };
  }

  let low = minimum;
  let high = maximum;
  for (let step = 0; step < SEARCH_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (isAllowedAt(middle)) low = middle;
    else high = middle;
  }
  return { ...slot, maxAngularDegrees: low, landSafe: true };
}

function clampLatitude(value: number): number {
  return Math.max(-89.5, Math.min(89.5, value));
}

function normalizeLongitude(value: number): number {
  return ((((value + 180) % 360) + 360) % 360) - 180;
}
