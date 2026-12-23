import { useCallback, useRef, useState, type KeyboardEvent } from 'react';
import { MathUtils } from 'three';
import { useAppStore } from '../../state/appStore';
import type { GlobeKeyboardController } from './useGlobeCamera';

type Command = (camera: GlobeKeyboardController) => void;

export function useGlobeKeyboard(labels: {
  moved: string;
  zoomed: string;
  selected: string;
}) {
  const [keyboardStatus, setKeyboardStatus] = useState('');
  const camera = useRef<GlobeKeyboardController | null>(null);
  const pending = useRef<Command[]>([]);

  const keyboardController = useCallback(
    (next: GlobeKeyboardController | null) => {
      camera.current = next;
      if (!next || !pending.current.length) return;
      const commands = pending.current;
      pending.current = [];
      for (const command of commands) command(next);
    },
    [],
  );

  const cancelCameraGesture = useCallback(() => {
    if (camera.current) camera.current.cancelCameraGesture();
    else useAppStore.getState().clearCameraTarget();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = MathUtils.degToRad(event.shiftKey ? 15 : 5);
    function run(command: Command, status: string) {
      event.preventDefault();
      if (camera.current) command(camera.current);
      else {
        // The DOM region can receive focus before Canvas attaches its camera.
        // Cancel shared focus now and apply each key exactly once at attachment.
        useAppStore.getState().setCameraFocusFree();
        pending.current.push(command);
      }
      setKeyboardStatus(status);
    }
    switch (event.key) {
      case 'ArrowLeft':
        return run((c) => c.rotateHorizontal(step), labels.moved);
      case 'ArrowRight':
        return run((c) => c.rotateHorizontal(-step), labels.moved);
      case 'ArrowUp':
        return run((c) => c.rotateVertical(-step), labels.moved);
      case 'ArrowDown':
        return run((c) => c.rotateVertical(step), labels.moved);
      case '+':
      case '=':
        return run((c) => c.zoom(0.88), labels.zoomed);
      case '-':
      case '_':
        return run((c) => c.zoom(1.14), labels.zoomed);
      case 'Enter':
        return run((c) => c.selectCenter(), labels.selected);
    }
  }

  return {
    keyboardController,
    handleKeyDown,
    keyboardStatus,
    cancelCameraGesture,
  };
}
