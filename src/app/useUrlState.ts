import { useEffect } from 'react';
import { useAppStore } from '../state/appStore';
import {
  parseNavigationNotice,
  parseUrlState,
  sharedPointFocus,
  sameUrlPoint,
  serializeUrlState,
} from '../state/urlState';

const PLAYBACK_URL_INTERVAL_MS = 500;

function writeUrl(
  state: ReturnType<typeof useAppStore.getState>,
  replace: boolean,
) {
  const query = serializeUrlState(state);
  const url = `${window.location.pathname}${query}${window.location.hash}`;
  if (replace) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
}

export function useUrlState() {
  useEffect(() => {
    let applyingHistory = false;
    let playbackDirty = false;
    let lastPlaybackWrite = -Infinity;
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (applyingHistory) return;
      const paused = previous.sunlinePlaying && !state.sunlinePlaying;
      if (
        state.activeMode === previous.activeMode &&
        state.point === previous.point &&
        state.sunlineTimeMs === previous.sunlineTimeMs &&
        state.sunlineClockMode === previous.sunlineClockMode &&
        !(paused && playbackDirty) &&
        state.surnameDisplayMode === previous.surnameDisplayMode &&
        state.isolationAlpha === previous.isolationAlpha &&
        state.isolationView === previous.isolationView &&
        state.isolationReach === previous.isolationReach &&
        state.reshapedMetric === previous.reshapedMetric &&
        state.trueSizeCountry === previous.trueSizeCountry &&
        state.bordersDestination === previous.bordersDestination &&
        state.circleRadiusKm === previous.circleRadiusKm &&
        state.crimeMetric === previous.crimeMetric &&
        state.crimePeriod === previous.crimePeriod &&
        state.namesLabel === previous.namesLabel
      ) {
        return;
      }
      const onlySunlineTimeChanged =
        state.activeMode === previous.activeMode &&
        state.point === previous.point &&
        state.sunlineClockMode === previous.sunlineClockMode &&
        (state.sunlineTimeMs !== previous.sunlineTimeMs ||
          (paused && playbackDirty));
      if (onlySunlineTimeChanged) {
        // A live clock is absent from the URL. During playback avoid rebuilding
        // the entire query on every panel update. Pause always flushes it.
        if (state.sunlineClockMode === 'live') return;
        if (state.sunlinePlaying) {
          const now = performance.now();
          if (now - lastPlaybackWrite < PLAYBACK_URL_INTERVAL_MS) {
            playbackDirty = true;
            return;
          }
          lastPlaybackWrite = now;
        }
      } else if (playbackDirty) {
        // Restore the last displayed time when Back returns to this entry.
        writeUrl(previous, true);
      }
      playbackDirty = false;
      const onlyIsolationAlphaChanged =
        state.activeMode === previous.activeMode &&
        state.point === previous.point &&
        state.sunlineTimeMs === previous.sunlineTimeMs &&
        state.sunlineClockMode === previous.sunlineClockMode &&
        state.surnameDisplayMode === previous.surnameDisplayMode &&
        state.isolationView === previous.isolationView &&
        state.isolationReach === previous.isolationReach &&
        state.isolationAlpha !== previous.isolationAlpha;
      const onlyIsolationReachChanged =
        state.activeMode === previous.activeMode &&
        state.point === previous.point &&
        state.sunlineTimeMs === previous.sunlineTimeMs &&
        state.sunlineClockMode === previous.sunlineClockMode &&
        state.surnameDisplayMode === previous.surnameDisplayMode &&
        state.isolationView === previous.isolationView &&
        state.isolationAlpha === previous.isolationAlpha &&
        state.isolationReach !== previous.isolationReach;
      // Dragging the radius slider replaces the entry, like α; returning
      // to the half circle (null) is a deliberate step and is pushed.
      const onlyCircleRadiusChanged =
        state.activeMode === previous.activeMode &&
        state.point === previous.point &&
        state.circleRadiusKm !== null &&
        previous.circleRadiusKm !== null &&
        state.circleRadiusKm !== previous.circleRadiusKm;
      const normalizedCrimeMetric =
        state.crimeMetricLocationReset &&
        state.crimeMetric !== previous.crimeMetric;
      writeUrl(
        state,
        normalizedCrimeMetric ||
          onlySunlineTimeChanged ||
          onlyIsolationAlphaChanged ||
          onlyIsolationReachChanged ||
          onlyCircleRadiusChanged,
      );
    });

    const restore = () => {
      applyingHistory = true;
      playbackDirty = false;
      lastPlaybackWrite = -Infinity;
      const parsed = parseUrlState(window.location.search);
      const previousPoint = useAppStore.getState().point;
      const pointChanged = !sameUrlPoint(previousPoint, parsed.point);
      const focus = pointChanged
        ? sharedPointFocus(window.location.search)
        : null;
      useAppStore.setState({
        ...parsed,
        crimePeriod: parsed.crimePeriod ?? 'latest',
        crimeMetric: parsed.crimeMetric ?? 'homicide',
        bordersDestination: parsed.bordersDestination ?? null,
        navigationNotice: parseNavigationNotice(window.location.search),
        hoveredCountry: null,
        reshapedSelectedUnitId: undefined,
        cameraFocusIntent: {
          side: 'origin',
          target: focus,
          ...(focus ? { source: 'shared' as const } : {}),
        },
        ...(focus ? { hasInteracted: true } : {}),
        sunlinePlaying: false,
      });
      applyingHistory = false;
    };
    window.addEventListener('popstate', restore);

    return () => {
      unsubscribe();
      window.removeEventListener('popstate', restore);
    };
  }, []);
}
