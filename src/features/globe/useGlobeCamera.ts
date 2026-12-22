import { useFrame, useThree } from '@react-three/fiber';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type Ref,
  type RefObject,
} from 'react';
import { Quaternion, Vector3, type Group, type Camera } from 'three';
import { useAppStore } from '../../state/appStore';
import type { AntipodeRelation } from '../antipodes/relation';
import type { AntipodeRelationDiagnosticHandle } from './AntipodeRelationLayer';
import {
  cameraFocusAnimationProgress,
  clampGlobeCameraDistance,
} from './camera';
import { geoToVector3, vector3ToGeo, type GeoPoint } from './geo';
import { rotateCameraVertically } from './interaction';
import type { MarkerDiagnosticHandle } from './Marker';
import type { ReshapedMappingHandle } from './ReshapedLayer';
import type { SunlineDiagnosticHandle } from './SunlineLayer';
import {
  formatDiagnosticCoordinate,
  type ViewportDiagnostics,
} from './viewportDiagnostics';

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

interface FocusAnimation {
  target: GeoPoint;
  startedAt: number;
  startDirection: Vector3;
  localDirection: Vector3;
  targetDirection: Vector3;
  rotation: Quaternion;
  partial: Quaternion;
}

interface CameraOptions {
  groupRef: RefObject<Group | null>;
  reshapedMapping: RefObject<ReshapedMappingHandle | null>;
  keyboardController: Ref<GlobeKeyboardController>;
  cameraGestureCancelRef: RefObject<(() => void) | null>;
  minimumDistance: number;
  reducedMotion: boolean;
  autoRotate: boolean;
  antipodeRelation: AntipodeRelation | null;
  diagnostics: ViewportDiagnostics;
  onSelect: (point: GeoPoint) => void;
}

/** Orbit gestures, keys and programmatic focus share one camera. A gesture
 * cancels the active animation synchronously, before OrbitControls handles it. */
export function useGlobeCamera({
  groupRef,
  reshapedMapping,
  keyboardController,
  cameraGestureCancelRef,
  minimumDistance,
  reducedMotion,
  autoRotate,
  antipodeRelation,
  diagnostics,
  onSelect,
}: CameraOptions) {
  const { camera, invalidate } = useThree();
  const orbitControls = useRef<OrbitControlsHandle | null>(null);
  const interactionStart = useRef<Vector3 | null>(null);
  const gestureActive = useRef(false);
  const lastUserGestureAt = useRef(0);
  const focus = useRef<FocusAnimation | null>(null);
  const markerDiagnostic = useRef<MarkerDiagnosticHandle>(null);
  const antipodeRelationDiagnostic =
    useRef<AntipodeRelationDiagnosticHandle>(null);
  const sunlineDiagnostic = useRef<SunlineDiagnosticHandle>(null);

  // Wait for the final mapping before centring a shared cartogram point.
  const cameraTarget = useAppStore((state) =>
    state.cameraFocusIntent.source === 'shared' &&
    state.activeMode === 'reshaped' &&
    state.reshapedMorphState !== 'settled'
      ? null
      : state.cameraFocusIntent.target,
  );

  const stopFocus = useCallback(() => {
    focus.current = null;
    if (orbitControls.current) orbitControls.current.enabled = true;
  }, []);
  const cancelCameraGesture = useCallback(() => {
    stopFocus();
    gestureActive.current = false;
    interactionStart.current = null;
    useAppStore.getState().clearCameraTarget();
  }, [stopFocus]);
  useEffect(() => {
    cameraGestureCancelRef.current = cancelCameraGesture;
    return () => {
      if (cameraGestureCancelRef.current === cancelCameraGesture)
        cameraGestureCancelRef.current = null;
    };
  }, [cameraGestureCancelRef, cancelCameraGesture]);

  useEffect(() => {
    if (!cameraTarget) {
      stopFocus();
      return;
    }
    if (
      gestureActive.current ||
      cameraTarget !== useAppStore.getState().cameraFocusIntent.target
    )
      return;
    if (orbitControls.current) orbitControls.current.enabled = false;
    const startedAt = performance.now();
    focus.current = {
      target: cameraTarget,
      startedAt,
      startDirection: camera.position.clone().normalize(),
      localDirection: geoToVector3(cameraTarget),
      targetDirection: new Vector3(),
      rotation: new Quaternion(),
      partial: new Quaternion(),
    };
    diagnostics.cameraFocusAnimationStart(startedAt);
    // Kick off one demand frame. The frame callback requests its successor
    // only until the movement finishes or the user takes control.
    invalidate();
  }, [camera, cameraTarget, diagnostics, invalidate, stopFocus]);

  useFrame((_, delta) => {
    const animation = focus.current;
    const globe = groupRef.current;
    if (!globe || gestureActive.current) return;
    if (autoRotate) {
      globe.rotation.y += delta * 0.035;
      invalidate();
    }
    if (!animation) return;
    const {
      target,
      startedAt,
      startDirection,
      targetDirection,
      rotation,
      partial,
    } = animation;
    const distance = clampGlobeCameraDistance(
      camera.position.length(),
      minimumDistance,
    );
    const mapped = reshapedMapping.current?.forward(target);
    targetDirection
      .copy(mapped ? geoToVector3(mapped) : animation.localDirection)
      .applyQuaternion(globe.quaternion)
      .normalize();
    const { progress, complete } = cameraFocusAnimationProgress(
      startedAt,
      performance.now(),
    );
    const arrived =
      complete ||
      reducedMotion ||
      camera.position.angleTo(targetDirection) < 0.003;
    if (arrived) camera.position.copy(targetDirection).multiplyScalar(distance);
    else {
      rotation.setFromUnitVectors(startDirection, targetDirection);
      partial.identity().slerp(rotation, progress);
      camera.position
        .copy(startDirection)
        .applyQuaternion(partial)
        .multiplyScalar(distance);
    }
    camera.lookAt(0, 0, 0);
    orbitControls.current?.update();
    if (arrived) {
      camera.updateMatrixWorld();
      markerDiagnostic.current?.request('camera-focus');
      antipodeRelationDiagnostic.current?.request('camera-focus', target);
      sunlineDiagnostic.current?.request('camera-focus');
      diagnostics.cameraFocusComplete(
        vector3ToGeo(globe.worldToLocal(camera.position.clone()).normalize()),
        reducedMotion ? 'instant' : 'animated',
        performance.now() - startedAt,
      );
      if (antipodeRelation)
        recordFocusedMarker(
          antipodeRelation,
          target,
          globe,
          camera,
          diagnostics,
        );
      stopFocus();
      useAppStore.getState().clearCameraTarget(target);
    }
    invalidate();
  });

  const sampleInteraction = useCallback(() => {
    markerDiagnostic.current?.request('interaction');
    antipodeRelationDiagnostic.current?.request('interaction');
    sunlineDiagnostic.current?.request('interaction');
    invalidate();
  }, [invalidate]);
  useImperativeHandle(keyboardController, () => {
    function finishCameraMove() {
      stopFocus();
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      orbitControls.current?.update();
      diagnostics.cameraFocusStart();
      const store = useAppStore.getState();
      store.setCameraFocusFree();
      store.markMeaningfulInteraction();
      sampleInteraction();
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
        if (!groupRef.current) return;
        const hit = vector3ToGeo(
          groupRef.current.worldToLocal(camera.position.clone()).normalize(),
        );
        onSelect(reshapedMapping.current?.inverse(hit) ?? hit);
      },
      cancelCameraGesture,
    };
  }, [
    camera,
    cancelCameraGesture,
    diagnostics,
    groupRef,
    minimumDistance,
    onSelect,
    reshapedMapping,
    sampleInteraction,
    stopFocus,
  ]);

  const attachOrbitControls = useCallback(
    (controls: OrbitControlsHandle | null) => {
      orbitControls.current = controls;
    },
    [],
  );
  const handleOrbitStart = useCallback(() => {
    lastUserGestureAt.current = performance.now();
    interactionStart.current = camera.position.clone();
    gestureActive.current = true;
    stopFocus();
    diagnostics.cameraFocusStart();
    const store = useAppStore.getState();
    store.clearCameraTarget();
    store.markInteraction();
  }, [camera, diagnostics, stopFocus]);
  const handleOrbitChange = useCallback(() => invalidate(), [invalidate]);
  const handleOrbitEnd = useCallback(() => {
    lastUserGestureAt.current = performance.now();
    const store = useAppStore.getState();
    if (
      interactionStart.current &&
      interactionStart.current.distanceToSquared(camera.position) > 1e-8
    ) {
      store.markMeaningfulInteraction();
      store.setCameraFocusFree();
      diagnostics.userCameraMove();
    }
    cancelCameraGesture();
    sampleInteraction();
  }, [camera, cancelCameraGesture, diagnostics, sampleInteraction]);

  return {
    attachOrbitControls,
    handleOrbitStart,
    handleOrbitChange,
    handleOrbitEnd,
    cameraTarget,
    gestureActive,
    lastUserGestureAt,
    markerDiagnostic,
    antipodeRelationDiagnostic,
    sunlineDiagnostic,
  };
}

function recordFocusedMarker(
  relation: AntipodeRelation,
  target: GeoPoint,
  globe: Group,
  camera: Camera,
  diagnostics: ViewportDiagnostics,
) {
  const matches = (candidate?: GeoPoint) =>
    candidate?.latitude === target.latitude &&
    candidate.longitude === target.longitude;
  const side = [relation.origin, relation.antipode].find(
    (endpoint) =>
      matches(endpoint.exactPoint) ||
      matches(endpoint.nearestMajorCity?.city.point),
  );
  if (!side?.nearestMajorCity) return;
  const city = side.nearestMajorCity.city.point;
  const cityFocused = matches(city);
  const point = cityFocused ? city : side.exactPoint;
  const radius = cityFocused
    ? 1.021
    : side === relation.antipode
      ? 1.0035
      : 1.003;
  globe.updateWorldMatrix(true, false);
  const world = geoToVector3(point, radius).applyMatrix4(globe.matrixWorld);
  const projected = world.clone().project(camera);
  const front = world.dot(camera.position.clone().sub(world)) > 0;
  const visible =
    Math.abs(projected.z) <= 1 &&
    Math.abs(projected.x) <= 1 &&
    Math.abs(projected.y) <= 1;
  diagnostics.antipodeRelationFocusEvidence(
    `markerTarget:${formatDiagnosticCoordinate(point.latitude)},${formatDiagnosticCoordinate(point.longitude)},markerRadius:${radius},markerFrontFacing:${front},markerInViewport:${visible}`,
  );
}
