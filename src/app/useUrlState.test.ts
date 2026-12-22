import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../state/appStore';
import { DEFAULT_POINT, parseUrlState } from '../state/urlState';
import { useUrlState } from './useUrlState';

describe('field reach history', () => {
  beforeEach(() => {
    window.history.replaceState(
      null,
      '',
      '/?v=2&mode=isolation&alpha=0.37&view=field',
    );
    useAppStore.setState(parseUrlState(window.location.search));
  });
  afterEach(() => vi.restoreAllMocks());

  it('replaces reach changes, pushes point/view changes, and restores alpha and reach on popstate', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const hook = renderHook(() => useUrlState());
    act(() => useAppStore.getState().setIsolationReach(8));
    expect(replace).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
    expect(new URLSearchParams(window.location.search).get('reach')).toBe('8');
    expect(new URLSearchParams(window.location.search).get('alpha')).toBe(
      '0.37',
    );

    act(() =>
      useAppStore.getState().selectPoint({ latitude: 1.35, longitude: 103.84 }),
    );
    act(() => useAppStore.getState().setIsolationView('city'));
    expect(push).toHaveBeenCalledTimes(2);
    expect(new URLSearchParams(window.location.search).get('reach')).toBeNull();
    expect(useAppStore.getState().isolationReach).toBe(8);

    window.history.replaceState(
      null,
      '',
      '/?v=2&mode=isolation&alpha=0.62&view=field&reach=2',
    );
    push.mockClear();
    replace.mockClear();
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    expect(useAppStore.getState()).toMatchObject({
      isolationAlpha: 0.62,
      isolationReach: 2,
      isolationView: 'field',
      point: DEFAULT_POINT,
    });
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    hook.unmount();
  });
});

describe('Sunline playback history', () => {
  let now = 0;
  const start = Date.UTC(2024, 2, 20, 12);
  beforeEach(() => {
    now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    window.history.replaceState(
      null,
      '',
      '/?v=2&mode=sunline&time=2024-03-20T12%3A00Z#exhibit',
    );
    useAppStore.setState({
      ...parseUrlState(window.location.search),
      sunlinePlaying: false,
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('preserves fractional playback time across ticks, throttles the URL and flushes the pause', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const hook = renderHook(() => useUrlState());
    act(() => {
      const store = useAppStore.getState();
      store.setSunlinePlaying(true);
      for (now = 100; now < 60_000; now += 100) store.advanceSunlineTime(now);
    });
    expect(replace).toHaveBeenCalledTimes(120);
    act(() => useAppStore.getState().setSunlinePlaying(false));
    expect(useAppStore.getState().sunlineTimeMs).toBe(start + 86_400_000);
    expect(replace).toHaveBeenCalledTimes(121);
    expect(push).not.toHaveBeenCalled();
    expect(new URLSearchParams(location.search).get('time')).toBe(
      '2024-03-21T12:00Z',
    );
    expect(location.hash).toBe('#exhibit');
    hook.unmount();
  });

  it('writes the last displayed minute before leaving and never overwrites Back', () => {
    const hook = renderHook(() => useUrlState());
    const replace = vi.spyOn(window.history, 'replaceState');
    act(() => {
      const store = useAppStore.getState();
      store.setSunlinePlaying(true);
      store.advanceSunlineTime((now = 100));
      store.advanceSunlineTime((now = 200));
      store.selectMode('antipodes');
    });
    expect(replace).toHaveBeenCalledTimes(2);
    expect(replace.mock.lastCall?.[2]).toContain('time=2024-03-20T12%3A04Z');
    window.history.replaceState(
      null,
      '',
      '/?v=2&mode=sunline&time=2024-03-20T12%3A04Z',
    );
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    act(() => {
      const store = useAppStore.getState();
      store.setSunlinePlaying(true);
      store.advanceSunlineTime((now = 300));
      store.advanceSunlineTime((now = 400));
    });
    window.history.replaceState(null, '', '/?v=2&mode=sunline');
    replace.mockClear();
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    act(() => useAppStore.getState().syncSunlineLiveTime(start));
    expect(useAppStore.getState().sunlinePlaying).toBe(false);
    expect(useAppStore.getState().sunlineClockMode).toBe('live');
    expect(replace).not.toHaveBeenCalled();
    hook.unmount();
  });
});
