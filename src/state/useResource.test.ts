import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createResourceStore } from './resourceStore';
import { useResource } from './useResource';

it('leaves inactive modes unsubscribed, then picks up a completed shared load on re-entry', async () => {
  const load = vi.fn(async () => 'ready data');
  const store = createResourceStore(load);
  const subscribe = vi.spyOn(store, 'subscribe');
  const register = vi.spyOn(store, 'register');
  const render = vi.fn();
  const { result, rerender, unmount } = renderHook(
    (enabled: boolean) => {
      render();
      return useResource(store, enabled);
    },
    { initialProps: false },
  );
  const idle = result.current;
  expect(idle).toEqual({ status: 'idle', data: null });
  expect(subscribe).not.toHaveBeenCalled();
  expect(register).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
  await act(async () => store.load());
  await waitFor(() => expect(store.getSnapshot().status).toBe('ready'));
  expect(render).toHaveBeenCalledOnce();
  expect(result.current).toBe(idle);
  rerender(true);
  expect(result.current).toEqual({ status: 'ready', data: 'ready data' });
  expect(register).toHaveBeenCalledOnce();
  expect(subscribe).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledOnce();
  rerender(false);
  const count = render.mock.calls.length;
  act(() => store.reset());
  expect(result.current).toBe(idle);
  expect(render).toHaveBeenCalledTimes(count);
  unmount();
});
