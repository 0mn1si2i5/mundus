import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useGlobeCamera, type GlobeKeyboardController } from './useGlobeCamera';
import {
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
  lazy,
  Suspense,
  type MutableRefObject,
  type Ref,
} from 'react';
import type { Group } from 'three';
import { Vector3 } from 'three';
import { GeographicGraticule } from './GeographicGraticule';
import { useAppStore } from '../../state/appStore';
import { GlobeSurfaces } from './GlobeSurfaces';
import { getCountryDataset } from './countryData';
import {
  antipodeOf,
  createAntipodeCrossSection,
  geoToVector3,
  vector3ToGeo,
} from './geo';
import {
  isSelectionGesture,
  TOUCH_CLICK_DRAG_THRESHOLD_PX,
} from './interaction';
import { type QualityProfile } from './quality';
import {
  CIRCLE_RENDERING,
  GLOBE_COLOR_CONTRACT,
  GLOBE_RENDERING,
  SUNLINE_RENDERING,
} from './rendering';
import type { GeoPoint } from './geo';
import type { AntipodeRelation } from '../antipodes/relation';
import { VectorGlobeLayer, type VectorGlobeState } from './VectorGlobeLayer';
import type { VectorGlobeResources } from './vectorGlobe';
import type { MapWordmarkLabel } from './mapWordmark';
import { CRIME_MIN_CAMERA_DISTANCE, GLOBE_CAMERA_DISTANCE } from './camera';
import { useReducedMotion } from './useReducedMotion';
import { useWordmarkPlacement } from './useWordmarkPlacement';
import { Marker } from './Marker';
import { SunlineLayer, SunlineProjectionDiagnostic } from './SunlineLayer';
import { AntipodeCrossSection, CenterCandleGlow } from './AntipodeCrossSection';
import { type ViewportDiagnostics } from './viewportDiagnostics';
import type { IsolationGlobePresentation } from '../modes/useModePresentation';
import type { ReshapedMappingHandle } from './ReshapedLayer';
import type { GlobePresentation } from '../modes/useModePresentation';
const AntipodeRelationLayer = lazy(() =>
  import('./AntipodeRelationLayer').then((module) => ({
    default: module.AntipodeRelationLayer,
  })),
);
const IsolationLayer = lazy(() =>
  import('./IsolationLayer').then((module) => ({
    default: module.IsolationLayer,
  })),
);
const CircleLayer = lazy(() =>
  import('./CircleLayer').then((module) => ({ default: module.CircleLayer })),
);
const ClimateLayer = lazy(() =>
  import('./ClimateLayer').then((module) => ({ default: module.ClimateLayer })),
);
const CityReachFieldLayer = lazy(() =>
  import('./CityReachFieldLayer').then((module) => ({
    default: module.CityReachFieldLayer,
  })),
);
const SurnameMapLabelLayer = lazy(() =>
  import('./SurnameMapLabelLayer').then((module) => ({
    default: module.SurnameMapLabelLayer,
  })),
);
const ReshapedLayer = lazy(() =>
  import('./ReshapedLayer').then((module) => ({
    default: module.ReshapedLayer,
  })),
);
const CrimeLayer = lazy(() => import('../crime/CrimeLayer'));
const TrueSizeLayer = lazy(() => import('./TrueSizeLayer'));

export interface SunlineRenderState {
  subsolarPoint: GeoPoint;
}

interface GlobeSceneProps {
  profile: QualityProfile;
  benchmarkActive: boolean;
  recordBenchmarkFrame: (timestamp: number) => void;
  keyboardController: Ref<GlobeKeyboardController>;
  trueSize: GlobePresentation['trueSize'];
  showAntipodes: boolean;
  antipodeDragActive: boolean;
  dragDiagnosticsEnabled: boolean;
  sunline: SunlineRenderState | null;
  antipodeRelation: AntipodeRelation | null;
  mapWordmarks: readonly MapWordmarkLabel[];
  /** Changes whenever the wordmark text source changes. */
  wordmarkKey: string;
  isolation: IsolationGlobePresentation | null;
  reshaped: GlobePresentation['reshaped'];
  countryColors: GlobePresentation['countryColors'];
  circle: GlobePresentation['circle'];
  climate: GlobePresentation['climate'];
  cameraGestureCancelRef: MutableRefObject<(() => void) | null>;
  diagnostics: ViewportDiagnostics;
  onVectorStateChange: (state: VectorGlobeState) => void;
  vectorSurfaceRetryKey: number;
  vectorRenderSampleKey: number;
  pointerActiveRef: MutableRefObject<boolean>;
}

export function GlobeScene({
  profile,
  benchmarkActive,
  recordBenchmarkFrame,
  keyboardController,
  trueSize,
  showAntipodes,
  antipodeDragActive,
  dragDiagnosticsEnabled,
  sunline,
  antipodeRelation,
  mapWordmarks,
  wordmarkKey,
  isolation,
  reshaped,
  countryColors,
  circle,
  climate,
  cameraGestureCancelRef,
  onVectorStateChange,
  vectorSurfaceRetryKey,
  vectorRenderSampleKey,
  diagnostics,
  pointerActiveRef,
}: GlobeSceneProps) {
  const {
    marker: onMarkerDiagnostic,
    sunlineProjection: onSunlineProjectionDiagnostic,
    centerGlowFrame: onCenterGlowFrame,
    centerGlowMode: onCenterGlowMode,
    hitSpherePick: onHitSpherePick,
    globePick: onGlobePick,
    antipodeRelationArcCount: onAntipodeRelationArcCount,
    antipodeRelationFocusEvidence: onAntipodeRelationFocusEvidence,
    antipodeCityMarkerSize: onAntipodeCityMarkerSize,
  } = diagnostics;
  const activeMode = useAppStore((state) => state.activeMode);
  const minimumDistance =
    activeMode === 'crime'
      ? CRIME_MIN_CAMERA_DISTANCE
      : GLOBE_CAMERA_DISTANCE.min;
  const point = useAppStore((state) => state.point);
  const reshapedMapping = useRef<ReshapedMappingHandle | null>(null);
  const setReshapedSelectedUnitId = useAppStore(
    (state) => state.setReshapedSelectedUnitId,
  );
  const selectedCountry = useAppStore((state) => state.selectedCountry);
  const hasInteracted = useAppStore((state) => state.hasInteracted);
  const selectPoint = useAppStore((state) => state.selectPoint);
  const markMeaningfulInteraction = useAppStore(
    (state) => state.markMeaningfulInteraction,
  );
  const setSelectedCountry = useAppStore((state) => state.setSelectedCountry);
  const setHoveredCountry = useAppStore((state) => state.setHoveredCountry);
  const group = useRef<Group>(null);
  const [vectorReady, setVectorReady] = useState(false);
  const [vectorFailed, setVectorFailed] = useState(false);
  const [vectorResources, setVectorResources] =
    useState<VectorGlobeResources | null>(null);
  const { gl, invalidate } = useThree();
  const graphicsUnavailable = useAppStore(
    (state) => state.reshapedGraphicsUnavailable,
  );
  const setGraphicsUnavailable = useAppStore(
    (state) => state.setReshapedGraphicsUnavailable,
  );
  const reshapedData = reshaped?.data.data;
  const reshapedRenderable = Boolean(
    !graphicsUnavailable &&
    reshaped &&
    reshaped.data.status !== 'error' &&
    reshapedData?.ids &&
    reshapedData.inverse,
  );
  useEffect(() => {
    setGraphicsUnavailable(
      Boolean(reshaped) &&
        (gl.capabilities.maxTextureSize <
          (profile.level === 'low' ? 2048 : 4096) ||
          !(gl.getContext() instanceof WebGL2RenderingContext)),
    );
  }, [gl, profile.level, reshaped, setGraphicsUnavailable]);
  const reducedMotion = useReducedMotion();
  const countries = useMemo(() => getCountryDataset(), []);
  // Surname Atlas and Literal Names share the surface wordmark layer.
  const wordmarkMode = activeMode === 'surnames' || activeMode === 'names';
  const selectPlace = useCallback(
    (selectedPoint: GeoPoint) => {
      selectPoint(selectedPoint);
      setReshapedSelectedUnitId(reshapedMapping.current?.unitId(selectedPoint));
      setSelectedCountry(countries.findCountry(selectedPoint));
      invalidate();
    },
    [
      countries,
      selectPoint,
      setReshapedSelectedUnitId,
      setSelectedCountry,
      invalidate,
    ],
  );
  const {
    attachOrbitControls,
    handleOrbitStart,
    handleOrbitChange,
    handleOrbitEnd,
    cameraTarget,
    gestureActive: cameraGestureActiveRef,
    lastUserGestureAt,
    markerDiagnostic,
    antipodeRelationDiagnostic,
    sunlineDiagnostic,
  } = useGlobeCamera({
    groupRef: group,
    reshapedMapping,
    keyboardController,
    cameraGestureCancelRef,
    minimumDistance,
    reducedMotion,
    antipodeRelation,
    diagnostics,
    onSelect: selectPlace,
    autoRotate:
      !wordmarkMode &&
      activeMode !== 'reshaped' &&
      activeMode !== 'climate' &&
      activeMode !== 'crime' &&
      isolation?.view !== 'field' &&
      !hasInteracted &&
      !reducedMotion,
  });
  const {
    surnameLabelEntries,
    selectedWordmarkId,
    handleSelectedSurnameLabelBlocked,
  } = useWordmarkPlacement({
    wordmarkMode,
    wordmarkKey,
    mapWordmarks,
    selectedCountryId: selectedCountry?.countryId ?? null,
    vectorReady,
    vectorDetail: profile.vectorDetail,
    countries,
    manualCameraInteraction: cameraGestureActiveRef,
    lastUserGestureAt,
  });
  const handleVectorStateChange = useCallback(
    (state: VectorGlobeState, resources: VectorGlobeResources | null) => {
      setVectorReady(state === 'ready');
      setVectorFailed(state === 'error');
      setVectorResources(resources);
      onVectorStateChange(state);
      diagnostics.vectorSurface(resources?.surface.uuid ?? null);
    },
    [diagnostics, onVectorStateChange],
  );
  useEffect(() => {
    if (!vectorFailed || isolation?.view !== 'field') return;
    const frame = isolation.field.pendingFrame ?? isolation.field.frame;
    if (frame)
      isolation.field.rejectFrame(
        frame,
        new Error('City-reach land surface failed to load'),
      );
  }, [isolation, vectorFailed]);

  const relationOrigin = antipodeRelation?.origin.exactPoint ?? point;
  const relationAntipode =
    antipodeRelation?.antipode.exactPoint ?? antipodeOf(point);
  const primary = useMemo(
    () => geoToVector3(relationOrigin, 1.003),
    [relationOrigin],
  );
  const antipode = useMemo(
    () => geoToVector3(relationAntipode, 1.0035),
    [relationAntipode],
  );
  const crossSection = useMemo(
    () => createAntipodeCrossSection(primary),
    [primary],
  );
  const sunDirection = useMemo(
    () =>
      sunline ? geoToVector3(sunline.subsolarPoint).normalize() : new Vector3(),
    [sunline],
  );
  const selectedMarkerPosition = useMemo(
    () => geoToVector3(point, SUNLINE_RENDERING.selectedMarker.radius),
    [point],
  );
  const circleMarkerPosition = useMemo(
    () => geoToVector3(point, CIRCLE_RENDERING.centreMarker.radius),
    [point],
  );
  const solarMarker = useRef<Group>(null);
  const solarMarkerPosition = useMemo(
    () =>
      sunDirection.clone().multiplyScalar(SUNLINE_RENDERING.solarMarker.radius),
    [sunDirection],
  );

  useEffect(() => {
    if (!showAntipodes) return;
    markerDiagnostic.current?.request('point');
    antipodeRelationDiagnostic.current?.request('point');
    invalidate();
  }, [
    invalidate,
    point,
    showAntipodes,
    markerDiagnostic,
    antipodeRelationDiagnostic,
  ]);
  useEffect(() => {
    invalidate();
  }, [antipodeDragActive, invalidate]);
  useFrame(() => {
    if (benchmarkActive) {
      recordBenchmarkFrame(performance.now());
      invalidate();
    }
  });

  // R3F redraws when any prop of the hit sphere changes identity, so its
  // handlers must stay stable across scene renders that change nothing else.
  const handleSelect = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onHitSpherePick();
      const threshold =
        event.pointerType === 'touch'
          ? TOUCH_CLICK_DRAG_THRESHOLD_PX
          : undefined;
      if (!isSelectionGesture(event.delta, threshold)) {
        markMeaningfulInteraction();
        return;
      }
      if (!group.current) return;
      const hitPoint = vector3ToGeo(
        group.current.worldToLocal(event.point.clone()),
      );
      const selectedPoint =
        reshapedMapping.current?.inverse(hitPoint) ?? hitPoint;
      onGlobePick(selectedPoint);
      selectPlace(selectedPoint);
    },
    [
      group,
      markMeaningfulInteraction,
      onGlobePick,
      onHitSpherePick,
      selectPlace,
    ],
  );

  const handleHover = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      // OrbitControls owns pointer movement during a camera gesture. Country
      // hit-testing walks geographic polygons and offers no useful hover result
      // while the globe itself is moving.
      if (cameraGestureActiveRef.current || pointerActiveRef.current) return;
      if (!group.current) return;
      const hoverHit = vector3ToGeo(
        group.current.worldToLocal(event.point.clone()),
      );
      const hoverPoint = reshapedMapping.current?.inverse(hoverHit) ?? hoverHit;
      setHoveredCountry(countries.findCountry(hoverPoint));
    },
    [cameraGestureActiveRef, countries, pointerActiveRef, setHoveredCountry],
  );

  const clearHover = useCallback(
    () => setHoveredCountry(null),
    [setHoveredCountry],
  );

  return (
    <>
      <ambientLight
        intensity={GLOBE_RENDERING.ambient.intensity}
        color={GLOBE_RENDERING.ambient.color}
      />
      <directionalLight
        position={[-3, 2, 4]}
        intensity={GLOBE_RENDERING.directional.intensity}
        color={GLOBE_RENDERING.directional.color}
      />
      <group ref={group}>
        <mesh
          visible={false}
          onPointerEnter={onHitSpherePick}
          onClick={handleSelect}
          onPointerMove={handleHover}
          onPointerOut={clearHover}
        >
          <sphereGeometry args={[1, ...profile.sphereSegments]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {reshapedRenderable && reshaped && reshapedData ? (
          <Suspense fallback={null}>
            <ReshapedLayer
              profile={profile}
              shape={reshaped.shape}
              data={reshapedData}
              replayKey={reshaped.replayKey}
              mappingRef={reshapedMapping}
              onPatchesReady={reshaped.data.onPatchesReady}
            />
          </Suspense>
        ) : (
          <VectorGlobeLayer
            key={`vector-surface:${vectorSurfaceRetryKey}`}
            profile={profile}
            selectedCountryId={selectedCountry?.countryId ?? null}
            countryColors={countryColors}
            dragActive={antipodeDragActive}
            onStateChange={handleVectorStateChange}
            diagnostics={diagnostics}
            sunlineActive={Boolean(sunline)}
            renderSampleKey={vectorRenderSampleKey}
          />
        )}
        {vectorReady && surnameLabelEntries.length > 0 ? (
          <Suspense fallback={null}>
            <SurnameMapLabelLayer
              entries={surnameLabelEntries}
              wordmarkKey={wordmarkKey}
              selectedCountryId={selectedWordmarkId}
              cameraFocusTarget={cameraTarget}
              onLayoutChange={diagnostics.wordmarks}
              onSelectedLabelBlocked={handleSelectedSurnameLabelBlocked}
              cameraGestureActiveRef={cameraGestureActiveRef}
              pointerActiveRef={pointerActiveRef}
              globeGroupRef={group}
            />
          </Suspense>
        ) : null}
        <GlobeSurfaces
          profile={profile}
          countries={countries}
          vectorReady={vectorReady}
          vectorFailed={vectorFailed}
          reshaped={reshaped ? reshapedRenderable : null}
          showAntipodes={showAntipodes}
          antipodeDragActive={antipodeDragActive}
          sunline={Boolean(sunline)}
          diagnostics={diagnostics}
        />
        <GeographicGraticule
          sunline={Boolean(sunline)}
          lightsTheme={reshaped?.metric === 'lights'}
          reshapedMapping={reshaped ? reshapedMapping : undefined}
        />
        {sunline ? (
          <>
            <SunlineLayer
              sunDirection={sunDirection}
              solarMarkerPosition={solarMarkerPosition}
              solarMarker={solarMarker}
              reducedMotion={reducedMotion}
              sphereSegments={profile.sphereSegments}
            />
            <SunlineProjectionDiagnostic
              ref={sunlineDiagnostic}
              globeGroup={group}
              selectedPosition={selectedMarkerPosition}
              selectedSurfacePosition={primary}
              solarPosition={solarMarkerPosition}
              solarMarker={solarMarker}
              onDiagnostic={onSunlineProjectionDiagnostic}
            />
            <Marker
              position={selectedMarkerPosition}
              color={GLOBE_COLOR_CONTRACT.sunline.selected}
              centerColor={GLOBE_COLOR_CONTRACT.sunline.selected}
              role="selected"
              targetCssPixels={SUNLINE_RENDERING.selectedMarker.cssDiameter}
              renderOrder={SUNLINE_RENDERING.selectedMarker.renderOrder}
              depthTest={SUNLINE_RENDERING.selectedMarker.depthTest}
              depthWrite={SUNLINE_RENDERING.selectedMarker.depthWrite}
            />
          </>
        ) : null}
        {showAntipodes ? (
          <>
            <Marker
              position={primary}
              color={GLOBE_COLOR_CONTRACT.origin.outer}
              centerColor={GLOBE_COLOR_CONTRACT.origin.center}
              role="origin"
              point={relationOrigin}
              diagnosticHandle={markerDiagnostic}
              onDiagnostic={onMarkerDiagnostic}
            />
            <Marker
              position={antipode}
              color={GLOBE_COLOR_CONTRACT.antipode.outer}
              centerColor={GLOBE_COLOR_CONTRACT.antipode.center}
              role="antipode"
            />
            <AntipodeCrossSection section={crossSection} />
            {antipodeRelation ? (
              <Suspense fallback={null}>
                <AntipodeRelationLayer
                  ref={antipodeRelationDiagnostic}
                  relation={antipodeRelation}
                  onArcCount={onAntipodeRelationArcCount}
                  onMarkerSize={onAntipodeCityMarkerSize}
                  onFocusEvidence={onAntipodeRelationFocusEvidence}
                />
              </Suspense>
            ) : null}
            <CenterCandleGlow
              active={antipodeDragActive}
              reducedMotion={reducedMotion}
              diagnosticsEnabled={dragDiagnosticsEnabled}
              onFrame={onCenterGlowFrame}
              onMode={onCenterGlowMode}
            />
          </>
        ) : null}
        {isolation ? (
          <Suspense fallback={null}>
            <IsolationLayer isolation={isolation} />
          </Suspense>
        ) : null}
        {trueSize ? (
          <Suspense fallback={null}>
            <TrueSizeLayer profile={profile} placement={trueSize} />
          </Suspense>
        ) : null}
        {circle ? (
          <>
            <Suspense fallback={null}>
              <CircleLayer
                circle={circle}
                sphereSegments={profile.sphereSegments}
              />
            </Suspense>
            <Marker
              position={circleMarkerPosition}
              color={CIRCLE_RENDERING.centreMarker.color}
              centerColor={CIRCLE_RENDERING.centreMarker.color}
              role="selected"
              targetCssPixels={CIRCLE_RENDERING.centreMarker.cssDiameter}
              renderOrder={SUNLINE_RENDERING.selectedMarker.renderOrder}
              depthTest={SUNLINE_RENDERING.selectedMarker.depthTest}
              depthWrite={SUNLINE_RENDERING.selectedMarker.depthWrite}
            />
          </>
        ) : null}
        {activeMode === 'crime' && (
          <Suspense fallback={null}>
            <CrimeLayer />
          </Suspense>
        )}
        {climate?.dataset && vectorResources ? (
          <Suspense fallback={null}>
            <ClimateLayer
              key={`climate:${vectorRenderSampleKey}`}
              surface={vectorResources.surface}
              dataset={climate.dataset}
              selectedValue={climate.selectedValue}
              latitude={climate.latitude}
            />
          </Suspense>
        ) : null}
        {isolation?.view === 'field' &&
        isolation.field.metadata &&
        vectorResources ? (
          <Suspense fallback={null}>
            <CityReachFieldLayer
              key={`city-reach:${vectorRenderSampleKey}`}
              surface={vectorResources.surface}
              metadata={isolation.field.metadata}
              frame={isolation.field.frame}
              pendingFrame={isolation.field.pendingFrame}
              selectedOwnerIndex={
                isolation.fieldSelection?.status === 'owned'
                  ? isolation.fieldSelection.ownerIndex
                  : null
              }
              commitFrame={isolation.field.commitFrame}
              rejectFrame={isolation.field.rejectFrame}
              onRendered={diagnostics.fieldRendered}
            />
          </Suspense>
        ) : null}
      </group>
      <OrbitControls
        ref={attachOrbitControls}
        enablePan={false}
        enableDamping={false}
        minDistance={minimumDistance}
        maxDistance={GLOBE_CAMERA_DISTANCE.max}
        rotateSpeed={0.55}
        zoomSpeed={0.65}
        onStart={handleOrbitStart}
        onChange={handleOrbitChange}
        onEnd={handleOrbitEnd}
        makeDefault
      />
    </>
  );
}
