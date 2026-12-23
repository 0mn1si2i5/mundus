import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import {
  SphereGeometry,
  type Mesh,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
} from 'three';
import { useAppStore } from '../../state/appStore';
import { COUNTRY_TEXTURE_STYLE, type CountryDataset } from './countryData';
import {
  createCountryTexture,
  createCountryHighlightTexture,
} from './countryTexture';
import {
  ANTIPODE_DRAG_RENDERING,
  GLOBE_RENDERING,
  SUNLINE_RENDERING,
} from './rendering';
import type { QualityProfile } from './quality';
import { ignoreRaycast } from './sceneUtils';
import type { ViewportDiagnostics } from './viewportDiagnostics';

const RASTER_DELAY_MS = 150;
// Direct cartograms decode an inverse and the base ID raster together. Give
// them time to finish before drawing a temporary map for a slow connection.
const CARTOGRAM_RASTER_DELAY_MS = 1000;

// Keep one neutral sphere while the selected vector asset loads. Rasterizing
// the entire atlas synchronously is only worthwhile on a slow or failed load.
export function GlobeSurfaces({
  profile,
  countries,
  vectorReady,
  vectorFailed,
  awaitingCartogram,
  reshaped,
  showAntipodes,
  antipodeDragActive,
  sunline,
  diagnostics,
}: {
  profile: QualityProfile;
  countries: CountryDataset;
  vectorReady: boolean;
  vectorFailed: boolean;
  awaitingCartogram: boolean;
  reshaped: boolean | null;
  showAntipodes: boolean;
  antipodeDragActive: boolean;
  sunline: boolean;
  diagnostics: ViewportDiagnostics;
}) {
  const { gl, invalidate } = useThree();
  const {
    antipodeScene: onAntipodeSceneDiagnostic,
    antipodeLayers: onAntipodeLayerDiagnostic,
  } = diagnostics;
  const outerShell = useRef<Mesh>(null);
  const outerMaterial = useRef<MeshStandardMaterial>(null);
  const baseSurface = useRef<Mesh>(null);
  const baseMaterial = useRef<MeshStandardMaterial>(null);
  const highlightMesh = useRef<Mesh>(null);
  const highlightMaterial = useRef<MeshBasicMaterial>(null);
  const innerWall = useRef<Mesh>(null);
  const innerMaterial = useRef<MeshBasicMaterial>(null);

  const geometry = useMemo(
    () => new SphereGeometry(1, ...profile.sphereSegments),
    [profile.sphereSegments],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  const fallbackVisible = !vectorReady && !reshaped;
  const [slow, setSlow] = useState(false);
  if (!fallbackVisible && slow) setSlow(false);
  useEffect(() => {
    if (!fallbackVisible || vectorFailed) return;
    const timer = window.setTimeout(
      () => setSlow(true),
      awaitingCartogram ? CARTOGRAM_RASTER_DELAY_MS : RASTER_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [awaitingCartogram, fallbackVisible, vectorFailed]);

  const needed = fallbackVisible && (slow || vectorFailed);
  const maps = useMemo(() => {
    if (!needed) return null;
    const maxAnisotropy = gl.capabilities.getMaxAnisotropy();
    return {
      base: createCountryTexture(
        countries,
        profile.textureWidth,
        maxAnisotropy,
      ),
      highlights: createCountryHighlightTexture(
        countries,
        profile.textureWidth,
        maxAnisotropy,
      ),
    };
  }, [needed, countries, profile.textureWidth, gl]);

  useLayoutEffect(() => {
    // Changing the presence of a texture changes the material's shader defines.
    for (const ref of [baseMaterial, outerMaterial, highlightMaterial]) {
      if (ref.current) ref.current.needsUpdate = true;
    }
    if (!maps) return;
    const update = (state: ReturnType<typeof useAppStore.getState>) => {
      maps.highlights.update(
        state.hoveredCountry?.countryId ?? null,
        state.selectedCountry?.countryId ?? null,
      );
      invalidate();
    };
    update(useAppStore.getState());
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (
        state.hoveredCountry !== previous.hoveredCountry ||
        state.selectedCountry !== previous.selectedCountry
      )
        update(state);
    });
    return () => {
      unsubscribe();
      maps.base.dispose();
      maps.highlights.texture.dispose();
    };
  }, [maps, invalidate]);

  useLayoutEffect(() => {
    diagnostics.rasterLayers(
      reshaped,
      baseSurface.current?.visible ?? false,
      outerShell.current?.visible ?? false,
      highlightMesh.current?.visible ?? false,
    );
  }, [diagnostics, antipodeDragActive, reshaped, fallbackVisible, maps]);
  useLayoutEffect(() => {
    if (!showAntipodes) return;
    const outerMesh = outerShell.current;
    const outer = outerMaterial.current;
    const innerMesh = innerWall.current;
    const inner = innerMaterial.current;
    const baseMesh = baseSurface.current;
    const base = baseMaterial.current;
    const highlight = highlightMesh.current;
    const highlightSurface = highlightMaterial.current;
    if (
      !outerMesh ||
      !outer ||
      !innerMesh ||
      !inner ||
      !baseMesh ||
      !base ||
      !highlight ||
      !highlightSurface
    )
      return;
    onAntipodeSceneDiagnostic(
      {
        side: outer.side,
        depthWrite: outer.depthWrite,
        renderOrder: outerMesh.renderOrder,
        radius: outerMesh.scale.x,
      },
      {
        side: inner.side,
        depthWrite: inner.depthWrite,
        renderOrder: innerMesh.renderOrder,
        radius: innerMesh.scale.x,
      },
    );
    onAntipodeLayerDiagnostic(
      `visible:${!antipodeDragActive && (vectorReady || baseMesh.visible)},transparent:${base.transparent},depthWrite:${base.depthWrite},renderOrder:${baseMesh.renderOrder},radius:${baseMesh.scale.x}`,
      String(antipodeDragActive && (vectorReady || outerMesh.visible)),
      `visible:${vectorReady || highlight.visible},renderOrder:${highlight.renderOrder},radius:${highlight.scale.x},depthWrite:${highlightSurface.depthWrite}`,
    );
  }, [
    antipodeDragActive,
    onAntipodeLayerDiagnostic,
    onAntipodeSceneDiagnostic,
    showAntipodes,
    maps,
    vectorReady,
  ]);

  return (
    <>
      <mesh
        geometry={geometry}
        ref={baseSurface}
        visible={fallbackVisible && !antipodeDragActive}
        renderOrder={0}
        raycast={ignoreRaycast}
      >
        <meshStandardMaterial
          ref={baseMaterial}
          color={maps ? 0xffffff : COUNTRY_TEXTURE_STYLE.oceanColor}
          map={maps?.base ?? null}
          roughness={GLOBE_RENDERING.material.roughness}
          metalness={GLOBE_RENDERING.material.metalness}
          depthTest
          depthWrite
        />
      </mesh>
      <mesh
        geometry={geometry}
        ref={outerShell}
        visible={fallbackVisible && antipodeDragActive}
        renderOrder={ANTIPODE_DRAG_RENDERING.outerShell.renderOrder}
        raycast={ignoreRaycast}
      >
        <meshStandardMaterial
          ref={outerMaterial}
          map={maps?.base ?? null}
          roughness={GLOBE_RENDERING.material.roughness}
          metalness={GLOBE_RENDERING.material.metalness}
          color={ANTIPODE_DRAG_RENDERING.outerShell.color}
          transparent
          opacity={ANTIPODE_DRAG_RENDERING.outerShell.dragOpacity}
          side={ANTIPODE_DRAG_RENDERING.outerShell.side}
          depthTest={ANTIPODE_DRAG_RENDERING.outerShell.depthTest}
          depthWrite={ANTIPODE_DRAG_RENDERING.outerShell.depthWrite}
        />
      </mesh>
      <mesh
        geometry={geometry}
        ref={innerWall}
        visible={antipodeDragActive}
        scale={ANTIPODE_DRAG_RENDERING.innerWall.radius}
        renderOrder={ANTIPODE_DRAG_RENDERING.innerWall.renderOrder}
        raycast={ignoreRaycast}
      >
        <meshBasicMaterial
          ref={innerMaterial}
          color={ANTIPODE_DRAG_RENDERING.innerWall.color}
          transparent
          opacity={ANTIPODE_DRAG_RENDERING.innerWall.opacity}
          side={ANTIPODE_DRAG_RENDERING.innerWall.side}
          depthTest={ANTIPODE_DRAG_RENDERING.innerWall.depthTest}
          depthWrite={ANTIPODE_DRAG_RENDERING.innerWall.depthWrite}
        />
      </mesh>
      <mesh
        geometry={geometry}
        ref={highlightMesh}
        visible={Boolean(maps)}
        scale={
          sunline
            ? SUNLINE_RENDERING.highlight.radius
            : ANTIPODE_DRAG_RENDERING.highlight.radius
        }
        renderOrder={
          sunline
            ? SUNLINE_RENDERING.highlight.renderOrder
            : ANTIPODE_DRAG_RENDERING.highlight.renderOrder
        }
        raycast={ignoreRaycast}
      >
        <meshBasicMaterial
          ref={highlightMaterial}
          map={maps?.highlights.texture ?? null}
          transparent
          depthTest
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
