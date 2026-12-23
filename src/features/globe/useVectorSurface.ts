import { useEffect, useLayoutEffect, useState } from 'react';
import type { QualityProfile } from './quality';
import {
  createVectorGlobeResources,
  type VectorGlobeResources,
} from './vectorGlobe';
import type { ViewportDiagnostics } from './viewportDiagnostics';

export type VectorGlobeState = 'inactive' | 'loading' | 'ready' | 'error';
type Detail = QualityProfile['vectorDetail'];
interface Surface {
  detail: Detail;
  retryKey: number;
  resources: VectorGlobeResources | null;
}

/** Share a single live surface with the base globe, climate and city layers.
 * The cartogram replaces it entirely. Drop the geometry as well as its GPU
 * resources while retaining the verified, compressed-coordinate streams. */
export function useVectorSurface(
  policy: 'load' | 'keep' | 'off',
  detail: Detail,
  retryKey: number,
  onStateChange: (state: VectorGlobeState) => void,
  diagnostics: ViewportDiagnostics,
) {
  const [surface, setSurface] = useState<Surface | null>(null);
  // While a cartogram loads, retain an existing globe without starting a new
  // vector request or creating geometry just to discard it on the next frame.
  const matching = surface?.detail === detail && surface.retryKey === retryKey;
  const enabled =
    policy === 'load' ||
    (policy === 'keep' && matching && Boolean(surface.resources));
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let resources: VectorGlobeResources | null = null;
    // Direct cartograms never need the vector decoder unless they fall back.
    // Ordinary views already start this import alongside the viewport in App.
    void import('./vectorGlobeLoader')
      .then(({ loadVectorGlobe }) => (active ? loadVectorGlobe(detail) : null))
      .then((decoded) => {
        if (!active || !decoded) return;
        resources = createVectorGlobeResources(decoded);
        setSurface({ detail, retryKey, resources });
      })
      .catch(() => {
        if (active) setSurface({ detail, retryKey, resources: null });
      });
    return () => {
      active = false;
      resources?.dispose();
      setSurface(null);
    };
  }, [enabled, detail, retryKey]);
  const current = enabled && matching ? surface : null;
  const resources = current?.resources ?? null;
  const state: VectorGlobeState = !enabled
    ? 'inactive'
    : !current
      ? 'loading'
      : resources
        ? 'ready'
        : 'error';
  useLayoutEffect(() => {
    onStateChange(state);
    diagnostics.vectorSurface(resources?.surface.uuid ?? null);
  }, [diagnostics, onStateChange, resources, state]);
  return { resources, state };
}
