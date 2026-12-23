import { useStore, type StoreApi } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { GlobePresentation } from '../modes/useModePresentation';

/** The viewport only needs to know whether to mount Sunline. The layer can
 * consume its moving subsolar point without rendering the rest of the scene. */
export function useViewportPresentation(globe: StoreApi<GlobePresentation>) {
  return useStore(
    globe,
    useShallow((state) => ({
      ...state,
      sunline: state.sunline ? globe : null,
    })),
  );
}
