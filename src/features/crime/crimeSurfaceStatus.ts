import { useSyncExternalStore } from 'react';

let failed = false;
const changes = new Set<() => void>();
const retries = new Set<() => void>();

export function setCrimeSurfaceFailed(value: boolean) {
  if (failed === value) return;
  failed = value;
  for (const update of changes) update();
}
export function onCrimeSurfaceRetry(retry: () => void) {
  retries.add(retry);
  return () => {
    retries.delete(retry);
  };
}
const subscribe = (update: () => void) => {
  changes.add(update);
  return () => {
    changes.delete(update);
  };
};
const retry = () => {
  for (const notify of retries) notify();
};

export function useCrimeSurfaceStatus() {
  return { failed: useSyncExternalStore(subscribe, () => failed), retry };
}
