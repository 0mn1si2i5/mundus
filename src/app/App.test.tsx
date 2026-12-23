import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { useAppStore } from '../state/appStore';

const failure = vi.hoisted(() => ({
  dataCalc: false as boolean,
  viewportRenders: 0,
  modeResultMode: null as string | null,
  modeControlsMode: null as string | null,
}));

vi.mock('../features/globe/GlobeViewport', () => ({
  GlobeViewport: ({ ariaLabel }: { ariaLabel?: string }) => {
    failure.viewportRenders++;
    return (
      <canvas aria-label={ariaLabel} role="region" data-testid="globe-canvas" />
    );
  },
}));

vi.mock('../features/antipodes/useGeoNamesCityIndex', () => ({
  useGeoNamesCityIndex: (enabled: boolean) =>
    enabled
      ? {
          status: 'ready',
          data: [
            {
              id: 1796236,
              name: { en: 'Shanghai', zh: '上海' },
              nameZhFallback: false,
              country: { en: 'China', zh: '中国' },
              admin1: { en: 'Shanghai', zh: '上海' },
              countryCode: 'CN',
              point: { latitude: 31.2304, longitude: 121.4737 },
              population: 24870895,
              featureCode: 'PPLA',
              aliases: [],
            },
          ],
        }
      : { status: 'idle', data: null, load: () => {} },
}));

vi.mock('../features/sunline/solar', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../features/sunline/solar')>();
  return {
    ...actual,
    observeSun: (...args: Parameters<typeof actual.observeSun>) => {
      if (failure.dataCalc)
        throw new Error('injected data calculation failure');
      return actual.observeSun(...args);
    },
  };
});

vi.mock('../features/modes/ModeResult', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../features/modes/ModeResult')>();
  const RealResult = actual.ModeResult;
  function ModeResultMock(props: Parameters<typeof RealResult>[0]) {
    if (failure.modeResultMode === props.presentation.id) {
      throw new Error('injected ModeResult failure');
    }
    return <RealResult {...props} />;
  }
  return { ...actual, ModeResult: ModeResultMock };
});

vi.mock('../features/modes/ModeControls', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../features/modes/ModeControls')>();
  const RealControls = actual.ModeControls;
  function ModeControlsMock(props: Parameters<typeof RealControls>[0]) {
    if (failure.modeControlsMode === props.presentation.id) {
      throw new Error('injected ModeControls failure');
    }
    return <RealControls {...props} />;
  }
  return { ...actual, ModeControls: ModeControlsMock };
});

function resetStore() {
  useAppStore.setState({
    locale: 'zh',
    activeMode: null,
    navigationNotice: null,
    point: { latitude: 31.2304, longitude: 121.4737 },
    selectedCountry: null,
    antipodeCountry: null,
    hoveredCountry: null,
    hasInteracted: false,
    hasMeaningfulInteraction: false,
    sunlinePlaying: false,
  });
}

function enterMode(mode: 'antipodes' | 'sunline' | 'reshaped') {
  act(() => {
    useAppStore.getState().selectMode(mode);
  });
}

function headerReturnButton() {
  return within(screen.getByRole('banner')).getByRole('link', {
    name: '回到 Mundus 展厅',
  });
}

async function expectOtherSideRecovery() {
  enterMode('antipodes');
  expect(
    screen.getByRole('heading', { name: '地球另一端' }),
  ).toBeInTheDocument();
  expect(await screen.findByTestId('globe-canvas')).toBeInTheDocument();
  // The shell mounts before the lazy panel. A second failure can leave the
  // heading and canvas intact while the destination controls never appear.
  const panel = await screen.findByRole('region', { name: '选择起点' });
  expect(
    within(panel).getByRole('button', { name: '翻到对跖点' }),
  ).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
}

describe('App mode failure and recovery', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      media,
      matches: media === '(min-width: 761px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    failure.dataCalc = false;
    failure.modeResultMode = null;
    failure.modeControlsMode = null;
    window.localStorage.setItem('mundus:discovery-hint:v1', 'dismissed');
    resetStore();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    failure.dataCalc = false;
    failure.modeResultMode = null;
    failure.modeControlsMode = null;
  });

  it('updates the hover label without rendering the viewport', async () => {
    render(<App />);
    await screen.findByTestId('globe-canvas');
    const before = failure.viewportRenders;
    act(() =>
      useAppStore
        .getState()
        .setHoveredCountry({ countryId: 'ne-352', name: 'Iceland' }),
    );
    expect(screen.getByText('冰岛')).toBeVisible();
    act(() => useAppStore.getState().setHoveredCountry(null));
    expect(screen.queryByText('冰岛')).not.toBeInTheDocument();
    expect(failure.viewportRenders).toBe(before);
  });

  it('contains a data-calculation failure while keeping the shell, canvas, and healthy modes', async () => {
    failure.dataCalc = true;
    render(<App />);
    enterMode('sunline');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(headerReturnButton()).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: '观察模式' })).getByRole(
        'button',
        { name: '姓氏观察' },
      ),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: '分享' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '切换为英文' })).toBeEnabled();
    expect(await screen.findByTestId('globe-canvas')).toBeInTheDocument();

    fireEvent.click(headerReturnButton());
    expect(
      screen.getByRole('heading', { name: '选择一种观察' }),
    ).toBeInTheDocument();

    failure.dataCalc = false;
    await expectOtherSideRecovery();
  });

  it('contains a ModeResult render failure while keeping the shell, canvas, and healthy modes', async () => {
    failure.modeResultMode = 'sunline';
    render(<App />);
    enterMode('sunline');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(headerReturnButton()).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: '观察模式' })).getByRole(
        'button',
        { name: '姓氏观察' },
      ),
    ).toBeEnabled();
    expect(await screen.findByTestId('globe-canvas')).toBeInTheDocument();

    fireEvent.click(headerReturnButton());
    expect(
      screen.getByRole('heading', { name: '选择一种观察' }),
    ).toBeInTheDocument();

    failure.modeResultMode = null;
    await expectOtherSideRecovery();
  });

  it.each(['sunline', 'reshaped'] as const)(
    'contains a %s ModeControls render failure while keeping the shell, canvas, and healthy modes',
    async (mode) => {
      failure.modeControlsMode = mode;
      render(<App />);
      enterMode(mode);

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(headerReturnButton()).toBeInTheDocument();
      expect(
        within(screen.getByRole('navigation', { name: '观察模式' })).getByRole(
          'button',
          { name: '姓氏观察' },
        ),
      ).toBeEnabled();
      expect(await screen.findByTestId('globe-canvas')).toBeInTheDocument();

      fireEvent.click(headerReturnButton());
      expect(
        screen.getByRole('heading', { name: '选择一种观察' }),
      ).toBeInTheDocument();

      failure.modeControlsMode = null;
      await expectOtherSideRecovery();
    },
  );

  it('does not unmount the shared canvas when a mode fails', async () => {
    failure.modeResultMode = 'sunline';
    render(<App />);
    enterMode('sunline');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(await screen.findByTestId('globe-canvas')).toBeInTheDocument();
  });
});
