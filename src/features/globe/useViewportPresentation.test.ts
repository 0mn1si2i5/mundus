import { act, renderHook } from '@testing-library/react';
import { createStore } from 'zustand';
import { expect, it, vi } from 'vitest';
import { LOBBY_GLOBE } from '../modes/globePresentation';
import { useViewportPresentation } from './useViewportPresentation';

it('delivers clock samples to Sunline without rendering its parent viewport', () => {
  const globe = createStore(() => LOBBY_GLOBE);
  const render = vi.fn();
  const { result, unmount } = renderHook(() => {
    render();
    return useViewportPresentation(globe);
  });
  const publish = (longitude: number) =>
    act(() =>
      globe.setState({
        sunline: { subsolarPoint: { latitude: 0, longitude } },
      }),
    );
  expect(result.current.sunline).toBeNull();
  publish(0);
  expect(result.current.sunline).toBe(globe);
  const mounted = render.mock.calls.length;
  for (let i = 1; i <= 30; i++) publish(i);
  expect(render).toHaveBeenCalledTimes(mounted);
  expect(
    result.current.sunline?.getState().sunline?.subsolarPoint.longitude,
  ).toBe(30);
  act(() => globe.setState({ ...LOBBY_GLOBE, showAntipodes: true }, true));
  expect(result.current.sunline).toBeNull();
  expect(result.current.showAntipodes).toBe(true);
  unmount();
});
