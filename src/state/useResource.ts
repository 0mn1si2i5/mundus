import { useEffect, useSyncExternalStore } from 'react';
import type { ResourceLoadState, ResourceStore } from './resourceStore';

const idle = { status: 'idle', data: null } as const;
const getIdle = () => idle;
const skipSubscription = () => () => {};

/** Inactive modes neither start a request nor rerender on notifications from
 * a previous load. Re-entry reads the latest snapshot, including cached data. */
export function useResource<T>(
  store: ResourceStore<T>,
  enabled: boolean,
): ResourceLoadState<T> {
  const snapshot = useSyncExternalStore(
    enabled ? store.subscribe : skipSubscription,
    enabled ? store.getSnapshot : getIdle,
  );
  useEffect(() => {
    if (!enabled) return;
    store.register();
    return store.unregister;
  }, [enabled, store]);
  return snapshot;
}
