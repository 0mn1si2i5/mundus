import { expect, test } from '@playwright/test';
import { globeCenter, globeRegion, switchMode } from './helpers';

test('switching measures during the first raster transfer reuses common downloads', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const paths: string[] = [];
  page.on('request', (r) => paths.push(new URL(r.url()).pathname));
  const country = /\/ids-country-[^/]+\.bin$/u;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(country, async (route) => {
    await pending;
    await route.continue();
  });
  try {
    await Promise.all([
      page.waitForRequest(country),
      page.goto('./?v=2&mode=reshaped'),
    ]);
    const panel = page.getByRole('region', { name: '变形地球控件' });
    await expect(panel).toBeVisible();
    const expand = panel.getByRole('button', { name: '展开变形地球控件' });
    if (await expand.isVisible()) await expand.click();
    await expect(
      panel.getByRole('radio', { name: 'GDP', exact: true }),
    ).toBeVisible();
    await Promise.all([
      page.waitForRequest(/\/inverse-gdp-[^/]+\.bin$/u),
      panel.getByRole('radio', { name: 'GDP', exact: true }).check(),
    ]);
    await expect(page).toHaveURL(/metric=gdp/u);
  } finally {
    release();
  }
  await expect(globeRegion(page)).toHaveAttribute(
    'data-reshaped-renderer-active',
    'true',
  );
  await expect(globeRegion(page)).toHaveAttribute(
    'data-morph-state',
    'settled',
  );
  await expect(page.getByTestId('reshaped-result')).toContainText('经济');
  expect(paths.filter((path) => country.test(path))).toHaveLength(1);
  for (const key of ['units', 'values', 'inverse-population', 'inverse-gdp']) {
    expect(
      paths.filter((path) => path.includes('/' + key + '-')),
      key,
    ).toHaveLength(1);
  }
});

test('a corrupt cartogram raster is rejected before upload and retry gets a fresh copy', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const country = /\/ids-country-[^/]+\.bin$/u;
  let calls = 0;
  await page.route(country, async (route) => {
    calls++;
    if (calls > 1) return route.continue();
    const response = await route.fetch();
    const bytes = await response.body();
    bytes[0] = bytes[0]! ^ 1;
    await route.fulfill({ response, body: bytes });
  });
  await page.goto('./?v=2&mode=reshaped');
  await expect(page.getByText('变形地球数据暂时不可用。')).toBeVisible();
  await expect(globeRegion(page)).toHaveAttribute(
    'data-reshaped-renderer-active',
    'false',
  );
  await page.getByRole('button', { name: '重新载入', exact: true }).click();
  await expect(globeRegion(page)).toHaveAttribute(
    'data-reshaped-renderer-active',
    'true',
  );
  await expect(page.getByTestId('reshaped-result')).toContainText('中国');
  expect(calls).toBe(2);
  await switchMode(page, '地球另一端');
  await expect(globeRegion(page)).toHaveAttribute('data-vector-state', 'ready');
});

test('leaving before the first frame cancels the common map and re-entry starts cleanly', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (/\/ids-country-[^/]+\.bin$/u.test(String(input))) {
        init?.signal?.addEventListener(
          'abort',
          () => {
            document.documentElement.dataset.rasterCancelled = 'true';
          },
          { once: true },
        );
      }
      return original(input, init);
    };
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const country = /\/ids-country-[^/]+\.bin$/u;
  let calls = 0;
  await page.route(country, async (route) => {
    if (++calls === 1) await pending;
    await route.continue();
  });
  try {
    await Promise.all([
      page.waitForRequest(country),
      page.goto('./?v=2&mode=reshaped'),
    ]);
    await switchMode(page, '地球另一端');
    await expect(page.locator('html')).toHaveAttribute(
      'data-raster-cancelled',
      'true',
    );
  } finally {
    release();
  }
  await expect(globeRegion(page)).toHaveAttribute('data-vector-state', 'ready');
  await switchMode(page, '变形地球');
  await expect(globeRegion(page)).toHaveAttribute(
    'data-reshaped-renderer-active',
    'true',
  );
  await expect(page.getByTestId('reshaped-result')).toContainText('中国');
  expect(calls).toBe(2);
});

test('without WebGL, precise country lookup still works without downloading a distortion field', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
      apply(target, canvas, args) {
        if (args[0] === 'webgl2') return null;
        return Reflect.apply(target, canvas, args);
      },
    });
  });
  const paths: string[] = [];
  page.on('request', (r) => paths.push(new URL(r.url()).pathname));
  await page.goto('./?v=2&mode=reshaped&point=50.8503,4.3517&metric=lights');
  const card = page.getByTestId('reshaped-result');
  await expect(card.locator('strong')).toContainText('比利时');
  await expect(card.locator('dl')).toContainText('世界占比');
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(paths.filter((p) => p.includes('/ids-country-'))).toHaveLength(1);
  expect(
    paths.filter((p) => /\/(?:inverse-|ids-patches-|ReshapedLayer-)/u.test(p)),
  ).toEqual([]);
  await expect(card).toContainText(
    '此设备无法显示变形地图，仍可查看数值和排行。',
  );
});

test('a missing ordinary globe decoder cannot block a direct cartogram or picking on exit', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let attempts = 0;
  await page.route(/\/vectorGlobeLoader-[^/]+\.js$/u, (route) => {
    attempts++;
    return route.abort();
  });
  await page.goto('./?v=2&mode=reshaped');
  const globe = globeRegion(page);
  await expect(globe).toHaveAttribute('data-reshaped-renderer-active', 'true');
  await expect(globe).toHaveAttribute('data-morph-state', 'settled');
  expect(attempts).toBe(0);
  await switchMode(page, '地球另一端');
  await expect(globe).toHaveAttribute('data-vector-state', 'error');
  await expect(globe).toHaveAttribute(
    'data-vector-raster-fallback-visible',
    'true',
  );
  expect(attempts).toBe(1);
  const center = await globeCenter(page);
  await page.mouse.click(center.x, center.y);
  await expect(globe).toHaveAttribute('data-globe-pick-revision', /[1-9]\d*/u);
});
