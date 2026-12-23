import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BufferGeometry, Float32BufferAttribute, Group } from 'three';
import { geoToVector3 } from '../globe/geo';
import { ignoreRaycast } from '../globe/sceneUtils';
import { Marker } from '../globe/Marker';
import { useCrimeSelection } from './crimeData';
import {
  CrimeSurface,
  crimeLineDepth,
  crimeSurfaceRadius,
} from './crimeSurface';
import { onCrimeSurfaceRetry } from './crimeSurfaceStatus';

export default function CrimeLayer() {
  const { metric, period, point, region, disputed } = useCrimeSelection();
  const root = useRef<Group>(null);
  const surface = useRef<CrimeSurface | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    if (!root.current) return;
    const active = new CrimeSurface(
      root.current,
      invalidate,
      canvas.closest<HTMLElement>('[data-vector-state]') ?? undefined,
    );
    surface.current = active;
    void active.start();
    const remove = onCrimeSurfaceRetry(() => active.retry());
    return () => {
      remove();
      active.dispose();
      surface.current = null;
    };
  }, [canvas, invalidate]);
  useEffect(
    () =>
      surface.current?.setMeasure(metric === 'us-violent', period === '2022'),
    [metric, period, canvas],
  );
  useFrame((state) =>
    surface.current?.update(
      state.camera,
      state.size.height * state.viewport.dpr,
    ),
  );

  const outline = useMemo(() => {
    if (!region || disputed) return null;
    const points: number[] = [];
    for (const polygon of region.polygons)
      for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) {
          const [x, y] = ring[i - 1]!,
            [x2, y2] = ring[i]!;
          const steps = Math.max(
            1,
            Math.ceil(Math.max(Math.abs(x2 - x), Math.abs(y2 - y))),
          );
          for (let j = 0; j < steps; j++)
            for (const offset of [j, j + 1]) {
              const t = offset / steps;
              const v = geoToVector3(
                { longitude: x + (x2 - x) * t, latitude: y + (y2 - y) * t },
                crimeSurfaceRadius,
              );
              points.push(v.x, v.y, v.z);
            }
        }
      }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    return geometry;
  }, [region, disputed]);
  useEffect(() => {
    invalidate();
    return () => outline?.dispose();
  }, [outline, invalidate]);
  const marker = useMemo(() => geoToVector3(point, 1.012), [point]);
  return (
    <>
      <group ref={root} />
      {outline && (
        <lineSegments
          geometry={outline}
          raycast={ignoreRaycast}
          renderOrder={5}
        >
          <lineBasicMaterial
            color="#392c35"
            depthWrite={false}
            onBeforeCompile={crimeLineDepth}
          />
        </lineSegments>
      )}
      <Marker
        position={marker}
        color="#3c2839"
        centerColor="#fff8df"
        role="selected"
        targetCssPixels={10}
        renderOrder={6}
      />
    </>
  );
}
