import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ReshapedBaseRequest,
  ReshapedDataset,
  ReshapedPatchAtlas,
} from './reshapedData';
import { RESHAPED_DEFAULT_METRIC } from './metrics';
import { useAppStore } from '../../state/appStore';
import type { ReshapedLoadState } from '../modes/useModePresentation';

export function useReshapedDataset(): ReshapedLoadState {
  const activeMetric = useAppStore((state) =>
    state.activeMode === 'reshaped'
      ? (state.reshapedMetric ?? RESHAPED_DEFAULT_METRIC)
      : null,
  );
  const enabled = activeMetric !== null;
  const metric = activeMetric ?? RESHAPED_DEFAULT_METRIC;
  const [state, setState] = useState<Omit<ReshapedLoadState, 'retry'>>({
    status: 'idle',
  });
  const [retryKey, setRetryKey] = useState(0);
  const previous = useRef<ReshapedDataset | undefined>(undefined);
  const shared = useRef<ReshapedBaseRequest | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    return () => {
      shared.current?.controller.abort();
      shared.current = undefined;
      previous.current = undefined;
    };
  }, [enabled]);
  useEffect(() => {
    const controller = new AbortController();
    if (!enabled) {
      void Promise.resolve().then(() => {
        if (!controller.signal.aborted)
          setState((current) =>
            current.status === 'idle' ? current : { status: 'idle' },
          );
      });
      return () => controller.abort();
    }
    void import('./reshapedData')
      .then(({ loadReshapedData }) => {
        if (controller.signal.aborted) return;
        setState({ status: 'loading', data: previous.current });
        return loadReshapedData(
          metric,
          controller.signal,
          previous.current,
          (shared.current ??= { controller: new AbortController() }),
        ).then((data) => {
          if (controller.signal.aborted) return;
          const readyData = {
            ...data,
            patchAtlas: previous.current?.patchAtlas ?? data.patchAtlas,
          };
          previous.current = readyData;
          setState({ status: 'ready', data: readyData });
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          controller.abort();
          shared.current?.controller.abort();
          shared.current = undefined;
          previous.current = undefined;
          setState({ status: 'error' });
        }
      });
    return () => controller.abort();
  }, [enabled, metric, retryKey]);
  const onPatchesReady = useCallback(
    (atlas: ReshapedPatchAtlas) => {
      if (!enabled || !previous.current) return;
      previous.current = { ...previous.current, patchAtlas: atlas };
      setState((current) =>
        current.data
          ? { ...current, data: { ...current.data, patchAtlas: atlas } }
          : current,
      );
    },
    [enabled],
  );
  const matching = state.data?.metric === metric;
  return {
    ...(enabled
      ? state.status === 'ready' && !matching
        ? { status: 'loading' as const, data: state.data }
        : state
      : { status: 'idle' as const }),
    retry: () => setRetryKey((v) => v + 1),
    onPatchesReady,
  };
}
