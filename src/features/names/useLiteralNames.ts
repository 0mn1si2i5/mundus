import { useResource } from '../../state/useResource';
import {
  createResourceStore,
  type ResourceLoadState,
} from '../../state/resourceStore';
import { loadLiteralNames, type LiteralNameDataset } from './literalNameData';

export type LiteralNamesLoadState = ResourceLoadState<LiteralNameDataset>;

const store = createResourceStore<LiteralNameDataset>(() => loadLiteralNames());

export function resetLiteralNamesStore(): void {
  store.reset();
}

export function useLiteralNames(enabled: boolean): LiteralNamesLoadState {
  return useResource(store, enabled);
}
