import { Fragment, useLayoutEffect } from 'react';
import type { Locale } from '../../i18n/messages';
import type { GeoPoint } from '../globe/geo';
import { ModeControls } from './ModeControls';
import { ModeResult } from './ModeResult';
import type { StoreApi } from 'zustand';
import {
  useModePresentation,
  type GlobePresentation,
  type ReshapedLoadState,
} from './useModePresentation';
import { useGlobePresentation } from './useGlobePresentation';
import { LOBBY_GLOBE } from './globePresentation';

export interface ModeExperienceProps {
  locale: Locale;
  globe: StoreApi<GlobePresentation>;
  onCameraFocus: (point: GeoPoint) => void;
}

/**
 * Renders the active-mode result and controls from a single bounded
 * presentation hook. Any presentation, data, chunk, or render error inside
 * this subtree is contained by the caller's error boundary, leaving the
 * shell (header, language, atlas, return-to-lobby) intact.
 */
export function ModeExperience({
  locale,
  onCameraFocus,
  globe,
  reshaped,
}: ModeExperienceProps & { reshaped: ReshapedLoadState }) {
  const presentation = useModePresentation(reshaped);
  const snapshot = useGlobePresentation(presentation);
  // Only publish committed results. The independent canvas survives chunk,
  // calculation and panel failures, with no failed mode's GPU inputs retained.
  useLayoutEffect(() => {
    globe.setState(snapshot, true);
  }, [globe, snapshot]);
  useLayoutEffect(() => () => globe.setState(LOBBY_GLOBE, true), [globe]);
  if (presentation === null) return null;

  // A suspended lazy panel normally hides its predecessor, preserving that
  // panel's state and effects. Leave the previous observation immediately,
  // even on a round trip faster than the next controls chunk can load.
  return (
    <Fragment key={presentation.id}>
      <ModeResult
        locale={locale}
        presentation={presentation}
        onCameraFocus={onCameraFocus}
      />
      <ModeControls locale={locale} presentation={presentation} />
    </Fragment>
  );
}
