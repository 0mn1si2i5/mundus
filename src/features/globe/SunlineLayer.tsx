import type { StoreApi } from 'zustand';
import type { GlobePresentation } from '../modes/useModePresentation';
import { useAppStore } from '../../state/appStore';
import { playbackTime } from '../sunline/playback';
import { solarPosition as computeSolarPosition } from '../sunline/solar';
import { useFrame, useThree } from '@react-three/fiber';
import { Billboard, Line } from '@react-three/drei';
import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type Ref,
  type RefObject,
} from 'react';
import type {
  DirectionalLight,
  Group,
  PerspectiveCamera,
  ShaderMaterial,
} from 'three';
import { Color, Vector3 } from 'three';
import { geoToVector3 } from './geo';
import { GLOBE_COLOR_CONTRACT, SUNLINE_RENDERING } from './rendering';
import type {
  ViewportDiagnostics,
  ProjectedMarkerEvidence,
  SunlineDiagnosticReason,
} from './viewportDiagnostics';

export interface SunlineDiagnosticHandle {
  request: (reason: SunlineDiagnosticReason) => void;
}

const SUNLINE_VERTEX_SHADER = `
  varying vec3 vObjectNormal;
  void main() {
    vObjectNormal = normalize(normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SUNLINE_FRAGMENT_SHADER = `
  uniform vec3 uSunDirection;
  uniform vec3 uNightColor;
  uniform vec3 uTwilightColor;
  uniform float uNightAlpha;
  varying vec3 vObjectNormal;
  void main() {
    float sunDot = clamp(dot(normalize(vObjectNormal), normalize(uSunDirection)), -1.0, 1.0);
    float altitude = asin(sunDot);
    float twilight = smoothstep(radians(-6.0), 0.0, altitude);
    vec3 color = mix(uNightColor, uTwilightColor, twilight);
    float alpha = mix(uNightAlpha, 0.0, twilight);
    gl_FragColor = vec4(color, alpha);
  }
`;

const AUXILIARY_LATITUDES = [
  { latitude: 0, opacity: 0.45 },
  { latitude: 23.436, opacity: 0.3 },
  { latitude: -23.436, opacity: 0.3 },
  { latitude: 66.564, opacity: 0.22 },
  { latitude: -66.564, opacity: 0.22 },
] as const;

export default function SunlineLayer({
  globe,
  reducedMotion,
  sphereSegments,
  diagnostic,
  globeGroup,
  selectedPosition,
  selectedSurfacePosition,
  onDiagnostic,
}: {
  globe: StoreApi<GlobePresentation>;
  reducedMotion: boolean;
  sphereSegments: [number, number];
  diagnostic: RefObject<SunlineDiagnosticHandle | null>;
  globeGroup: RefObject<Group | null>;
  selectedPosition: Vector3;
  selectedSurfacePosition: Vector3;
  onDiagnostic: ViewportDiagnostics['sunlineProjection'];
}) {
  const solarMarker = useRef<Group>(null);
  const material = useRef<ShaderMaterial>(null);
  const light = useRef<DirectionalLight>(null);
  const playing = useAppStore((state) => state.sunlinePlaying);
  const invalidate = useThree((state) => state.invalidate);
  const uniforms = useMemo(
    () => ({
      uSunDirection: { value: new Vector3() },
      uNightColor: { value: new Color(SUNLINE_RENDERING.night.color) },
      uTwilightColor: { value: new Color(SUNLINE_RENDERING.twilight.color) },
      uNightAlpha: { value: SUNLINE_RENDERING.night.maxAlpha },
    }),
    [],
  );
  const latitudeLines = useMemo(
    () =>
      AUXILIARY_LATITUDES.map(({ latitude, opacity }) => ({
        latitude,
        opacity,
        points: Array.from({ length: 121 }, (_, index) =>
          geoToVector3({ latitude, longitude: -180 + index * 3 }, 1.014),
        ),
      })),
    [],
  );

  function applyDirection(direction: Vector3) {
    material.current?.uniforms.uSunDirection!.value.copy(direction);
    light.current?.position.copy(direction).multiplyScalar(4);
    solarMarker.current?.position
      .copy(direction)
      .multiplyScalar(SUNLINE_RENDERING.solarMarker.radius);
  }

  useLayoutEffect(() => {
    // A clock tick updates a single light, marker and shader. During smooth
    // playback the frame loop owns their positions and the panel only
    // requests a projection sample at its slower cadence.
    function sample() {
      const point = globe.getState().sunline?.subsolarPoint;
      if (!point) return;
      if (!playing || reducedMotion) applyDirection(geoToVector3(point));
      diagnostic.current?.request('position');
      invalidate();
    }
    sample();
    return globe.subscribe((state, previous) => {
      if (state.sunline?.subsolarPoint !== previous.sunline?.subsolarPoint)
        sample();
    });
  }, [diagnostic, globe, invalidate, playing, reducedMotion]);

  useFrame(() => {
    if (!playing || reducedMotion) return;
    const state = useAppStore.getState();
    if (!state.sunlinePlaying) return;
    const time = playbackTime(state.sunlineSample, performance.now());
    applyDirection(geoToVector3(computeSolarPosition(time).subsolarPoint));
    invalidate();
  });

  return (
    <>
      <directionalLight ref={light} intensity={0.28} color="#f1d69a" />
      <mesh
        scale={SUNLINE_RENDERING.mask.radius}
        renderOrder={SUNLINE_RENDERING.mask.renderOrder}
      >
        <sphereGeometry args={[1, ...sphereSegments]} />
        <shaderMaterial
          ref={material}
          uniforms={uniforms}
          vertexShader={SUNLINE_VERTEX_SHADER}
          fragmentShader={SUNLINE_FRAGMENT_SHADER}
          transparent
          depthTest={SUNLINE_RENDERING.mask.depthTest}
          depthWrite={SUNLINE_RENDERING.mask.depthWrite}
        />
      </mesh>
      {latitudeLines.map((line) => (
        <Line
          key={line.latitude}
          points={line.points}
          color="#d7c58c"
          lineWidth={line.latitude === 0 ? 1.2 : 0.8}
          transparent
          opacity={line.opacity}
          depthTest
        />
      ))}
      <SolarMarker
        marker={solarMarker}
        color={GLOBE_COLOR_CONTRACT.sunline.subsolar}
      />
      <SunlineProjectionDiagnostic
        ref={diagnostic}
        globeGroup={globeGroup}
        selectedPosition={selectedPosition}
        selectedSurfacePosition={selectedSurfacePosition}
        solarMarker={solarMarker}
        onDiagnostic={onDiagnostic}
      />
    </>
  );
}

const SunlineProjectionDiagnostic = forwardRef(
  function SunlineProjectionDiagnostic(
    {
      globeGroup,
      selectedPosition,
      selectedSurfacePosition,
      solarMarker,
      onDiagnostic,
    }: {
      globeGroup: RefObject<Group | null>;
      selectedPosition: Vector3;
      selectedSurfacePosition: Vector3;
      solarMarker: RefObject<Group | null>;
      onDiagnostic: (
        selected: ProjectedMarkerEvidence,
        selectedSurface: ProjectedMarkerEvidence,
        solar: ProjectedMarkerEvidence,
        reason: SunlineDiagnosticReason,
      ) => void;
    },
    ref: Ref<SunlineDiagnosticHandle>,
  ) {
    const pending = useRef<SunlineDiagnosticReason | null>('mount');
    const selectedWorld = useRef(new Vector3());
    const selectedSurfaceWorld = useRef(new Vector3());
    const solarWorld = useRef(new Vector3());
    const surfaceNormal = useRef(new Vector3());
    const cameraOffset = useRef(new Vector3());
    const projected = useRef(new Vector3());
    const { camera, size, invalidate } = useThree();
    const diagnosticSize = useRef(`${size.width}x${size.height}`);

    useImperativeHandle(ref, () => ({
      request(reason) {
        pending.current = reason;
      },
    }));
    useEffect(() => {
      pending.current = 'position';
      invalidate();
    }, [invalidate, selectedPosition, selectedSurfacePosition]);
    useEffect(() => {
      const nextSize = `${size.width}x${size.height}`;
      if (diagnosticSize.current === nextSize) return;
      diagnosticSize.current = nextSize;
      pending.current = 'resize';
      invalidate();
    }, [invalidate, size.height, size.width]);

    useFrame(() => {
      if (!pending.current) return;
      const group = globeGroup.current;
      if (!group || !solarMarker.current) return;
      group.updateWorldMatrix(true, false);
      selectedWorld.current
        .copy(selectedPosition)
        .applyMatrix4(group.matrixWorld);
      selectedSurfaceWorld.current
        .copy(selectedSurfacePosition)
        .normalize()
        .applyMatrix4(group.matrixWorld);
      solarWorld.current
        .copy(solarMarker.current.position)
        .applyMatrix4(group.matrixWorld);
      const reason = pending.current;
      pending.current = null;
      onDiagnostic(
        projectMarkerEvidence(
          selectedWorld.current,
          camera as PerspectiveCamera,
          size.width,
          size.height,
          surfaceNormal.current,
          cameraOffset.current,
          projected.current,
        ),
        projectMarkerEvidence(
          selectedSurfaceWorld.current,
          camera as PerspectiveCamera,
          size.width,
          size.height,
          surfaceNormal.current,
          cameraOffset.current,
          projected.current,
        ),
        projectMarkerEvidence(
          solarWorld.current,
          camera as PerspectiveCamera,
          size.width,
          size.height,
          surfaceNormal.current,
          cameraOffset.current,
          projected.current,
        ),
        reason,
      );
    });

    return null;
  },
);

function projectMarkerEvidence(
  worldPosition: Vector3,
  camera: PerspectiveCamera,
  width: number,
  height: number,
  surfaceNormal: Vector3,
  cameraOffset: Vector3,
  projected: Vector3,
): ProjectedMarkerEvidence {
  surfaceNormal.copy(worldPosition).normalize();
  cameraOffset.subVectors(camera.position, worldPosition);
  projected.copy(worldPosition).project(camera);
  return {
    x: Number((((projected.x + 1) * width) / 2).toFixed(3)),
    y: Number((((1 - projected.y) * height) / 2).toFixed(3)),
    frontFacing: surfaceNormal.dot(cameraOffset) > 0,
  };
}

function SolarMarker({
  marker,
  color,
}: {
  marker: RefObject<Group | null>;
  color: string;
}) {
  return (
    <group ref={marker}>
      <mesh renderOrder={SUNLINE_RENDERING.solarMarker.renderOrder}>
        <sphereGeometry args={[0.025, 20, 20]} />
        <meshBasicMaterial
          color={color}
          depthTest={SUNLINE_RENDERING.solarMarker.depthTest}
          depthWrite={SUNLINE_RENDERING.solarMarker.depthWrite}
        />
      </mesh>
      <Billboard>
        <mesh renderOrder={SUNLINE_RENDERING.solarMarker.renderOrder}>
          <ringGeometry args={[0.04, 0.052, 28]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.7}
            side={2}
            depthTest={SUNLINE_RENDERING.solarMarker.depthTest}
            depthWrite={SUNLINE_RENDERING.solarMarker.depthWrite}
          />
        </mesh>
      </Billboard>
    </group>
  );
}
