import { useEffect, useSyncExternalStore } from 'react';
import { createResourceStore } from '../../state/resourceStore';
import type { SurnameDataset } from './surnameRecords';

export type SurnameLoadState =
  | { status: 'idle'; data: null }
  | { status: 'loading'; data: null }
  | { status: 'ready'; data: SurnameDataset }
  | { status: 'error'; data: null; retry: () => void };

export async function loadSurnameDataset(): Promise<SurnameDataset> {
  const [decoder, asset] = await Promise.all([
    import('./surnameData'),
    import('../../data/generated/surnames-by-country.json'),
  ]);
  return decoder.decodeSurnameDataset(asset.default);
}

const store = createResourceStore(loadSurnameDataset);

export function resetSurnameDatasetStore(): void {
  store.reset();
}

export function useSurnameDataset(enabled: boolean): SurnameLoadState {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);

  useEffect(() => {
    if (!enabled) return;
    store.register();
    return () => store.unregister();
  }, [enabled]);

  if (!enabled) return { status: 'idle', data: null };
  return snapshot;
}
