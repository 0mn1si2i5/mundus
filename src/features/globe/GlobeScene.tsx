import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import {
  useEffect,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  lazy,
  Suspense,
  type MutableRefObject,
  type Ref,
  type ComponentRef,
} from 'react';
import type {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three';
import { Quaternion, Vector3 } from 'three';
import { Color } from 'three';
import { RESHAPED_METRIC_THEMES } from '../reshaped/metrics';
import { useAppStore } from '../../state/appStore';
import {
  createCountryHighlightTexture,
  createCountryTexture,
} from './countryTexture';
import { getCountryDataset, type CountryFeature } from './countryData';
import {
  antipodeOf,
  createAntipodeCrossSection,
  createGraticuleLines,
  geoToVector3,
  vector3ToGeo,
} from './geo';
import {
  isSelectionGesture,
  rotateCameraVertically,
  TOUCH_CLICK_DRAG_THRESHOLD_PX,
} from './interaction';
import { type QualityProfile } from './quality';
import {
  ANTIPODE_DRAG_RENDERING,
  CIRCLE_RENDERING,
  GLOBE_COLOR_CONTRACT,
  GLOBE_RENDERING,
  SUNLINE_RENDERING,
} from './rendering';
import type { GeoPoint } from './geo';
import type { AntipodeRelation } from '../antipodes/relation';
import type { AntipodeRelationDiagnosticHandle } from './AntipodeRelationLayer';
import { VectorGlobeLayer, type VectorGlobeState } from './VectorGlobeLayer';
import type { VectorGlobeResources } from './vectorGlobe';
import { type SurnameLabelHiddenReason } from './surnameLabelLayout';
import {
  shrinkBlockedWordmarkSlot,
  type MapWordmarkLabel,
} from './mapWordmark';
import type { SurnameLabelSlot } from './surnameLabelSlots';
import {
  CAMERA_FOCUS_DURATION_MS,
  CRIME_MIN_CAMERA_DISTANCE,
  cameraFocusAnimationProgress,
  clampGlobeCameraDistance,
  GLOBE_CAMERA_DISTANCE,
} from './camera';
import { ignoreRaycast } from './sceneUtils';
import { useReducedMotion } from './useReducedMotion';
import { useSurnameAtlasRuntime } from './useSurnameAtlasRuntime';
import { Marker, type MarkerDiagnosticHandle } from './Marker';
import {
  SunlineLayer,
  SunlineProjectionDiagnostic,
  type SunlineDiagnosticHandle,
} from './SunlineLayer';
import { AntipodeCrossSection, CenterCandleGlow } from './AntipodeCrossSection';
import {
  formatDiagnosticCoordinate,
  type ViewportDiagnostics,
} from './viewportDiagnostics';
import {
  getSurnameCameraFocusPoint,
  SURNAME_FOCUS_RETRY_OFFSETS,
} from './surnameLabelLayout';
import type { CityReachFrame } from '../isolation/cityReachTypes';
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

export interface GlobeKeyboardController {
  rotateHorizontal: (radians: number) => void;
  rotateVertical: (radians: number) => void;
  zoom: (factor: number) => void;
  selectCenter: () => void;
  cancelCameraGesture: () => void;
}

interface OrbitControlsHandle {
  update: () => void;
  enabled: boolean;
}

const NO_COUNTRIES: readonly CountryFeature[] = [];

export interface SunlineRenderState {
  subsolarPoint: GeoPoint;
}

export interface RasterLayerVisibility {
  reshaped: boolean;
  baseSurface: boolean;
  outerShell: boolean;
  highlight: boolean;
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
  onIsolationFieldRendered: (frame: CityReachFrame) => void;
  cameraGestureCancelRef: MutableRefObject<(() => void) | null>;
  onSurnameLabelVisibilityChange: (visible: boolean) => void;
  onSurnameLabelLayoutChange: (layout: {
    entryCount: number;
    visibleCount: number;
    collisionCount: number;
    selectedHiddenReason: SurnameLabelHiddenReason | null;
    minimumCornerRadius: number;
    visibleRectangles: string;
  }) => void;
  diagnostics: ViewportDiagnostics;
  onVectorStateChange: (
    state: VectorGlobeState,
    resources: VectorGlobeResources | null,
  ) => void;
  onRasterLayerVisibilityChange: (visibility: RasterLayerVisibility) => void;
  onVectorPaletteUpdate: (version: number) => void;
  onVectorDragMaterialChange: (transparent: boolean) => void;
  onVectorDragEvidence: (alphaEvidence: string, orderEvidence: string) => void;
  onVectorSunlineHighlightChange: (evidence: string | null) => void;
  onVectorRenderEvidence: (vectorDraws: number, rendererCalls: number) => void;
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
  onIsolationFieldRendered,
  cameraGestureCancelRef,
  onSurnameLabelVisibilityChange,
  onSurnameLabelLayoutChange,
  onVectorStateChange,
  onRasterLayerVisibilityChange,
  onVectorPaletteUpdate,
  onVectorDragMaterialChange,
  onVectorDragEvidence,
  onVectorSunlineHighlightChange,
  onVectorRenderEvidence,
  vectorSurfaceRetryKey,
  vectorRenderSampleKey,
  diagnostics,
  pointerActiveRef,
}: GlobeSceneProps) {
  const {
    cameraFocusStart: onCameraFocusStart,
    userCameraMove: onUserCameraMove,
    cameraFocusAnimationStart: onCameraFocusAnimationStart,
    cameraFocusComplete: onCameraFocusComplete,
    marker: onMarkerDiagnostic,
    sunlineProjection: onSunlineProjectionDiagnostic,
    centerGlowFrame: onCenterGlowFrame,
    centerGlowMode: onCenterGlowMode,
    antipodeScene: onAntipodeSceneDiagnostic,
    antipodeLayers: onAntipodeLayerDiagnostic,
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
  const hoveredCountry = useAppStore((state) => state.hoveredCountry);
  // Wait for the final mapping instead of focusing real coordinates and then
  // jumping again as the cartogram arrives. Subscribe to the effective target
  // only: after it clears, morph transitions must not reconcile this scene
  // and schedule an unchanged draw after the final morph frame.
  const cameraTarget = useAppStore((state) =>
    state.cameraFocusIntent.source === 'shared' &&
    state.activeMode === 'reshaped' &&
    state.reshapedMorphState !== 'settled'
      ? null
      : state.cameraFocusIntent.target,
  );
  const hasInteracted = useAppStore((state) => state.hasInteracted);
  const hasMeaningfulInteraction = useAppStore(
    (state) => state.hasMeaningfulInteraction,
  );
  const selectPoint = useAppStore((state) => state.selectPoint);
  const markInteraction = useAppStore((state) => state.markInteraction);
  const markMeaningfulInteraction = useAppStore(
    (state) => state.markMeaningfulInteraction,
  );
  const setCameraFocusFree = useAppStore((state) => state.setCameraFocusFree);
  const requestCameraFocus = useAppStore((state) => state.requestCameraFocus);
  const setSelectedCountry = useAppStore((state) => state.setSelectedCountry);
  const setHoveredCountry = useAppStore((state) => state.setHoveredCountry);
  const clearCameraTarget = useAppStore((state) => state.clearCameraTarget);
  const group = useRef<Group>(null);
  const interactionStart = useRef<Vector3>(null);
  const lastUserGestureAt = useRef(0);
  const orbitControls = useRef<OrbitControlsHandle | null>(null);
  const cameraFocusAnimation = useRef<{
    target: GeoPoint;
    startedAt: number;
    startDirection: Vector3;
    targetDirection: Vector3;
  } | null>(null);
  const cameraFocusRequest = useRef<{
    target: GeoPoint;
    startedAt: number;
  } | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const cameraFocusGeneration = useRef(0);
  const cameraOwner = useRef<'idle' | 'focus' | 'user'>('idle');
  // OrbitControls and the programmatic focus animation both write to the
  // camera. Once the user starts a gesture, the gesture owns the camera until
  // the focus target is cleared from the store.
  const manualCameraInteraction = useRef(false);
  // Zustand updates and React renders are asynchronous relative to an
  // OrbitControls pointer gesture. Keep the imperative camera loop's target
  // in sync immediately so a just-cleared focus cannot reassert itself on the
  // next frame and pull the globe back in the opposite direction.
  const cameraTargetRef = useRef<GeoPoint | null>(cameraTarget);
  useEffect(() => {
    cameraTargetRef.current = cameraTarget;
  }, [cameraTarget]);
  const surnameFocusKey = useRef('');
  const surnameFocusAttempt = useRef({ countryId: '', nextOffsetIndex: 0 });
  const surnameScaleAttempt = useRef({ countryId: '', count: 0 });
  const markerDiagnostic = useRef<MarkerDiagnosticHandle>(null);
  const antipodeRelationDiagnostic =
    useRef<AntipodeRelationDiagnosticHandle>(null);
  const sunlineDiagnostic = useRef<SunlineDiagnosticHandle>(null);
  const outerShell = useRef<Mesh>(null);
  const outerMaterial = useRef<MeshStandardMaterial>(null);
  const baseSurface = useRef<Mesh>(null);
  const baseMaterial = useRef<MeshStandardMaterial>(null);
  const highlightMesh = useRef<Mesh>(null);
  const highlightMaterial = useRef<MeshBasicMaterial>(null);
  const innerWall = useRef<Mesh>(null);
  const innerMaterial = useRef<MeshBasicMaterial>(null);
  const [vectorReady, setVectorReady] = useState(false);
  const [vectorFailed, setVectorFailed] = useState(false);
  const [vectorResources, setVectorResources] =
    useState<VectorGlobeResources | null>(null);
  // Keep the gesture gate synchronous with the pointer event. React state can
  // commit after OrbitControls has already emitted its first drag frame.
  const cameraGestureActiveRef = useRef(false);
  const [surnameSlotOverrides, setSurnameSlotOverrides] = useState<
    Readonly<Record<string, SurnameLabelSlot>>
  >({});
  const { camera, gl, invalidate, size } = useThree();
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
  const surnameOverrideKey = `${selectedCountry?.countryId ?? ''}:${wordmarkKey}:${size.width}:${size.height}`;
  const clearCameraFocus = useCallback(() => {
    cameraFocusGeneration.current += 1;
    if (focusFrameRef.current !== null) {
      cancelAnimationFrame(focusFrameRef.current);
      focusFrameRef.current = null;
    }
    cameraFocusRequest.current = null;
    cameraFocusAnimation.current = null;
    cameraTargetRef.current = null;
    cameraOwner.current = 'idle';
    manualCameraInteraction.current = false;
    interactionStart.current = null;
    cameraGestureActiveRef.current = false;
    if (orbitControls.current) orbitControls.current.enabled = true;
    clearCameraTarget();
  }, [clearCameraTarget]);
  useEffect(() => {
    cameraGestureCancelRef.current = clearCameraFocus;
    return () => {
      if (cameraGestureCancelRef.current === clearCameraFocus) {
        cameraGestureCancelRef.current = null;
      }
    };
  }, [cameraGestureCancelRef, clearCameraFocus]);
  const onCameraFocusStartRef = useRef(onCameraFocusStart);
  const onCameraFocusAnimationStartRef = useRef(onCameraFocusAnimationStart);
  const invalidateRef = useRef(invalidate);
  useEffect(() => {
    onCameraFocusStartRef.current = onCameraFocusStart;
    onCameraFocusAnimationStartRef.current = onCameraFocusAnimationStart;
    invalidateRef.current = invalidate;
  }, [invalidate, onCameraFocusAnimationStart, onCameraFocusStart]);
  const reducedMotion = useReducedMotion();
  const maxAnisotropy = gl.capabilities.getMaxAnisotropy();
  const countries = useMemo(() => getCountryDataset(), []);
  // Surname Atlas and Literal Names share the surface wordmark layer.
  const wordmarkMode = activeMode === 'surnames' || activeMode === 'names';
  const surnameRuntime = useSurnameAtlasRuntime(wordmarkMode);
  const selectedSurnameMapLabel = useMemo(
    () =>
      mapWordmarks.find(
        (label) => label.countryId === selectedCountry?.countryId,
      ) ?? null,
    [selectedCountry?.countryId, mapWordmarks],
  );
  const surnameAnchor = useMemo(
    () =>
      selectedSurnameMapLabel && surnameRuntime
        ? surnameRuntime.getCountryLabelAnchorForId(
            selectedSurnameMapLabel.countryId,
          )
        : null,
    [selectedSurnameMapLabel, surnameRuntime],
  );
  const renderedCountriesById = useMemo(
    () =>
      new Map(
        countries.countries.features.map((feature) => [
          feature.properties.countryId,
          feature,
        ]),
      ),
    [countries],
  );
  const surnameLabelEntries = useMemo(() => {
    // Do not block the vector asset request on the CPU geometry pass. The
    // labels are mounted only after the vector surface is ready, so computing
    // them before that point only delays the ready signal.
    if (!vectorReady || !surnameRuntime) return [];
    return mapWordmarks.flatMap((label) => {
      // A country absent from the coarse surface cannot carry a land label.
      if (
        profile.vectorDetail === '110m' &&
        !renderedCountriesById.has(label.countryId)
      )
        return [];
      const anchor = surnameRuntime.getCountryLabelAnchorForId(label.countryId);
      if (!anchor) return [];
      const wordmark = label.wordmark;
      if (!wordmark) return [];
      const slot =
        (surnameSlotOverrides[`${surnameOverrideKey}:${label.countryId}`]
          ?.layout === wordmark.layout
          ? surnameSlotOverrides[`${surnameOverrideKey}:${label.countryId}`]
          : null) ??
        surnameRuntime.chooseSurnameLabelSlot(
          label.countryId,
          anchor,
          wordmark,
          NO_COUNTRIES,
        );
      if (
        !slot ||
        !surnameRuntime.isSurnameLabelSlotOnRenderedLand(
          slot,
          label.countryId,
          profile.vectorDetail,
          renderedCountriesById,
        )
      ) {
        return [];
      }
      return [
        {
          label,
          anchor,
          slot,
          wordmark,
        },
      ];
    });
  }, [
    profile.vectorDetail,
    renderedCountriesById,
    mapWordmarks,
    surnameRuntime,
    surnameSlotOverrides,
    surnameOverrideKey,
    vectorReady,
  ]);
  const selectedSurnameSlot = useMemo(
    () =>
      surnameLabelEntries.find(
        (entry) => entry.label.countryId === selectedCountry?.countryId,
      )?.slot ?? null,
    [selectedCountry?.countryId, surnameLabelEntries],
  );
  useEffect(() => {
    if (!wordmarkMode) {
      surnameFocusKey.current = '';
      surnameFocusAttempt.current = { countryId: '', nextOffsetIndex: 0 };
      surnameScaleAttempt.current = { countryId: '', count: 0 };
      return;
    }
    if (
      !selectedSurnameMapLabel ||
      !surnameAnchor ||
      surnameFocusKey.current === selectedSurnameMapLabel.countryId
    ) {
      return;
    }
    surnameFocusKey.current = selectedSurnameMapLabel.countryId;
    surnameFocusAttempt.current = {
      countryId: selectedSurnameMapLabel.countryId,
      nextOffsetIndex: 0,
    };
    surnameScaleAttempt.current = {
      countryId: selectedSurnameMapLabel.countryId,
      count: 0,
    };
    requestCameraFocus(
      getSurnameCameraFocusPoint(
        selectedSurnameSlot?.center ?? surnameAnchor.point,
        typeof window !== 'undefined' && window.innerWidth <= 760 ? 18 : 0,
      ),
    );
  }, [
    wordmarkMode,
    requestCameraFocus,
    selectedSurnameMapLabel,
    selectedSurnameSlot,
    surnameAnchor,
  ]);
  const handleSelectedSurnameLabelBlocked = useCallback(() => {
    const compactViewport = window.innerWidth <= 760;
    const userGestureRecentlyEnded =
      performance.now() - lastUserGestureAt.current < 6000;
    const userOwnsCamera =
      manualCameraInteraction.current ||
      hasMeaningfulInteraction ||
      userGestureRecentlyEnded;
    if (
      userOwnsCamera &&
      wordmarkMode &&
      selectedSurnameMapLabel &&
      selectedSurnameSlot
    ) {
      const scaleAttempt = surnameScaleAttempt.current;
      if (scaleAttempt.countryId !== selectedSurnameMapLabel.countryId) {
        scaleAttempt.countryId = selectedSurnameMapLabel.countryId;
        scaleAttempt.count = 0;
      }
      if (scaleAttempt.count < 4) {
        scaleAttempt.count += 1;
        setSurnameSlotOverrides((current) => ({
          ...current,
          [`${surnameOverrideKey}:${selectedSurnameMapLabel.countryId}`]:
            shrinkBlockedWordmarkSlot(selectedSurnameSlot),
        }));
        return;
      }
    }
    if (
      wordmarkMode &&
      selectedSurnameMapLabel &&
      surnameAnchor &&
      selectedSurnameSlot &&
      (!compactViewport ||
        manualCameraInteraction.current ||
        hasMeaningfulInteraction ||
        userGestureRecentlyEnded)
    ) {
      const selectedWordmark = selectedSurnameMapLabel.wordmark;
      const candidate =
        selectedWordmark && surnameRuntime
          ? surnameRuntime.chooseAlternativeSurnameLabelSlot(
              selectedSurnameMapLabel.countryId,
              surnameAnchor,
              selectedWordmark,
              NO_COUNTRIES,
              selectedSurnameSlot,
            )
          : null;
      const alternate =
        candidate &&
        surnameRuntime?.isSurnameLabelSlotOnRenderedLand(
          candidate,
          selectedSurnameMapLabel.countryId,
          profile.vectorDetail,
          renderedCountriesById,
        )
          ? candidate
          : null;
      if (alternate) {
        surnameFocusAttempt.current.nextOffsetIndex = 0;
        setSurnameSlotOverrides((current) => ({
          ...current,
          [`${surnameOverrideKey}:${selectedSurnameMapLabel.countryId}`]:
            alternate,
        }));
        if (
          !manualCameraInteraction.current &&
          !hasMeaningfulInteraction &&
          !userGestureRecentlyEnded
        ) {
          requestCameraFocus(getSurnameCameraFocusPoint(alternate.center));
        }
        return;
      }
    }
    // On compact layouts the header and intro occupy the upper half of the
    // globe canvas. Re-center the selected country below that shell before
    // spending time evaluating alternate slots; otherwise each candidate can
    // be individually safe yet still land under the same full-width panel.
    if (
      compactViewport &&
      wordmarkMode &&
      !manualCameraInteraction.current &&
      !hasMeaningfulInteraction &&
      !userGestureRecentlyEnded &&
      selectedSurnameMapLabel &&
      surnameAnchor
    ) {
      const offset =
        SURNAME_FOCUS_RETRY_OFFSETS[
          surnameFocusAttempt.current.nextOffsetIndex
        ] ?? null;
      if (offset !== null) {
        surnameFocusAttempt.current.nextOffsetIndex += 1;
        requestCameraFocus(
          getSurnameCameraFocusPoint(
            selectedSurnameSlot?.center ?? surnameAnchor.point,
            Math.abs(offset),
          ),
        );
        return;
      }
    }
    if (
      !wordmarkMode ||
      manualCameraInteraction.current ||
      hasMeaningfulInteraction ||
      userGestureRecentlyEnded ||
      !selectedSurnameMapLabel ||
      !surnameAnchor ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const attempt = surnameFocusAttempt.current;
    if (attempt.countryId !== selectedSurnameMapLabel.countryId) return;
    const offset = SURNAME_FOCUS_RETRY_OFFSETS[attempt.nextOffsetIndex] ?? null;
    if (offset === null) return;
    attempt.nextOffsetIndex += 1;
    requestCameraFocus(
      getSurnameCameraFocusPoint(
        selectedSurnameSlot?.center ?? surnameAnchor.point,
        offset,
      ),
    );
  }, [
    hasMeaningfulInteraction,
    profile.vectorDetail,
    renderedCountriesById,
    requestCameraFocus,
    selectedSurnameMapLabel,
    selectedSurnameSlot,
    surnameOverrideKey,
    surnameRuntime,
    setSurnameSlotOverrides,
    surnameAnchor,
    wordmarkMode,
  ]);
  const texture = useMemo(
    () => createCountryTexture(countries, profile.textureWidth, maxAnisotropy),
    [countries, profile.textureWidth, maxAnisotropy],
  );
  const highlights = useMemo(
    () =>
      createCountryHighlightTexture(
        countries,
        profile.textureWidth,
        maxAnisotropy,
      ),
    [countries, profile.textureWidth, maxAnisotropy],
  );
  const handleVectorStateChange = useCallback(
    (state: VectorGlobeState, resources: VectorGlobeResources | null) => {
      setVectorReady(state === 'ready');
      setVectorFailed(state === 'error');
      setVectorResources(resources);
      onVectorStateChange(state, resources);
    },
    [onVectorStateChange],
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
  const sunLightPosition = useMemo(
    () => sunDirection.clone().multiplyScalar(4),
    [sunDirection],
  );
  const solarMarkerPosition = useMemo(
    () =>
      sunDirection.clone().multiplyScalar(SUNLINE_RENDERING.solarMarker.radius),
    [sunDirection],
  );

  useImperativeHandle(keyboardController, () => {
    function finishCameraMove() {
      manualCameraInteraction.current = true;
      cameraFocusAnimation.current = null;
      cameraFocusRequest.current = null;
      cameraTargetRef.current = null;
      cameraOwner.current = 'idle';
      if (orbitControls.current) orbitControls.current.enabled = true;
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      // Keep OrbitControls' cached spherical state aligned with keyboard and
      // programmatic camera moves before the next pointer gesture takes over.
      orbitControls.current?.update();
      markerDiagnostic.current?.request('interaction');
      antipodeRelationDiagnostic.current?.request('interaction');
      sunlineDiagnostic.current?.request('interaction');
      onCameraFocusStart();
      setCameraFocusFree();
      manualCameraInteraction.current = false;
      markMeaningfulInteraction();
      invalidate();
    }

    return {
      rotateHorizontal(radians) {
        camera.position.applyAxisAngle(new Vector3(0, 1, 0), radians);
        finishCameraMove();
      },
      rotateVertical(radians) {
        rotateCameraVertically(camera.position, radians);
        finishCameraMove();
      },
      zoom(factor) {
        camera.position.setLength(
          clampGlobeCameraDistance(
            camera.position.length() * factor,
            minimumDistance,
          ),
        );
        finishCameraMove();
      },
      selectCenter() {
        if (!group.current) return;
        const hit = vector3ToGeo(
          group.current.worldToLocal(camera.position.clone()).normalize(),
        );
        const center = reshapedMapping.current?.inverse(hit) ?? hit;
        selectPoint(center);
        setReshapedSelectedUnitId(
          reshapedMapping.current
            ? reshapedMapping.current.unitId(center)
            : undefined,
        );
        setSelectedCountry(countries.findCountry(center));
        invalidate();
      },
      cancelCameraGesture: clearCameraFocus,
    };
  }, [
    minimumDistance,
    camera,
    countries,
    invalidate,
    markMeaningfulInteraction,
    onCameraFocusStart,
    selectPoint,
    setReshapedSelectedUnitId,
    setSelectedCountry,
    setCameraFocusFree,
    clearCameraFocus,
  ]);

  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => highlights.texture.dispose(), [highlights]);
  useEffect(() => {
    if (!cameraTarget) {
      cameraFocusGeneration.current += 1;
      if (focusFrameRef.current !== null) {
        cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = null;
      }
      cameraFocusRequest.current = null;
      cameraFocusAnimation.current = null;
      cameraTargetRef.current = null;
      if (cameraOwner.current === 'focus') cameraOwner.current = 'idle';
      if (cameraOwner.current !== 'user' && orbitControls.current) {
        orbitControls.current.enabled = true;
      }
      return;
    }
    if (manualCameraInteraction.current) return;
    const generation = ++cameraFocusGeneration.current;
    cameraTargetRef.current = cameraTarget;
    manualCameraInteraction.current = false;
    cameraOwner.current = 'focus';
    if (orbitControls.current) orbitControls.current.enabled = false;
    cameraFocusRequest.current = {
      target: cameraTarget,
      startedAt: performance.now(),
    };
    onCameraFocusAnimationStartRef.current(
      cameraFocusRequest.current.startedAt,
    );
    const startedAt = cameraFocusRequest.current.startedAt;
    const requestFocusFrame = (timestamp: number) => {
      invalidateRef.current();
      if (
        generation !== cameraFocusGeneration.current ||
        cameraOwner.current !== 'focus'
      ) {
        focusFrameRef.current = null;
        return;
      }
      if (timestamp - startedAt <= CAMERA_FOCUS_DURATION_MS) {
        focusFrameRef.current = requestAnimationFrame(requestFocusFrame);
      } else {
        focusFrameRef.current = null;
      }
    };
    focusFrameRef.current = requestAnimationFrame(requestFocusFrame);
    return () => {
      if (focusFrameRef.current !== null) {
        cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = null;
      }
    };
  }, [cameraTarget]);
  useEffect(() => {
    if (!showAntipodes) return;
    markerDiagnostic.current?.request('point');
    antipodeRelationDiagnostic.current?.request('point');
    invalidate();
  }, [invalidate, point, showAntipodes]);
  useEffect(() => {
    invalidate();
  }, [antipodeDragActive, invalidate]);
  useEffect(() => {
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
    vectorReady,
  ]);
  useEffect(() => {
    if (vectorReady || reshapedRenderable) return;
    highlights.update(
      hoveredCountry?.countryId ?? null,
      selectedCountry?.countryId ?? null,
    );
    invalidate();
  }, [
    highlights,
    hoveredCountry?.countryId,
    invalidate,
    selectedCountry?.countryId,
    reshapedRenderable,
    vectorReady,
  ]);
  useEffect(() => {
    onRasterLayerVisibilityChange({
      reshaped: reshapedRenderable,
      baseSurface: baseSurface.current?.visible ?? false,
      outerShell: outerShell.current?.visible ?? false,
      highlight: highlightMesh.current?.visible ?? false,
    });
  }, [
    antipodeDragActive,
    onRasterLayerVisibilityChange,
    reshapedRenderable,
    vectorReady,
  ]);

  useFrame((_, delta) => {
    const activeCameraTarget = cameraTargetRef.current;
    if (benchmarkActive) {
      recordBenchmarkFrame(performance.now());
      invalidate();
    }
    if (
      !wordmarkMode &&
      activeMode !== 'reshaped' &&
      activeMode !== 'climate' &&
      activeMode !== 'crime' &&
      isolation?.view !== 'field' &&
      !hasInteracted &&
      !manualCameraInteraction.current &&
      !reducedMotion &&
      group.current
    ) {
      group.current.rotation.y += delta * 0.035;
      invalidate();
    }
    if (
      activeCameraTarget &&
      !manualCameraInteraction.current &&
      cameraOwner.current !== 'user' &&
      group.current
    ) {
      const cameraDistance = clampGlobeCameraDistance(
        camera.position.length(),
        minimumDistance,
      );
      const currentDirection = camera.position.clone().normalize();
      if (cameraFocusAnimation.current?.target !== activeCameraTarget) {
        cameraFocusAnimation.current = {
          target: activeCameraTarget,
          startedAt:
            cameraFocusRequest.current?.target === activeCameraTarget
              ? cameraFocusRequest.current.startedAt
              : performance.now(),
          startDirection: currentDirection,
          targetDirection: geoToVector3(
            reshapedMapping.current?.forward(activeCameraTarget) ??
              activeCameraTarget,
          )
            .applyQuaternion(group.current.quaternion)
            .normalize(),
        };
      }
      const animation = cameraFocusAnimation.current;
      animation.targetDirection
        .copy(
          geoToVector3(
            reshapedMapping.current?.forward(activeCameraTarget) ??
              activeCameraTarget,
          ),
        )
        .applyQuaternion(group.current.quaternion)
        .normalize();
      const { progress, complete } = cameraFocusAnimationProgress(
        animation.startedAt,
        performance.now(),
      );
      const targetDirection = animation.targetDirection;
      const remaining = currentDirection.angleTo(targetDirection);
      if (complete || remaining < 0.003 || reducedMotion) {
        camera.position.copy(targetDirection.multiplyScalar(cameraDistance));
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        orbitControls.current?.update();
        markerDiagnostic.current?.request('camera-focus');
        antipodeRelationDiagnostic.current?.request(
          'camera-focus',
          activeCameraTarget,
        );
        sunlineDiagnostic.current?.request('camera-focus');
        onCameraFocusComplete(
          vector3ToGeo(
            group.current.worldToLocal(camera.position.clone()).normalize(),
          ),
          reducedMotion ? 'instant' : 'animated',
          performance.now() - animation.startedAt,
        );
        const originCity =
          antipodeRelation?.origin.nearestMajorCity?.city.point;
        const antipodeCity =
          antipodeRelation?.antipode.nearestMajorCity?.city.point;
        const matchesTarget = (candidate: GeoPoint | undefined) =>
          candidate?.latitude === activeCameraTarget.latitude &&
          candidate.longitude === activeCameraTarget.longitude;
        const focusedSide =
          matchesTarget(relationOrigin) || matchesTarget(originCity)
            ? antipodeRelation?.origin
            : matchesTarget(relationAntipode) || matchesTarget(antipodeCity)
              ? antipodeRelation?.antipode
              : null;
        if (focusedSide?.nearestMajorCity) {
          const focusedCity = matchesTarget(
            focusedSide.nearestMajorCity.city.point,
          );
          const markerPoint = focusedCity
            ? focusedSide.nearestMajorCity.city.point
            : focusedSide.exactPoint;
          const markerRadius = focusedCity
            ? 1.021
            : focusedSide === antipodeRelation?.antipode
              ? 1.0035
              : 1.003;
          group.current.updateWorldMatrix(true, false);
          camera.updateMatrixWorld();
          const markerWorld = geoToVector3(
            markerPoint,
            markerRadius,
          ).applyMatrix4(group.current.matrixWorld);
          const marker = markerWorld.clone().project(camera);
          const markerFrontFacing =
            markerWorld
              .clone()
              .normalize()
              .dot(camera.position.clone().sub(markerWorld)) > 0;
          const inViewport = (projected: Vector3) =>
            projected.z >= -1 &&
            projected.z <= 1 &&
            Math.abs(projected.x) <= 1 &&
            Math.abs(projected.y) <= 1;
          onAntipodeRelationFocusEvidence(
            `markerTarget:${formatDiagnosticCoordinate(markerPoint.latitude)},${formatDiagnosticCoordinate(markerPoint.longitude)},markerRadius:${markerRadius},markerFrontFacing:${markerFrontFacing},markerInViewport:${inViewport(marker)}`,
          );
        }
        clearCameraTarget(activeCameraTarget);
        cameraTargetRef.current = null;
        cameraFocusRequest.current = null;
        cameraFocusAnimation.current = null;
        cameraOwner.current = 'idle';
        if (orbitControls.current) orbitControls.current.enabled = true;
      } else {
        const rotation = new Quaternion().setFromUnitVectors(
          animation.startDirection,
          targetDirection,
        );
        const partial = new Quaternion().slerp(rotation, progress);
        camera.position
          .copy(animation.startDirection.clone().applyQuaternion(partial))
          .multiplyScalar(cameraDistance);
      }
      camera.lookAt(0, 0, 0);
      orbitControls.current?.update();
      invalidate();
    }
  });

  const handleOrbitStart = useCallback(() => {
    lastUserGestureAt.current = performance.now();
    interactionStart.current = camera.position.clone();
    manualCameraInteraction.current = true;
    cameraFocusGeneration.current += 1;
    cameraOwner.current = 'user';
    cameraGestureActiveRef.current = true;
    if (focusFrameRef.current !== null) {
      cancelAnimationFrame(focusFrameRef.current);
      focusFrameRef.current = null;
    }
    cameraFocusAnimation.current = null;
    cameraFocusRequest.current = null;
    cameraTargetRef.current = null;
    if (orbitControls.current) orbitControls.current.enabled = true;
    onCameraFocusStart();
    clearCameraTarget();
    markInteraction();
  }, [camera, clearCameraTarget, markInteraction, onCameraFocusStart]);

  const handleOrbitChange = useCallback(() => {
    invalidate();
  }, [invalidate]);

  const handleOrbitEnd = useCallback(() => {
    lastUserGestureAt.current = performance.now();
    if (
      interactionStart.current &&
      interactionStart.current.distanceToSquared(camera.position) > 1e-8
    ) {
      markMeaningfulInteraction();
      setCameraFocusFree();
      onUserCameraMove();
    }
    manualCameraInteraction.current = false;
    cameraFocusGeneration.current += 1;
    cameraTargetRef.current = null;
    clearCameraTarget();
    cameraOwner.current = 'idle';
    cameraGestureActiveRef.current = false;
    interactionStart.current = null;
    markerDiagnostic.current?.request('interaction');
    antipodeRelationDiagnostic.current?.request('interaction');
    sunlineDiagnostic.current?.request('interaction');
    invalidate();
  }, [
    camera,
    clearCameraTarget,
    invalidate,
    markMeaningfulInteraction,
    onUserCameraMove,
    setCameraFocusFree,
  ]);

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
      selectPoint(selectedPoint);
      setReshapedSelectedUnitId(
        reshapedMapping.current
          ? reshapedMapping.current.unitId(selectedPoint)
          : undefined,
      );
      setSelectedCountry(countries.findCountry(selectedPoint));
      invalidate();
    },
    [
      countries,
      invalidate,
      markMeaningfulInteraction,
      onGlobePick,
      onHitSpherePick,
      selectPoint,
      setReshapedSelectedUnitId,
      setSelectedCountry,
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
    [countries, pointerActiveRef, setHoveredCountry],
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
        {sunline ? (
          <directionalLight
            position={sunLightPosition}
            intensity={0.28}
            color="#f1d69a"
          />
        ) : null}
        <mesh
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
            hoveredCountryId={hoveredCountry?.countryId ?? null}
            selectedCountryId={selectedCountry?.countryId ?? null}
            countryColors={countryColors}
            dragActive={antipodeDragActive}
            onStateChange={handleVectorStateChange}
            onPaletteUpdate={onVectorPaletteUpdate}
            onDragMaterialChange={onVectorDragMaterialChange}
            onDragEvidence={onVectorDragEvidence}
            sunlineActive={Boolean(sunline)}
            onSunlineHighlightChange={onVectorSunlineHighlightChange}
            onRenderEvidence={onVectorRenderEvidence}
            renderSampleKey={vectorRenderSampleKey}
          />
        )}
        {vectorReady && surnameLabelEntries.length > 0 ? (
          <Suspense fallback={null}>
            <SurnameMapLabelLayer
              key={`surname-label-layer:${wordmarkKey}`}
              entries={surnameLabelEntries}
              wordmarkKey={wordmarkKey}
              selectedCountryId={selectedCountry?.countryId ?? null}
              cameraFocusTarget={cameraTarget}
              onVisibilityChange={onSurnameLabelVisibilityChange}
              onLayoutChange={onSurnameLabelLayoutChange}
              onSelectedLabelBlocked={handleSelectedSurnameLabelBlocked}
              cameraGestureActiveRef={cameraGestureActiveRef}
              pointerActiveRef={pointerActiveRef}
              globeGroupRef={group}
            />
          </Suspense>
        ) : null}
        <mesh
          ref={baseSurface}
          visible={!reshapedRenderable && !vectorReady && !antipodeDragActive}
          renderOrder={0}
          raycast={ignoreRaycast}
        >
          <sphereGeometry args={[1, ...profile.sphereSegments]} />
          <meshStandardMaterial
            ref={baseMaterial}
            map={texture}
            roughness={GLOBE_RENDERING.material.roughness}
            metalness={GLOBE_RENDERING.material.metalness}
            depthTest
            depthWrite
          />
        </mesh>
        <mesh
          ref={outerShell}
          visible={!reshapedRenderable && !vectorReady && antipodeDragActive}
          renderOrder={ANTIPODE_DRAG_RENDERING.outerShell.renderOrder}
          raycast={ignoreRaycast}
        >
          <sphereGeometry args={[1, ...profile.sphereSegments]} />
          <meshStandardMaterial
            ref={outerMaterial}
            map={texture}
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
          ref={innerWall}
          visible={antipodeDragActive}
          scale={ANTIPODE_DRAG_RENDERING.innerWall.radius}
          renderOrder={ANTIPODE_DRAG_RENDERING.innerWall.renderOrder}
          raycast={ignoreRaycast}
        >
          <sphereGeometry args={[1, ...profile.sphereSegments]} />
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
          ref={highlightMesh}
          visible={!reshapedRenderable && !vectorReady}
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
          <sphereGeometry args={[1, ...profile.sphereSegments]} />
          <meshBasicMaterial
            ref={highlightMaterial}
            map={highlights.texture}
            transparent
            depthTest
            depthWrite={false}
          />
        </mesh>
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
              sphereSegments={profile.sphereSegments}
            />
            <SunlineProjectionDiagnostic
              ref={sunlineDiagnostic}
              globeGroup={group}
              selectedPosition={selectedMarkerPosition}
              selectedSurfacePosition={primary}
              solarPosition={solarMarkerPosition}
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
              onRendered={onIsolationFieldRendered}
            />
          </Suspense>
        ) : null}
      </group>
      <OrbitControls
        ref={(controls) => {
          orbitControls.current = controls;
        }}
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

function GeographicGraticule({
  sunline,
  lightsTheme,
  reshapedMapping,
}: {
  sunline: boolean;
  lightsTheme: boolean;
  reshapedMapping?: MutableRefObject<ReshapedMappingHandle | null>;
}) {
  const lines = useMemo(
    () => createGraticuleLines(sunline ? 1.018 : 1.006),
    [sunline],
  );
  const lineRefs = useRef<(ComponentRef<typeof Line> | null)[]>([]);
  const [color] = useState(() => new Color());
  const [targetColor] = useState(() => new Color());
  useFrame(() => {
    const theme = reshapedMapping?.current?.theme();
    if (!theme) return;
    color
      .set(RESHAPED_METRIC_THEMES[theme.from].graticule)
      .lerp(
        targetColor.set(RESHAPED_METRIC_THEMES[theme.to].graticule),
        theme.t,
      );
    const opacity =
      (theme.from === 'lights' ? 0.28 : GLOBE_RENDERING.graticule.opacity) *
        (1 - theme.t) +
      (theme.to === 'lights' ? 0.28 : GLOBE_RENDERING.graticule.opacity) *
        theme.t;
    for (const line of lineRefs.current)
      if (line) {
        line.material.color.copy(color);
        line.material.opacity = opacity;
      }
  });

  return lines.map((line, index) => (
    <Line
      ref={(value) => {
        lineRefs.current[index] = value;
      }}
      key={`${line.kind}-${line.coordinate}`}
      points={line.points}
      color={lightsTheme ? '#718096' : GLOBE_RENDERING.graticule.color}
      lineWidth={line.coordinate === 0 ? 0.85 : 0.55}
      transparent
      opacity={
        sunline ? 0.42 : lightsTheme ? 0.28 : GLOBE_RENDERING.graticule.opacity
      }
      depthTest
      renderOrder={3}
    />
  ));
}
