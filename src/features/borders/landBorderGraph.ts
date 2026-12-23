import * as z from 'zod/mini';
import type { LandBorderGraph, FixedLink } from './landBorders';

const partKey = z.string().check(z.regex(/^ne-(?:\d{3}|x-[a-z-]+)\/\d+$/));
const landBordersAssetSchema = z.object({
  schemaVersion: z.literal(1),
  source: z.object({
    path: z.string().check(z.minLength(1)),
    sha256: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
  }),
  parts: z.record(partKey, z.array(partKey)),
  fixedLinks: z.array(
    z.object({
      id: z.string().check(z.minLength(1)),
      name: z.object({
        en: z.string().check(z.minLength(1)),
        zh: z.string().check(z.minLength(1)),
      }),
      opened: z.int(),
      a: partKey,
      b: partKey,
    }),
  ),
});

export type LandBordersAsset = z.infer<typeof landBordersAssetSchema>;

export function createLandBorderGraph(input: unknown): LandBorderGraph {
  const asset = landBordersAssetSchema.parse(input);
  const keys = new Set(Object.keys(asset.parts));
  for (const link of asset.fixedLinks) {
    keys.add(link.a);
    keys.add(link.b);
  }
  const ordered = [...keys].sort(comparePartKeys);
  const indexOf = new Map(ordered.map((key, index) => [key, index]));
  const edges = ordered.map(
    () => [] as { to: number; link: FixedLink | null }[],
  );
  const neighbours = new Map<string, Set<string>>();
  const linkedUnits = new Map<
    string,
    { countryId: string; link: FixedLink }[]
  >();

  for (const [from, targets] of Object.entries(asset.parts)) {
    const fromIndex = indexOf.get(from)!;
    for (const to of targets) {
      const toIndex = indexOf.get(to);
      if (toIndex === undefined || !asset.parts[to]?.includes(from)) {
        throw new Error(`Land border ${from}–${to} is not symmetric`);
      }
      edges[fromIndex]!.push({ to: toIndex, link: null });
      const fromCountry = countryOf(from);
      const set = neighbours.get(fromCountry) ?? new Set();
      set.add(countryOf(to));
      neighbours.set(fromCountry, set);
    }
  }
  for (const { a, b, ...link } of asset.fixedLinks) {
    const first = indexOf.get(a)!;
    const second = indexOf.get(b)!;
    edges[first]!.push({ to: second, link });
    edges[second]!.push({ to: first, link });
    if (countryOf(a) !== countryOf(b)) {
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        const list = linkedUnits.get(countryOf(from)) ?? [];
        list.push({ countryId: countryOf(to), link });
        linkedUnits.set(countryOf(from), list);
      }
    }
  }

  const parts = ordered.map((key, index) => ({
    countryId: countryOf(key),
    partNumber: Number(key.split('/')[1]),
    edges: edges[index]!,
  }));
  const partsByCountry = new Map<string, number[]>();
  parts.forEach((part, index) => {
    const list = partsByCountry.get(part.countryId) ?? [];
    list.push(index);
    partsByCountry.set(part.countryId, list);
  });

  return {
    neighbours: new Map(
      [...neighbours].map(([countryId, set]) => [countryId, [...set].sort()]),
    ),
    linkedUnits,
    parts,
    partsByCountry,
  };
}

function countryOf(key: string): string {
  return key.slice(0, key.lastIndexOf('/'));
}

function comparePartKeys(a: string, b: string): number {
  const countryA = countryOf(a);
  const countryB = countryOf(b);
  if (countryA !== countryB) return countryA < countryB ? -1 : 1;
  return Number(a.split('/')[1]) - Number(b.split('/')[1]);
}
