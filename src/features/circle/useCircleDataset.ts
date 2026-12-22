import { useResource } from '../../state/useResource';
import {
  createResourceStore,
  type ResourceLoadState,
} from '../../state/resourceStore';
import type { CircleDataset } from './circleData';

export type CircleLoadState = ResourceLoadState<CircleDataset>;

// The loader chunk, its manifest and the grid URL are fetched only when the
// observation is entered; the lobby never requests them.
const store = createResourceStore<CircleDataset>((signal) =>
  import('./circleData').then(({ loadCircleDataset }) =>
    loadCircleDataset(signal),
  ),
);

export function resetCircleDatasetStore(): void {
  store.reset();
}

export function useCircleDataset(enabled: boolean): CircleLoadState {
  return useResource(store, enabled);
}
