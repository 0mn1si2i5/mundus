import { geoDistance, geoContains } from 'd3-geo';
import type { CountryFeature } from './countryData';
import type { GeoPoint } from './geo';
import type { SurnameWordmark } from '../surnames/surnameWordmark';
import generatedWordmarks from '../../data/generated/wordmark-layouts.json' with { type: 'json' };
import generatedSlots from '../../data/generated/wordmark-slots.json' with { type: 'json' };

export type SurnameLabelSlotLayout = 'straight' | 'arched';

export interface SurnameLabelSlot {
  layout: SurnameLabelSlotLayout;
  center: GeoPoint;
  rotationDegrees: number;
  curvature: number;
  maxAngularDegrees: number;
  mediumMax?: number;
  squareMax?: number;
  strictMaxAngularDegrees?: number;
  strictMediumMax?: number;
  strictSquareMax?: number;
  oceanDirection: 'north' | 'east' | 'south' | 'west' | 'none';
  landSafe?: boolean;
  countryScaleCap?: number;
  neighborSafe?: number;
  mediumNeighborSafe?: number;
  squareNeighborSafe?: number;
  foreignClearance?: number;
  isolatedOverflow?: boolean;
  localClearance?: number;
  areaSteradians?: number;
}

type Position = readonly [
  latitude: number,
  longitude: number,
  rotation: number,
  ocean: SurnameLabelSlot['oceanDirection'],
];
type CountrySlots = readonly [
  countryScaleCap: number,
  areaSteradians: number,
  positions: readonly (Position | null)[],
];
const GENERATED_SLOTS = generatedSlots.slots as unknown as Record<
  string,
  CountrySlots
>;

/**
 * Slots are generated against Natural Earth 50m land. The phone-class 110m
 * globe omits many small island countries, so a wordmark there is drawn only
 * when its centre sits on that country's rendered land; otherwise it would
 * float over empty ocean. Such countries keep their side-panel record.
 */
export function isSurnameLabelSlotOnRenderedLand(
  slot: Pick<SurnameLabelSlot, 'center'>,
  countryId: string,
  vectorDetail: '110m' | '50m',
  renderedCountries: ReadonlyMap<string, CountryFeature>,
): boolean {
  if (vectorDetail === '50m') return true;
  const country = renderedCountries.get(countryId);
  return country
    ? geoContains(country, [slot.center.longitude, slot.center.latitude])
    : false;
}

export function chooseSurnameLabelSlot(
  countryId: string,
  anchor: { point: GeoPoint; clearanceDegrees: number },
  wordmark: SurnameWordmark,
  _countries: readonly CountryFeature[],
): SurnameLabelSlot | null {
  void _countries; // Retained for callers; layout never examines polygons.
  const candidatePool = getSurnameLabelCandidatePool(countryId, wordmark);
  return chooseLargestSurnameLabelSlot(candidatePool, anchor.point);
}

/** Chooses a bounded precomputed alternative after screen-space occlusion. */
export function chooseAlternativeSurnameLabelSlot(
  countryId: string,
  anchor: { point: GeoPoint; clearanceDegrees: number },
  wordmark: SurnameWordmark,
  _countries: readonly CountryFeature[],
  current: SurnameLabelSlot,
): SurnameLabelSlot | null {
  void _countries;
  const currentKey = surnameLabelSlotKey(current);
  return chooseLargestSurnameLabelSlot(
    getSurnameLabelCandidatePool(countryId, wordmark).filter(
      (candidate) => surnameLabelSlotKey(candidate) !== currentKey,
    ),
    anchor.point,
  );
}

function getSurnameLabelCandidatePool(
  countryId: string,
  wordmark: SurnameWordmark,
): readonly SurnameLabelSlot[] {
  const layouts = generatedWordmarks.layouts as Record<
    string,
    readonly (readonly number[])[]
  >;

  const pool = GENERATED_SLOTS[countryId];
  if (!pool || wordmark.layout !== 'straight') return [];
  const [countryScaleCap, areaSteradians, positions] = pool;
  const candidates: SurnameLabelSlot[] = [];
  for (const [index, radius] of layouts[
    `${countryId}:${wordmark.layout}:${wordmark.value}`
  ] ?? []) {
    if (index === undefined || radius === undefined || radius <= 0) continue;
    const position = positions[index];
    if (!position) continue;
    const [latitude, longitude, rotationDegrees, oceanDirection] = position;
    candidates.push({
      layout: 'straight',
      curvature: 0,
      landSafe: true,
      center: { latitude, longitude },
      rotationDegrees,
      oceanDirection,
      countryScaleCap,
      areaSteradians,
      maxAngularDegrees: radius,
    });
  }
  return candidates;
}

// Horizontal is the cartographic default; a rotated slot must make this
// particular wordmark materially larger before it replaces the parallel.
const ROTATED_WORDMARK_GAIN = 1.15;

// A label belongs near its country's visual centre unless that costs a lot
// of size. Must equal CENTRALITY_WEIGHT in scripts/build-surname-label-slots.mjs,
// which generates centred candidates with the same score.
const CENTRALITY_WEIGHT = 0.4;

/**
 * Wordmark radius discounted by distance from the country's label anchor, as
 * a fraction of the country's scale. A slot at the anchor keeps its size; one
 * a whole country-scale away counts 40% smaller.
 */
export function scoreSurnameLabelSlot(
  slot: SurnameLabelSlot,
  anchor: GeoPoint | null,
): number {
  if (!anchor || !slot.countryScaleCap) return slot.maxAngularDegrees;
  const distanceDegrees =
    (geoDistance(
      [slot.center.longitude, slot.center.latitude],
      [anchor.longitude, anchor.latitude],
    ) *
      180) /
    Math.PI;
  return (
    slot.maxAngularDegrees *
    (1 -
      CENTRALITY_WEIGHT * Math.min(1, distanceDegrees / slot.countryScaleCap))
  );
}

function chooseLargestSurnameLabelSlot(
  candidatePool: readonly SurnameLabelSlot[],
  anchor: GeoPoint | null,
): SurnameLabelSlot | null {
  let horizontal: SurnameLabelSlot | null = null;
  let rotated: SurnameLabelSlot | null = null;
  let horizontalScore = -Infinity;
  let rotatedScore = -Infinity;
  for (const slot of candidatePool) {
    const score = scoreSurnameLabelSlot(slot, anchor);
    const flat = Math.abs(slot.rotationDegrees) < 1e-6;
    const best = flat ? horizontal : rotated;
    const bestScore = flat ? horizontalScore : rotatedScore;
    if (
      score < bestScore ||
      (score === bestScore &&
        best &&
        slot.oceanDirection.localeCompare(best.oceanDirection) >= 0)
    )
      continue;
    if (flat) {
      horizontal = slot;
      horizontalScore = score;
    } else {
      rotated = slot;
      rotatedScore = score;
    }
  }
  return rotated &&
    (!horizontal || rotatedScore >= ROTATED_WORDMARK_GAIN * horizontalScore)
    ? rotated
    : horizontal;
}

function surnameLabelSlotKey(slot: SurnameLabelSlot): string {
  return `${slot.layout}:${slot.rotationDegrees}:${slot.center.latitude.toFixed(5)}:${slot.center.longitude.toFixed(5)}`;
}
