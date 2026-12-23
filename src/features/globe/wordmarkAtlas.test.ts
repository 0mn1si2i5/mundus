import { Vector3 } from 'three';
import { it, expect } from 'vitest';
import type { SurnameLabelEntry } from './surnameLabelLayout';
import {
  packWordmarks,
  wordmarkPageGeometry,
  wordmarkPageSvg,
} from './wordmarkAtlas';
import { SURNAME_LABEL_SURFACE_SEGMENTS } from './sphericalSurnameLabel';

function entry(
  value: string,
  radius: number,
  rotationDegrees = 0,
): SurnameLabelEntry {
  const center = { latitude: 48, longitude: 179 };
  const wordmark = {
    value,
    source: 'local',
    requestedMode: 'local',
    characterCount: value.length,
    generated: false,
    fellBack: false,
    layout: 'straight',
  } as const;
  return {
    label: { countryId: value, countryName: value, wordmark },
    anchor: { point: center, clearanceDegrees: radius },
    wordmark,
    slot: {
      center,
      rotationDegrees,
      curvature: 0,
      maxAngularDegrees: radius,
      oceanDirection: 'none',
      layout: 'straight',
    },
  };
}

it('keeps SVG text and padding inside bounded pages even on a 2048px device', () => {
  const entries = [
    entry('王', 15),
    entry('A & B', 4, 30),
    entry('Σαμαράς', 8),
    ...Array.from({ length: 27 }, () => entry('吕', 19)),
  ];
  const pages = packWordmarks(entries, 2048);
  expect(pages.length).toBeGreaterThan(1);
  expect(pages.flatMap((p) => p.tiles)).toHaveLength(entries.length);
  for (const page of pages) {
    expect(Math.max(page.width, page.height)).toBeLessThanOrEqual(2048);
    const doc = new DOMParser().parseFromString(
      wordmarkPageSvg(page),
      'image/svg+xml',
    );
    expect(doc.querySelector('svg > rect')?.getAttribute('fill')).toBe('#000');
    const glyphs = doc.querySelectorAll('g > svg');
    expect(glyphs).toHaveLength(page.tiles.length);
    page.tiles.forEach((tile, i) => {
      const node = glyphs[i]!;
      expect(node.querySelector('g')?.getAttribute('fill')).toBe('#fff');
      expect(node.textContent).toBe(tile.entry.wordmark.value);
      expect(node.getAttribute('width')).toBe(String(tile.width));
      expect(node.getAttribute('height')).toBe(String(tile.height));
      expect(
        Math.min(
          tile.x,
          tile.y,
          page.width - tile.x - tile.width,
          page.height - tile.y - tile.height,
        ),
      ).toBeGreaterThan(0);
      for (const other of page.tiles.slice(i + 1)) {
        expect(
          tile.x + tile.width < other.x ||
            other.x + other.width < tile.x ||
            tile.y + tile.height < other.y ||
            other.y + other.height < tile.y,
        ).toBe(true);
      }
    });
  }
});

it('maps each label upright and winds all merged triangles outwards', () => {
  const page = packWordmarks(
    [entry('王', 13), entry('River', 5, 25), entry('地', 2, -45)],
    2048,
  )[0]!;
  const geometry = wordmarkPageGeometry(page);
  const uv = geometry.getAttribute('uv');
  const { along, across } = SURNAME_LABEL_SURFACE_SEGMENTS;
  const stride = (along + 1) * (across + 1);
  expect(uv.count).toBe(stride * 3);
  for (const [index, tile] of page.tiles.entries()) {
    const bottom = index * stride;
    const top = bottom + stride - 1;
    expect(uv.getX(bottom)).toBeCloseTo(tile.x / page.width);
    expect(uv.getX(top)).toBeCloseTo((tile.x + tile.width) / page.width);
    expect(uv.getY(bottom)).toBeCloseTo(
      1 - (tile.y + tile.height) / page.height,
    );
    expect(uv.getY(top)).toBeCloseTo(1 - tile.y / page.height);
  }
  const indices = geometry.index!;
  const position = (i: number) =>
    new Vector3().fromBufferAttribute(
      geometry.getAttribute('position'),
      indices.getX(i),
    );
  let min = Infinity;
  for (let i = 0; i < indices.count; i += 3) {
    const a = position(i);
    min = Math.min(
      min,
      position(i + 1)
        .sub(a)
        .cross(position(i + 2).sub(a))
        .dot(a),
    );
  }
  expect(min).toBeGreaterThan(0);
  geometry.dispose();
});
