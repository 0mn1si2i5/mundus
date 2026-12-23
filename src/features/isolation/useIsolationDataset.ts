import { useResource } from '../../state/useResource';
import {
  createResourceStore,
  type ResourceLoadState,
} from '../../state/resourceStore';
import { loadIsolationDataset, type IsolationDataset } from './isolationData';

export type IsolationLoadState = ResourceLoadState<IsolationDataset>;

const store = createResourceStore<IsolationDataset>(() =>
  loadIsolationDataset(),
);

export function resetIsolationDatasetStore(): void {
  store.reset();
}

export function useIsolationDataset(enabled: boolean): IsolationLoadState {
  return useResource(store, enabled);
}
