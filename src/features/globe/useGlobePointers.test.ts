import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAppStore } from '../../state/appStore';
import { useGlobePointers } from './useGlobePointers';

const initial = useAppStore.getState();
const down = { pointerId: 1, pointerType: 'mouse', clientX: 20, clientY: 20 };
const moved = { ...down, clientX: 60 };

afterEach(() => {
  cleanup();
  useAppStore.setState(initial, true);
});

it('tracks pointers without rendering drag effects outside Other Side', () => {
  useAppStore.getState().selectMode('sunline');
  const render = vi.fn();
  const cancel = vi.fn();
  const { result } = renderHook(() => {
    render();
    return useGlobePointers({ current: null }, cancel);
  });
  const mounted = render.mock.calls.length;
  act(() => result.current.handlers.onPointerDownCapture(down));
  expect(result.current.pointerActiveRef.current).toBe(true);
  act(() => result.current.handlers.onPointerMove(moved));
  act(() => result.current.handlers.onPointerUp(moved));
  expect(result.current.pointerActiveRef.current).toBe(false);
  expect(useAppStore.getState().hasMeaningfulInteraction).toBe(true);
  expect(render).toHaveBeenCalledTimes(mounted);
});

it('drops the gesture and restores hover when the user switches modes mid-drag', () => {
  useAppStore.getState().selectMode('antipodes');
  const cancel = vi.fn();
  const { result } = renderHook(() =>
    useGlobePointers({ current: null }, cancel),
  );
  act(() => result.current.handlers.onPointerDownCapture(down));
  act(() => result.current.handlers.onPointerMove(moved));
  expect(result.current.antipodeDragActive).toBe(true);
  act(() => useAppStore.getState().selectMode('names'));
  expect(result.current.pointerActiveRef.current).toBe(false);
  expect(result.current.antipodeDragActive).toBe(false);
  act(() => useAppStore.getState().selectMode('antipodes'));
  act(() => result.current.handlers.onPointerMove(moved));
  act(() => result.current.handlers.onPointerUp(moved));
  expect(result.current.antipodeDragActive).toBe(false);
  expect(useAppStore.getState().hasMeaningfulInteraction).toBe(false);
});
