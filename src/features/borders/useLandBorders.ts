import { useResource } from '../../state/useResource';
import {
  createResourceStore,
  type ResourceLoadState,
} from '../../state/resourceStore';
import { loadLandBorderGraph, type LandBorderGraph } from './landBorders';

export type LandBordersLoadState = ResourceLoadState<LandBorderGraph>;

const store = createResourceStore<LandBorderGraph>(() => loadLandBorderGraph());

export function resetLandBordersStore(): void {
  store.reset();
}

export function useLandBorders(enabled: boolean): LandBordersLoadState {
  return useResource(store, enabled);
}
