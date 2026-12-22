import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../state/appStore';
import type { ReshapedDataset, ReshapedPatchAtlas } from './reshapedData';
import { RESHAPED_DEFAULT_METRIC, type ReshapedMetricId } from './metrics';
import type { ReshapedLoadState } from '../modes/useModePresentation';

export function useSharedReshapedData(
  override?: ReshapedLoadState,
): ReshapedLoadState {
  const activeMode = useAppStore((state) => state.activeMode);
  const metric = useAppStore(
    (state) => state.reshapedMetric ?? RESHAPED_DEFAULT_METRIC,
  );
  const local = useReshapedDataset(
    activeMode === 'reshaped' && !override,
    metric,
  );
  return override ?? local;
}

function useReshapedDataset(
  enabled: boolean,
  metric: ReshapedMetricId,
): ReshapedLoadState {
  const [state, setState] = useState<Omit<ReshapedLoadState, 'retry'>>({
    status: 'idle',
  });
  const [retryKey, setRetryKey] = useState(0);
  const previous = useRef<ReshapedDataset | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    if (!enabled) {
      previous.current = undefined;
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
