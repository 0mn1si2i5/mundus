import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createSurnameWordmarkSvg,
  getSurnameWordmarkAngularFootprintDegrees,
  getSurnameWordmarkHeightRatio,
  getSurnameWordmarkTexturePixelWidth,
  getSurnameWordmarkWorldWidth,
} from '../surnames/surnameWordmark';
import type { SurnameLabelEntry } from './surnameLabelLayout';
import { createSphericalSurnameLabelGeometry } from './sphericalSurnameLabel';

// Leave transparent texels around each glyph even after several mip levels.
// Keep the reviewed SVG typography, including local and right-to-left scripts.
const GUTTER = 8;

interface Tile {
  entry: SurnameLabelEntry;
  worldWidth: number;
  width: number;
  height: number;
  x: number;
  y: number;
}

export interface WordmarkPage {
  tiles: Tile[];
  width: number;
  height: number;
}

interface Shelf {
  y: number;
  height: number;
  used: number;
}

/** Height-sorted shelf packing keeps every original raster at native size.
 * WebGL 2 supports non-power-of-two mipmaps, so trim the unused page edges. */
export function packWordmarks(
  entries: readonly SurnameLabelEntry[],
  maxTextureSize: number,
): WordmarkPage[] {
  const limit = Math.min(4096, maxTextureSize);
  const widthLimit = Math.min(2048, limit);
  const tiles = entries
    .map((entry) => {
      const worldWidth = getSurnameWordmarkWorldWidth(
        entry.slot.maxAngularDegrees,
        entry.wordmark,
      );
      const width = getSurnameWordmarkTexturePixelWidth(worldWidth);
      const height = Math.max(
        1,
        Math.round(width * getSurnameWordmarkHeightRatio(entry.wordmark)),
      );
      return { entry, worldWidth, width, height, x: 0, y: 0 };
    })
    .sort((a, b) => b.height - a.height || b.width - a.width);
  const pages: WordmarkPage[] = [];
  const shelves: Shelf[] = [];
  for (const tile of tiles) {
    const width = tile.width + 2 * GUTTER;
    const height = tile.height + 2 * GUTTER;
    if (width > widthLimit || height > limit)
      throw new Error('Wordmark exceeds WebGL texture size');
    let page = pages.at(-1);
    let shelf = shelves.find((row) => row.used + width <= widthLimit);
    if (!page || (!shelf && page.height + height > limit)) {
      page = { tiles: [], width: 0, height: 0 };
      pages.push(page);
      shelves.length = 0;
    }
    if (!shelf) {
      shelf = { y: page.height, height, used: 0 };
      shelves.push(shelf);
      page.height += shelf.height;
    }
    tile.x = shelf.used + GUTTER;
    tile.y = shelf.y + GUTTER;
    shelf.used += width;
    page.width = Math.max(page.width, shelf.used);
    page.tiles.push(tile);
  }
  return pages;
}

// Rasterize white on opaque black. The red channel alone then preserves the
// antialiased outline, including coverage at the transparent edge of a glyph.
export function wordmarkPageSvg(page: WordmarkPage) {
  const content = page.tiles
    .map(
      ({ x, y, entry, width }) =>
        `<g transform="translate(${x} ${y})">${createSurnameWordmarkSvg(entry.wordmark, width, 'mask')}</g>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${page.width}" height="${page.height}"><rect width="100%" height="100%" fill="#000"/>${content}</svg>`;
}

export function wordmarkPageGeometry(page: WordmarkPage) {
  const parts = page.tiles.map(({ entry, worldWidth, width, height, x, y }) => {
    const geometry = createSphericalSurnameLabelGeometry({
      center: entry.slot.center,
      angularRadiusDegrees: getSurnameWordmarkAngularFootprintDegrees(
        worldWidth,
        entry.wordmark,
      ),
      aspectRatio: getSurnameWordmarkHeightRatio(entry.wordmark),
      rotationDegrees: entry.slot.rotationDegrees,
    });
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(
        i,
        (x + uv.getX(i) * width) / page.width,
        1 - (y + (1 - uv.getY(i)) * height) / page.height,
      );
    }
    return geometry;
  });
  return mergeGeometries(parts);
}
