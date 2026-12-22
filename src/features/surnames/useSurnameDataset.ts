import { useResource } from '../../state/useResource';
import {
  createResourceStore,
  type ResourceLoadState,
} from '../../state/resourceStore';
import type { SurnameDataset } from './surnameRecords';

export type SurnameLoadState = ResourceLoadState<SurnameDataset>;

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
  return useResource(store, enabled);
}
