import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import {
  LinearMipmapLinearFilter,
  Color,
  RedFormat,
  TextureLoader,
  type Texture,
} from 'three';
import { WORDMARK_INK } from '../surnames/surnameWordmark';
import { ignoreRaycast } from './sceneUtils';
import type { SurnameLabelEntry } from './surnameLabelLayout';
import {
  packWordmarks,
  wordmarkPageGeometry,
  wordmarkPageSvg,
} from './wordmarkAtlas';

const ink = new Color(WORDMARK_INK);
const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const fragmentShader = `
  uniform sampler2D uCoverage;
  uniform vec3 uInk;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(uInk, texture2D(uCoverage, vUv).r);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

interface AtlasTexture {
  texture: Texture;
  ready: Promise<Texture | null>;
  pixels: number;
}

type Cache = Map<string, AtlasTexture>;

// Cache only recently used scripts within one observation. Bound the cost of
// inactive R8 textures, including when a placement needs several retries.
const SPARE_PIXELS = 4 * 1024 * 1024;

function atlasTexture(
  cache: Cache,
  svg: string,
  pixels: number,
  anisotropy: number,
) {
  const existing = cache.get(svg);
  if (existing) {
    cache.delete(svg);
    cache.set(svg, existing);
    return existing;
  }
  let complete!: (texture: Texture | null) => void;
  const ready = new Promise<Texture | null>((resolve) => {
    complete = resolve;
  });
  const texture = new TextureLoader().load(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    complete,
    undefined,
    () => {
      if (cache.get(svg)?.texture === texture) cache.delete(svg);
      texture.dispose();
      complete(null);
    },
  );
  // The ink is constant. Store coverage at native resolution in one linear
  // byte per texel and filter that value, including at lower mip levels.
  texture.format = RedFormat;
  texture.unpackAlignment = 1;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = Math.min(4, anisotropy);
  const entry = { texture, ready, pixels };
  cache.set(svg, entry);
  return entry;
}

function trimCache(cache: Cache, active: readonly AtlasTexture[]) {
  let spare = SPARE_PIXELS;
  for (const [svg, entry] of [...cache].reverse()) {
    if (active.includes(entry)) continue;
    if (entry.pixels <= spare) spare -= entry.pixels;
    else {
      cache.delete(svg);
      entry.texture.dispose();
    }
  }
}

export function WordmarkSurface({
  entries,
}: {
  entries: readonly SurnameLabelEntry[];
}) {
  const { gl, invalidate } = useThree();
  const [cache] = useState<Cache>(() => new Map());
  const pages = useMemo(
    () =>
      packWordmarks(entries, gl.capabilities.maxTextureSize).map((page) => ({
        geometry: wordmarkPageGeometry(page),
        svg: wordmarkPageSvg(page),
        pixels: page.width * page.height,
      })),
    [entries, gl],
  );
  const [loaded, setLoaded] = useState<{
    pages: typeof pages;
    textures: (Texture | null)[];
  } | null>(null);
  useEffect(
    () => () => {
      for (const entry of cache.values()) entry.texture.dispose();
      cache.clear();
    },
    [cache],
  );
  useEffect(() => {
    let active = true;
    const maps = pages.map(({ svg, pixels }) =>
      atlasTexture(cache, svg, pixels, gl.capabilities.getMaxAnisotropy()),
    );
    trimCache(cache, maps);
    void Promise.all(maps.map((map) => map.ready)).then((textures) => {
      if (!active) return;
      setLoaded({ pages, textures });
      invalidate();
    });
    return () => {
      active = false;
      for (const { geometry } of pages) geometry.dispose();
    };
  }, [cache, gl, invalidate, pages]);
  if (loaded?.pages !== pages) return null;
  return pages.map(({ geometry }, i) => {
    const texture = loaded.textures[i];
    return texture ? (
      <mesh
        key={geometry.uuid}
        geometry={geometry}
        renderOrder={6}
        raycast={ignoreRaycast}
      >
        <shaderMaterial
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={{ uCoverage: { value: texture }, uInk: { value: ink } }}
          transparent
          depthWrite={false}
        />
      </mesh>
    ) : null;
  });
}
