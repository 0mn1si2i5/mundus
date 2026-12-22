import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useThree } from '@react-three/fiber';
import { useAppStore } from '../../state/appStore';
import { useSurnameAtlasRuntime } from './useSurnameAtlasRuntime';
import {
  shrinkBlockedWordmarkSlot,
  type MapWordmarkLabel,
} from './mapWordmark';
import type { CountryDataset, CountryFeature } from './countryData';
import type { QualityProfile } from './quality';
import type { SurnameLabelSlot } from './surnameLabelSlots';
import {
  getSurnameCameraFocusPoint,
  SURNAME_FOCUS_RETRY_OFFSETS,
} from './surnameLabelLayout';

const NO_COUNTRIES: readonly CountryFeature[] = [];

export function useWordmarkPlacement({
  wordmarkMode,
  wordmarkKey,
  mapWordmarks,
  selectedCountryId,
  vectorReady,
  vectorDetail,
  countries,
  manualCameraInteraction,
  lastUserGestureAt,
}: {
  wordmarkMode: boolean;
  wordmarkKey: string;
  mapWordmarks: readonly MapWordmarkLabel[];
  selectedCountryId: string | null;
  vectorReady: boolean;
  vectorDetail: QualityProfile['vectorDetail'];
  countries: CountryDataset;
  manualCameraInteraction: RefObject<boolean>;
  lastUserGestureAt: RefObject<number>;
}) {
  const size = useThree((state) => state.size);
  const requestCameraFocus = useAppStore((state) => state.requestCameraFocus);
  const hasMeaningfulInteraction = useAppStore(
    (state) => state.hasMeaningfulInteraction,
  );
  const surnameFocusKey = useRef('');
  const surnameFocusAttempt = useRef({ countryId: '', nextOffsetIndex: 0 });
  const surnameScaleAttempt = useRef({ countryId: '', count: 0 });
  const [surnameSlotOverrides, setSurnameSlotOverrides] = useState<
    Readonly<Record<string, SurnameLabelSlot>>
  >({});
  const surnameOverrideKey = `${selectedCountryId ?? ''}:${wordmarkKey}:${size.width}:${size.height}`;
  const surnameRuntime = useSurnameAtlasRuntime(wordmarkMode);
  const selectedSurnameMapLabel = useMemo(
    () =>
      mapWordmarks.find((label) => label.countryId === selectedCountryId) ??
      null,
    [selectedCountryId, mapWordmarks],
  );
  const surnameAnchor = useMemo(
    () =>
      selectedSurnameMapLabel && surnameRuntime
        ? surnameRuntime.getCountryLabelAnchorForId(
            selectedSurnameMapLabel.countryId,
          )
        : null,
    [selectedSurnameMapLabel, surnameRuntime],
  );
  const renderedCountriesById = useMemo(
    () =>
      new Map(
        countries.countries.features.map((feature) => [
          feature.properties.countryId,
          feature,
        ]),
      ),
    [countries],
  );
  const baseEntries = useMemo(() => {
    // Do not block the vector asset request on the CPU geometry pass. The
    // labels are mounted only after the vector surface is ready, so computing
    // them before that point only delays the ready signal.
    if (!vectorReady || !surnameRuntime) return [];
    return mapWordmarks.flatMap((label) => {
      // A country absent from the coarse surface cannot carry a land label.
      if (
        vectorDetail === '110m' &&
        !renderedCountriesById.has(label.countryId)
      )
        return [];
      const anchor = surnameRuntime.getCountryLabelAnchorForId(label.countryId);
      if (!anchor) return [];
      const wordmark = label.wordmark;
      if (!wordmark) return [];
      const slot = surnameRuntime.chooseSurnameLabelSlot(
        label.countryId,
        anchor,
        wordmark,
        NO_COUNTRIES,
      );
      if (
        !slot ||
        !surnameRuntime.isSurnameLabelSlotOnRenderedLand(
          slot,
          label.countryId,
          vectorDetail,
          renderedCountriesById,
        )
      ) {
        return [];
      }
      return [
        {
          label,
          anchor,
          slot,
          wordmark,
        },
      ];
    });
  }, [
    vectorDetail,
    renderedCountriesById,
    mapWordmarks,
    surnameRuntime,
    vectorReady,
  ]);
  const slotOverride = surnameSlotOverrides[surnameOverrideKey];
  // A new selection never changes the compiled placements of its neighbours.
  const surnameLabelEntries = useMemo(() => {
    if (!slotOverride || !selectedCountryId) return baseEntries;
    return baseEntries.map((entry) =>
      entry.label.countryId === selectedCountryId &&
      slotOverride.layout === entry.wordmark.layout
        ? { ...entry, slot: slotOverride }
        : entry,
    );
  }, [baseEntries, slotOverride, selectedCountryId]);
  const selectedSurnameSlot = useMemo(
    () =>
      surnameLabelEntries.find(
        (entry) => entry.label.countryId === selectedCountryId,
      )?.slot ?? null,
    [selectedCountryId, surnameLabelEntries],
  );
  useEffect(() => {
    if (!wordmarkMode) {
      surnameFocusKey.current = '';
      surnameFocusAttempt.current = { countryId: '', nextOffsetIndex: 0 };
      surnameScaleAttempt.current = { countryId: '', count: 0 };
      return;
    }
    if (
      !selectedSurnameMapLabel ||
      !surnameAnchor ||
      surnameFocusKey.current === selectedSurnameMapLabel.countryId
    ) {
      return;
    }
    surnameFocusKey.current = selectedSurnameMapLabel.countryId;
    surnameFocusAttempt.current = {
      countryId: selectedSurnameMapLabel.countryId,
      nextOffsetIndex: 0,
    };
    surnameScaleAttempt.current = {
      countryId: selectedSurnameMapLabel.countryId,
      count: 0,
    };
    requestCameraFocus(
      getSurnameCameraFocusPoint(
        selectedSurnameSlot?.center ?? surnameAnchor.point,
        typeof window !== 'undefined' && window.innerWidth <= 760 ? 18 : 0,
      ),
    );
  }, [
    wordmarkMode,
    requestCameraFocus,
    selectedSurnameMapLabel,
    selectedSurnameSlot,
    surnameAnchor,
  ]);
  const handleSelectedSurnameLabelBlocked = useCallback(() => {
    const compactViewport = window.innerWidth <= 760;
    const userGestureRecentlyEnded =
      lastUserGestureAt.current > 0 &&
      performance.now() - lastUserGestureAt.current < 6000;
    const userOwnsCamera =
      manualCameraInteraction.current ||
      hasMeaningfulInteraction ||
      userGestureRecentlyEnded;
    if (
      userOwnsCamera &&
      wordmarkMode &&
      selectedSurnameMapLabel &&
      selectedSurnameSlot
    ) {
      const scaleAttempt = surnameScaleAttempt.current;
      if (scaleAttempt.countryId !== selectedSurnameMapLabel.countryId) {
        scaleAttempt.countryId = selectedSurnameMapLabel.countryId;
        scaleAttempt.count = 0;
      }
      if (scaleAttempt.count < 4) {
        scaleAttempt.count += 1;
        setSurnameSlotOverrides((current) => ({
          ...current,
          [surnameOverrideKey]: shrinkBlockedWordmarkSlot(selectedSurnameSlot),
        }));
        return;
      }
    }
    if (
      wordmarkMode &&
      selectedSurnameMapLabel &&
      surnameAnchor &&
      selectedSurnameSlot &&
      (!compactViewport || userOwnsCamera)
    ) {
      const selectedWordmark = selectedSurnameMapLabel.wordmark;
      const candidate =
        selectedWordmark && surnameRuntime
          ? surnameRuntime.chooseAlternativeSurnameLabelSlot(
              selectedSurnameMapLabel.countryId,
              surnameAnchor,
              selectedWordmark,
              NO_COUNTRIES,
              selectedSurnameSlot,
            )
          : null;
      const alternate =
        candidate &&
        surnameRuntime?.isSurnameLabelSlotOnRenderedLand(
          candidate,
          selectedSurnameMapLabel.countryId,
          vectorDetail,
          renderedCountriesById,
        )
          ? candidate
          : null;
      if (alternate) {
        surnameFocusAttempt.current.nextOffsetIndex = 0;
        setSurnameSlotOverrides((current) => ({
          ...current,
          [surnameOverrideKey]: alternate,
        }));
        if (!userOwnsCamera) {
          requestCameraFocus(getSurnameCameraFocusPoint(alternate.center));
        }
        return;
      }
    }
    // On compact layouts the header and intro occupy the upper half of the
    // globe canvas. Re-center the selected country below that shell before
    // spending time evaluating alternate slots; otherwise each candidate can
    // be individually safe yet still land under the same full-width panel.
    if (
      compactViewport &&
      wordmarkMode &&
      !userOwnsCamera &&
      selectedSurnameMapLabel &&
      surnameAnchor
    ) {
      const offset =
        SURNAME_FOCUS_RETRY_OFFSETS[
          surnameFocusAttempt.current.nextOffsetIndex
        ] ?? null;
      if (offset !== null) {
        surnameFocusAttempt.current.nextOffsetIndex += 1;
        requestCameraFocus(
          getSurnameCameraFocusPoint(
            selectedSurnameSlot?.center ?? surnameAnchor.point,
            Math.abs(offset),
          ),
        );
        return;
      }
    }
    if (
      !wordmarkMode ||
      userOwnsCamera ||
      !selectedSurnameMapLabel ||
      !surnameAnchor ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const attempt = surnameFocusAttempt.current;
    if (attempt.countryId !== selectedSurnameMapLabel.countryId) return;
    const offset = SURNAME_FOCUS_RETRY_OFFSETS[attempt.nextOffsetIndex] ?? null;
    if (offset === null) return;
    attempt.nextOffsetIndex += 1;
    requestCameraFocus(
      getSurnameCameraFocusPoint(
        selectedSurnameSlot?.center ?? surnameAnchor.point,
        offset,
      ),
    );
  }, [
    hasMeaningfulInteraction,
    lastUserGestureAt,
    manualCameraInteraction,
    vectorDetail,
    renderedCountriesById,
    requestCameraFocus,
    selectedSurnameMapLabel,
    selectedSurnameSlot,
    surnameOverrideKey,
    surnameRuntime,
    setSurnameSlotOverrides,
    surnameAnchor,
    wordmarkMode,
  ]);

  return {
    surnameLabelEntries,
    selectedWordmarkId: selectedSurnameMapLabel?.countryId ?? null,
    handleSelectedSurnameLabelBlocked,
  };
}
