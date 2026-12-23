import { useResource } from '../../state/useResource';
import {
  configureGeoNamesCityImporter,
  loadGeoNamesCityIndex,
  type GeoNamesCity,
} from './geonamesCities';
import { createResourceStore } from '../../state/resourceStore';

configureGeoNamesCityImporter(async (signal) => {
  const response = await fetch(
    new URL('../../data/generated/geonames-major-cities.json', import.meta.url),
    { signal },
  );
  if (!response.ok)
    throw new Error(`GeoNames city index failed: ${response.status}`);
  return { default: await response.json() };
});

export type GeoNamesCityLoadState =
  | { status: 'idle'; data: null; load: () => void }
  | { status: 'loading'; data: null }
  | { status: 'ready'; data: readonly GeoNamesCity[] }
  | { status: 'error'; data: null; retry: () => void };

/** Share the city index across Other Side and Climate Twins. */
const store = createResourceStore<readonly GeoNamesCity[]>((signal) =>
  loadGeoNamesCityIndex(signal),
);

export function resetGeoNamesCityIndexStore() {
  store.reset();
}

export function useGeoNamesCityIndex(enabled: boolean): GeoNamesCityLoadState {
  const snapshot = useResource(store, enabled);
  if (snapshot.status === 'idle') return { ...snapshot, load: store.load };
  return snapshot;
}
