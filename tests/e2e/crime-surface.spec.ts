import { expect, test } from '@playwright/test';
import { globeRegion } from './helpers';

test('streams administrative polygons on zoom and rotation without selecting another place', async ({
  page,
}) => {
  const assets: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/data/crime/')) assets.push(path);
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?mode=crime&v=2&point=46.2%2C5.21');
  const globe = globeRegion(page);
  await expect(globe).toHaveAttribute('data-crime-surface', 'vector');
  await expect(globe).toHaveAttribute('data-camera-focus-state', 'complete');
  const selection = new URL(page.url()).searchParams.get('point');

  // Each tile spans 30 degrees. The camera starts over France in tile 54.
  await globe.focus();
  for (let step = 0; step < 10; step++) await page.keyboard.press('=');
  const tile54 = /(?:^|,)54(?:,|$)/u;
  await expect(globe).toHaveAttribute('data-crime-visible-tiles', tile54);
  // Turn the camera 105° west over North America, leaving the selected point in France.
  for (let step = 0; step < 7; step++)
    await page.keyboard.press('Shift+ArrowRight');
  await expect(globe).toHaveAttribute(
    'data-crime-visible-tiles',
    /(?:^|,)50(?:,|$)/u,
  );
  await expect(globe).not.toHaveAttribute('data-crime-visible-tiles', tile54);
  expect(new URL(page.url()).searchParams.get('point')).toBe(selection);
  expect(assets.some((path) => path.endsWith('/surface.bin'))).toBe(true);
  expect(assets.some((path) => path.endsWith('/surface-50.bin'))).toBe(true);
  expect(assets.some((path) => path.endsWith('.png'))).toBe(false);
  expect(assets.some((path) => path.endsWith('USA-homicide.json'))).toBe(false);
});

test('keeps the local result visible and retries a failed vector overview', async ({
  page,
}) => {
  const file = '**/data/crime/surface.bin';
  await page.route(file, (route) => route.abort());
  await page.goto('./?mode=crime&v=2&point=46.2%2C5.21');
  const card = page.locator('[data-crime-result]');
  await expect(
    card.getByRole('heading', { name: '安省（Ain）' }),
  ).toBeVisible();
  await expect(card).toContainText('部分地图边界未能加载');
  await page.unroute(file);
  await card.getByRole('button', { name: '重新加载' }).click();
  await expect(globeRegion(page)).toHaveAttribute(
    'data-crime-surface',
    'vector',
  );
  await expect(card).not.toContainText('部分地图边界未能加载');
});
