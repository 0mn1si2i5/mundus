import { serializeUrlState, type ShareableState } from '../../state/urlState';

export function createShareUrl(baseUrl: string, state: ShareableState): string {
  const url = new URL(baseUrl);
  url.search = serializeUrlState({
    ...state,
    sunlineClockMode:
      state.activeMode === 'sunline' ? 'fixed' : state.sunlineClockMode,
  });
  url.hash = '';
  return url.toString();
}

/** Freeze the displayed point and clock at the click, even on a cold import. */
export function shareSnapshot(state: ShareableState) {
  return {
    activeMode: state.activeMode,
    url: createShareUrl(window.location.href, state),
  };
}
