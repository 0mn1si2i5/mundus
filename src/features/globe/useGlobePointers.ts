import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useAppStore } from '../../state/appStore';
import {
  CLICK_DRAG_THRESHOLD_PX,
  TOUCH_CLICK_DRAG_THRESHOLD_PX,
} from './interaction';
import { clearCameraDiagnostic } from './viewportDiagnostics';

type GlobePointer = Pick<
  PointerEvent,
  'pointerId' | 'pointerType' | 'clientX' | 'clientY'
>;

interface PointerStart {
  x: number;
  y: number;
  threshold: number;
  dragging: boolean;
}

function beyondThreshold(start: PointerStart, event: GlobePointer) {
  return (
    Math.hypot(event.clientX - start.x, event.clientY - start.y) >
    start.threshold
  );
}

export function useGlobePointers(
  viewport: RefObject<HTMLDivElement | null>,
  cancelCameraGesture: () => void,
) {
  const pointerActiveRef = useRef(false);
  const [starts] = useState(() => new Map<number, PointerStart>());
  const [antipodeDragActive, setAntipodeDragActive] = useState(false);
  const clearPointers = useCallback(() => {
    starts.clear();
    pointerActiveRef.current = false;
    setAntipodeDragActive(false);
  }, [starts]);

  useLayoutEffect(() => {
    // The globe can accept input before the presentation module arrives.
    // Reset at the mode switch, even if neither view has loaded yet.
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (state.activeMode !== previous.activeMode && starts.size) {
        clearPointers();
      }
    });
    const blur = () => {
      clearPointers();
      cancelCameraGesture();
    };
    window.addEventListener('blur', blur);
    return () => {
      unsubscribe();
      window.removeEventListener('blur', blur);
    };
  }, [cancelCameraGesture, clearPointers, starts]);

  function markCameraMovement() {
    clearCameraDiagnostic(viewport.current);
    const state = useAppStore.getState();
    state.markMeaningfulInteraction();
    state.setCameraFocusFree();
  }

  function onPointerDownCapture(event: GlobePointer) {
    // Re-enable OrbitControls before its canvas listener sees the first
    // pointerdown interrupting a focus animation.
    cancelCameraGesture();
    pointerActiveRef.current = true;
    starts.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      threshold:
        event.pointerType === 'touch'
          ? TOUCH_CLICK_DRAG_THRESHOLD_PX
          : CLICK_DRAG_THRESHOLD_PX,
      dragging: false,
    });
  }

  function onPointerMove(event: GlobePointer) {
    const start = starts.get(event.pointerId);
    if (!start || start.dragging || !beyondThreshold(start, event)) return;
    start.dragging = true;
    if (useAppStore.getState().activeMode === 'antipodes') {
      setAntipodeDragActive(true);
    }
  }

  function release(pointerId: number) {
    const start = starts.get(pointerId);
    if (!start) return;
    starts.delete(pointerId);
    pointerActiveRef.current = starts.size > 0;
    if (start.dragging && useAppStore.getState().activeMode === 'antipodes') {
      for (const remaining of starts.values()) {
        if (remaining.dragging) return start;
      }
      setAntipodeDragActive(false);
    }
    return start;
  }

  function onPointerUp(event: GlobePointer) {
    const start = release(event.pointerId);
    if (start && beyondThreshold(start, event)) {
      markCameraMovement();
    }
  }

  function onPointerCancel(event: GlobePointer) {
    release(event.pointerId);
    cancelCameraGesture();
  }

  function onWheel() {
    cancelCameraGesture();
    markCameraMovement();
  }

  return {
    pointerActiveRef,
    antipodeDragActive,
    clearPointers,
    handlers: {
      onPointerDownCapture,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture: onPointerCancel,
      onWheel,
    },
  };
}
