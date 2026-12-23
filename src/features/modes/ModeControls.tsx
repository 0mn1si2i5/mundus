import { lazy, Suspense } from 'react';
import { PendingModePanel } from '../controls/ModePanel';
import type { Locale } from '../../i18n/messages';
import type { ModePresentation } from './useModePresentation';

const OtherSideControls = lazy(() =>
  import('../antipodes/OtherSideControls').then((module) => ({
    default: module.OtherSideControls,
  })),
);
const SunlineControls = lazy(() =>
  import('../sunline/SunlineControls').then((module) => ({
    default: module.SunlineControls,
  })),
);
const IsolationControls = lazy(() =>
  import('../isolation/IsolationControls').then((module) => ({
    default: module.IsolationControls,
  })),
);
const ReshapedControls = lazy(() =>
  import('../reshaped/ReshapedControls').then((module) => ({
    default: module.ReshapedControls,
  })),
);
const TrueSizeControls = lazy(() =>
  import('../truesize/TrueSizeControls').then((module) => ({
    default: module.TrueSizeControls,
  })),
);
const BordersControls = lazy(() =>
  import('../borders/BordersControls').then((module) => ({
    default: module.BordersControls,
  })),
);
const CircleControls = lazy(() =>
  import('../circle/CircleControls').then((module) => ({
    default: module.CircleControls,
  })),
);
export function ModeControls({
  locale,
  presentation,
}: {
  locale: Locale;
  presentation: ModePresentation;
}) {
  let controls;
  switch (presentation.id) {
    case 'antipodes':
      controls = (
        <OtherSideControls locale={locale} cityIndex={presentation.cityIndex} />
      );
      break;
    case 'sunline':
      controls = <SunlineControls locale={locale} />;
      break;
    case 'surnames':
      // The script toggle lives in the surname result card.
      return null;
    case 'names':
      // The label toggle lives in the Literal Names result card.
      return null;
    case 'crime':
      return null;
    case 'climate':
      // Climate Twins has no parameters; the point is the only input.
      return null;
    case 'isolation':
      controls = (
        <IsolationControls locale={locale} presentation={presentation} />
      );
      break;
    case 'reshaped':
      controls = (
        <ReshapedControls locale={locale} presentation={presentation} />
      );
      break;
    case 'truesize':
      controls = (
        <TrueSizeControls locale={locale} presentation={presentation} />
      );
      break;
    case 'borders':
      controls = <BordersControls locale={locale} />;
      break;
    case 'circle':
      controls = <CircleControls locale={locale} presentation={presentation} />;
      break;
    default:
      return assertNever(presentation);
  }
  return <Suspense fallback={<PendingModePanel />}>{controls}</Suspense>;
}

function assertNever(value: never): never {
  throw new Error(`Unhandled controls: ${String(value)}`);
}
