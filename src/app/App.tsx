import { getRuntimeQualityProfile } from '../features/globe/quality';
import { getRuntimeWebGLSupport } from '../features/globe/webgl';
import {
  Component,
  lazy,
  Suspense,
  type ComponentProps,
  type ErrorInfo,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MODE_DEFINITIONS, type ModeId } from '../features/modes/modeRegistry';
import { createStore } from 'zustand';
import { ModeSwitcher } from '../features/modes/ModeSwitcher';
import type { GlobeViewport } from '../features/globe/GlobeViewport';
import type { ModeExperienceProps } from '../features/modes/ModeExperience';
import { useReshapedDataset } from '../features/reshaped/useReshapedDataset';
import { useViewModule } from '../features/modes/useViewModule';
import { LOBBY_GLOBE } from '../features/modes/globePresentation';
import { shareSnapshot } from '../features/share/shareUrl';
import { Dialog } from '../features/controls/Dialog';
import { ExhibitLobby } from '../features/modes/ExhibitLobby';
import { FirstInteractionHint } from '../features/discovery/FirstInteractionHint';
import { useAppStore } from '../state/appStore';
import { useUrlState } from './useUrlState';
import { messages, type Locale } from '../i18n/messages';
import styles from './App.module.css';
import { displayCountryName } from '../features/globe/countryNames';

const CountrySelection = lazy(
  () => import('../features/globe/CountrySelection'),
);
const AboutDialog = lazy(() =>
  import('../features/about/AboutDialog').then(({ AboutDialog }) => ({
    default: AboutDialog,
  })),
);
const ShareDialog = lazy(() =>
  import('../features/share/ShareDialog').then(({ ShareDialog }) => ({
    default: ShareDialog,
  })),
);

const loadMode = () => import('../features/modes/ModeExperience');
const loadViewport = () => import('../features/globe/GlobeViewport');

function useDeferredModule<T>(load: () => Promise<T>) {
  const result = useViewModule(load);
  if (result?.status === 'failed') throw result.error;
  return result?.value;
}

function DeferredViewport({
  loadingLabel,
  ...props
}: ComponentProps<typeof GlobeViewport> & { loadingLabel: string }) {
  const viewport = useDeferredModule(loadViewport);
  return viewport ? (
    <viewport.GlobeViewport {...props} />
  ) : (
    <GlobeFallback label={loadingLabel} />
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
  resetKey: string;
  scope: string;
}

interface ErrorBoundaryState {
  failed: boolean;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`${this.props.scope} failed`, error, info);
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function App() {
  const [dialog, setDialog] = useState<
    'about' | ReturnType<typeof shareSnapshot> | null
  >(null);
  // A private snapshot connects the separately bounded mode and viewport.
  // Only the viewport subscribes, so animation ticks never render the shell.
  const [globe] = useState(() => createStore(() => LOBBY_GLOBE));
  const locale = useAppStore((state) => state.locale);
  const activeMode = useAppStore((state) => state.activeMode);
  const point = useAppStore((state) => state.point);
  const selectMode = useAppStore((state) => state.selectMode);
  const exitMode = useAppStore((state) => state.exitMode);
  const navigationNotice = useAppStore((state) => state.navigationNotice);
  const dismissNavigationNotice = useAppStore(
    (state) => state.dismissNavigationNotice,
  );
  const requestCameraFocus = useAppStore((state) => state.requestCameraFocus);
  const setLocale = useAppStore((state) => state.setLocale);
  const t = messages[locale];
  // The lobby card a mode was entered from, so returning restores focus to
  // it; a direct URL entry falls back to the lobby heading.
  const lobbyEntryModeRef = useRef<ModeId | null>(null);
  useUrlState();

  function enterMode(mode: ModeId) {
    lobbyEntryModeRef.current = activeMode === null ? mode : null;
    if (mode !== activeMode) selectMode(mode);
    window.requestAnimationFrame(() => {
      document.getElementById('mode-title')?.focus();
    });
  }

  function returnToLobby() {
    const entryMode = lobbyEntryModeRef.current;
    lobbyEntryModeRef.current = null;
    exitMode();
    window.requestAnimationFrame(() => {
      const card = entryMode
        ? document.querySelector<HTMLElement>(
            `[data-lobby-mode="${entryMode}"]`,
          )
        : null;
      (card ?? document.getElementById('lobby-heading'))?.focus();
    });
  }

  useEffect(() => {
    // Overlap the quality-selected asset with the renderer imports. The
    // surface owns errors and fallback, including a failed module download.
    // A direct cartogram link has its own surface. The scene will request
    // ordinary geography on fallback or when leaving that observation.
    if (
      useAppStore.getState().activeMode === 'reshaped' ||
      typeof WebGL2RenderingContext === 'undefined' ||
      !getRuntimeWebGLSupport()
    )
      return;
    void import('../features/globe/vectorGlobeLoader')
      .then(({ preloadVectorGlobe }) =>
        preloadVectorGlobe(getRuntimeQualityProfile().vectorDetail),
      )
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    document.title =
      locale === 'zh'
        ? 'Mundus · 交互式三维地球实验室'
        : 'Mundus · Interactive terrestrial laboratory';
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        'content',
        locale === 'zh'
          ? 'Mundus — 用不同的观察方式重新认识地球。'
          : 'Mundus — See Earth again through different ways of observing.',
      );
  }, [locale]);

  return (
    <main className={styles.shell}>
      {navigationNotice ? (
        <div className={styles.notice} role="status">
          <p>
            {navigationNotice === 'retired-mode'
              ? t.retiredModeNotice
              : t.unknownModeNotice}
          </p>
          <button
            type="button"
            onClick={dismissNavigationNotice}
            aria-label={t.dismissNotice}
          >
            ×
          </button>
        </div>
      ) : null}
      <div className={styles.stage} data-testid="app-stage">
        <header className={styles.header} data-surname-label-obstacle>
          <div className={styles.brandBlock}>
            <a
              className={styles.brand}
              href="./"
              aria-label={t.home}
              onClick={(event) => {
                if (activeMode !== null) {
                  event.preventDefault();
                  returnToLobby();
                }
              }}
            >
              MUNDUS
            </a>
            <p className={styles.eyebrow}>{t.laboratory}</p>
          </div>
          <ModeSwitcher
            locale={locale}
            activeMode={activeMode}
            onSelect={enterMode}
          />
          <div className={styles.actions}>
            <button
              className={styles.textButton}
              type="button"
              onClick={() => setDialog(shareSnapshot(useAppStore.getState()))}
            >
              {t.share}
            </button>
            <button
              className={styles.textButton}
              type="button"
              onClick={() => setDialog('about')}
            >
              {t.about}
            </button>
            <button
              className={styles.languageButton}
              type="button"
              onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
              aria-label={t.changeLanguage}
            >
              {locale === 'zh' ? 'EN' : '中'}
            </button>
          </div>
        </header>

        {activeMode === null ? (
          <ExhibitLobby locale={locale} onEnter={enterMode} />
        ) : (
          <section
            key={activeMode}
            className={styles.intro}
            data-mode={activeMode}
            data-surname-label-obstacle
            aria-labelledby="mode-title"
          >
            <h1 id="mode-title" tabIndex={-1}>
              {locale === 'zh'
                ? MODE_DEFINITIONS[activeMode].titlePhrases.zh.map(
                    (phrase, index) => (
                      <span key={phrase}>
                        {index > 0 ? <wbr /> : null}
                        <span className={styles.titlePhrase} data-title-phrase>
                          {phrase}
                        </span>
                      </span>
                    ),
                  )
                : MODE_DEFINITIONS[activeMode].title.en}
            </h1>
            <p>{MODE_DEFINITIONS[activeMode].question[locale]}</p>
          </section>
        )}

        <ErrorBoundary
          resetKey={activeMode ?? 'lobby'}
          scope="Country selection"
          fallback={
            <RecoverableFallback
              label={t.componentFailed}
              retryLabel={t.retry}
            />
          }
        >
          <Suspense fallback={null}>
            <CountrySelection />
          </Suspense>
        </ErrorBoundary>

        <ErrorBoundary
          resetKey={activeMode ?? 'lobby'}
          scope="Globe viewport"
          fallback={
            <RecoverableFallback
              label={t.componentFailed}
              retryLabel={t.retry}
              globe
            />
          }
        >
          <DeferredViewport
            loadingLabel={t.loadingGlobe}
            diagnosticResetKey={`${activeMode ?? 'lobby'}:${point.latitude},${point.longitude}`}
            fallbackLabel={t.fallback}
            contextLostLabel={t.contextLost}
            ariaLabel={t.globeLabel}
            keyboardInstructions={t.globeKeyboard}
            keyboardMovedLabel={t.globeMoved}
            keyboardZoomedLabel={t.globeZoomed}
            keyboardSelectedLabel={t.globeSelected}
            globe={globe}
          />
        </ErrorBoundary>
        <FirstInteractionHint locale={locale} inLobby={activeMode === null} />
      </div>

      {activeMode !== null ? (
        <ModeBoundary
          mode={activeMode}
          label={t.componentFailed}
          retry={t.retry}
          returnLabel={t.returnToLobby}
          onReturnToLobby={returnToLobby}
        >
          <DeferredMode
            locale={locale}
            globe={globe}
            onCameraFocus={requestCameraFocus}
          />
        </ModeBoundary>
      ) : null}

      <HoverCountryLabel locale={locale} />

      <p className={styles.credit}>
        <span>{activeMode === 'crime' ? t.crimeCredit : t.creditLine}</span>
        <button type="button" onClick={() => setDialog('about')}>
          {t.creditMore}
        </button>
      </p>

      {dialog && (
        <ShellDialog
          locale={locale}
          dialog={dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </main>
  );
}

function HoverCountryLabel({ locale }: { locale: Locale }) {
  const country = useAppStore((state) => state.hoveredCountry);
  return country ? (
    <p className={styles.hoverLabel}>{displayCountryName(country, locale)}</p>
  ) : null;
}

function ShellDialog({
  locale,
  dialog,
  onClose,
}: {
  locale: Locale;
  dialog: 'about' | ReturnType<typeof shareSnapshot>;
  onClose: () => void;
}) {
  const t = messages[locale];
  const title = dialog === 'about' ? t.about : t.share;
  const placeholder = (failed: boolean) => (
    <Dialog
      titleId="pending-dialog"
      title={title}
      closeLabel={locale === 'zh' ? '关闭' : 'Close'}
      onClose={onClose}
    >
      {failed ? (
        <>
          <p role="alert">{t.componentFailed}</p>
          <button type="button" onClick={() => window.location.reload()}>
            {t.retry}
          </button>
        </>
      ) : (
        <p role="status">{locale === 'zh' ? '正在载入…' : 'Loading…'}</p>
      )}
    </Dialog>
  );
  return (
    <ErrorBoundary resetKey={title} scope="Dialog" fallback={placeholder(true)}>
      <Suspense fallback={placeholder(false)}>
        {dialog === 'about' ? (
          <AboutDialog locale={locale} onClose={onClose} />
        ) : (
          <ShareDialog
            locale={locale}
            initialSnapshot={dialog}
            onClose={onClose}
          />
        )}
      </Suspense>
    </ErrorBoundary>
  );
}

function GlobeFallback({ label }: { label: string }) {
  return (
    <section className={styles.fallback} role="img" aria-label={label}>
      <div />
      <p>{label}</p>
    </section>
  );
}

// Queue the active cartogram before the panel imports so that a busy
// connection can fetch its inputs while the rest of the view loads.
function DeferredMode(props: ModeExperienceProps) {
  const reshaped = useReshapedDataset();
  const mode = useDeferredModule(loadMode);
  return mode ? (
    <mode.ModeExperience {...props} reshaped={reshaped} />
  ) : (
    <div hidden data-mode-pending />
  );
}

function ModeBoundary({
  mode,
  label,
  retry,
  returnLabel,
  onReturnToLobby,
  children,
}: {
  mode: string;
  label: string;
  retry: string;
  returnLabel: string;
  onReturnToLobby: () => void;
  children: ReactNode;
}) {
  return (
    <ErrorBoundary
      resetKey={mode}
      scope={`${mode} experience`}
      fallback={
        <RecoverableFallback
          label={label}
          retryLabel={retry}
          returnLabel={returnLabel}
          onReturnToLobby={onReturnToLobby}
        />
      }
    >
      {children}
    </ErrorBoundary>
  );
}

function RecoverableFallback({
  label,
  retryLabel,
  returnLabel,
  onReturnToLobby,
  globe = false,
}: {
  label: string;
  retryLabel: string;
  returnLabel?: string;
  onReturnToLobby?: () => void;
  globe?: boolean;
}) {
  return (
    <section
      className={globe ? styles.recoverableGlobe : styles.recoverableMode}
      role="alert"
    >
      <p>{label}</p>
      <button type="button" onClick={() => window.location.reload()}>
        {retryLabel}
      </button>
      {!globe && returnLabel && onReturnToLobby ? (
        <button type="button" onClick={onReturnToLobby}>
          {returnLabel}
        </button>
      ) : null}
    </section>
  );
}
