import { expect, test } from '@playwright/test';
import { switchMode } from './helpers';

test('@smoke enters from the lobby and keeps France and U.S. measures place-specific', async ({
  page,
}) => {
  const assets: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/data/crime/')) assets.push(request.url());
  });
  await page.goto('./?v=2&point=46.2%2C5.21');
  expect(assets).toHaveLength(0);
  await switchMode(page, '暴力犯罪地图');
  const card = page.locator('[data-crime-result]');
  await expect(
    card.getByRole('heading', { name: '安省（Ain）' }),
  ).toBeVisible();
  await expect(card).toContainText('法国 · 故意杀人受害率');
  await expect(card.getByLabel('统计年份')).toHaveValue('latest');
  await expect(card.locator('strong')).toHaveText('0.43');
  await expect(card).toContainText('2025 年 · 省级行政区');
  await expect(card).toContainText('全国参考 · 2024 年');
  await card.getByLabel('统计年份').selectOption('2022');
  await expect(card.locator('strong')).toHaveText('1.34');
  await expect(card.getByRole('button', { name: /FBI/ })).toHaveCount(0);
  await card.getByLabel('行政区', { exact: true }).selectOption('FR-03');
  await expect(card.locator('strong')).toHaveText('0');
  await expect(
    card.getByText('受害者', { exact: true }).locator('+ dd'),
  ).toHaveText('0');
  await card.getByLabel('国家或地区').selectOption('ne-840');
  await card.getByRole('searchbox', { name: '查找行政区' }).fill('芝加哥');
  await card.getByLabel('行政区', { exact: true }).selectOption('17031');
  await card.getByRole('button', { name: /FBI/ }).click();
  await expect(card).toContainText('美国 · 暴力犯罪率（FBI 口径）');
  await expect(page).toHaveURL(/metric=us-violent/);
  await page.getByRole('button', { name: '分享', exact: true }).click();
  const shared = await page
    .getByRole('dialog')
    .getByRole('textbox')
    .inputValue();
  expect(new URL(shared).searchParams.get('metric')).toBe('us-violent');
  expect(new URL(shared).searchParams.get('period')).toBe('2022');
  await page.goto(shared);
  await expect(
    card.getByRole('heading', { name: 'Cook County (IL)' }),
  ).toBeVisible();
  await expect(card).toContainText('州级参考 · Illinois · 2022 年');
  await expect(card.getByRole('button', { name: /FBI/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await card.getByLabel('国家或地区').selectOption('ne-250');
  await expect(card.getByRole('button', { name: /FBI/ })).toHaveCount(0);
  await expect(card).toContainText('法国 · 故意杀人受害率');
  await expect(page).not.toHaveURL(/metric=us-violent/);
});

test('distinguishes municipal, missing, national and ocean observations', async ({
  page,
}) => {
  await page.goto('./?v=2&mode=crime&period=2022&point=4.65%2C-74.08');
  const card = page.locator('[data-crime-result]');
  await expect(
    card.getByRole('heading', { name: 'Bogotá, D.C.' }),
  ).toBeVisible();
  await expect(card.locator('strong')).toHaveText('12.87');
  await card.getByLabel('行政区', { exact: true }).selectOption('05004');
  await expect(card.getByRole('heading', { name: 'Abriaquí' })).toBeVisible();
  await expect(card.locator('strong')).toHaveText('—');
  await expect(card).toContainText('此行政区缺少可核实');
  await card.getByLabel('国家或地区').selectOption('ne-072');
  await expect(card.getByRole('heading', { name: '博茨瓦纳' })).toBeVisible();
  await expect(card.locator('strong')).toHaveText('13.07');
  await expect(card).toContainText('全国');
  await page.goto(
    './?v=2&mode=crime&period=2022&point=0%2C-30&metric=us-violent',
  );
  await expect(card).toContainText('所选坐标位于海上');
  await expect(page).not.toHaveURL(/metric=us-violent/);
});

test('recovers a country package and works with WebGL unavailable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      if (String(args[0]).includes('webgl')) return null;
      return Reflect.apply(original, this, args);
    } as typeof original;
  });
  await page.route('**/FRA-homicide.json', (route) => route.abort());
  await page.goto('./?v=2&mode=crime&period=2022&point=46.2%2C5.21');
  const card = page.locator('[data-crime-result]');
  await expect(card).toContainText('数据未能加载');
  await expect(card).toContainText('全国参考');
  await page.unroute('**/FRA-homicide.json');
  await card.getByRole('button', { name: '重新加载' }).click();
  await expect(
    card.getByRole('heading', { name: '安省（Ain）' }),
  ).toBeVisible();
  await expect(card.locator('strong')).toHaveText('1.34');
});

test('finds a Brazilian municipality without mounting thousands of options', async ({
  page,
}) => {
  await page.goto('./?v=2&mode=crime&period=2022&point=-22.91%2C-43.17');
  const card = page.locator('[data-crime-result]');
  await expect(
    card.getByRole('heading', { name: 'Rio de Janeiro (RJ)' }),
  ).toBeVisible();
  const select = card.getByRole('combobox', { name: '行政区' });
  expect(await select.getByRole('option').count()).toBeLessThan(85);
  await card.getByRole('searchbox', { name: '查找行政区' }).fill('3550308');
  await select.selectOption('3550308');
  await expect(
    card.getByRole('heading', { name: 'São Paulo (SP)' }),
  ).toBeVisible();
  await expect(card.locator('strong')).toHaveText('5.09');
  await expect(card).toContainText('583');
});

test('uses a labelled national estimate when the common year has no observation', async ({
  page,
}) => {
  await page.goto('./?v=2&mode=crime&point=39.9%2C116.4');
  const card = page.locator('[data-crime-result]');
  await expect(
    card.getByRole('heading', { name: '中国', exact: true }),
  ).toBeVisible();
  await expect(card).toContainText('2021 年 · 全国');
  await expect(card).toContainText('世卫组织估计');
  await expect(card.locator('strong')).toHaveText('0.67');
  await card.getByLabel('统计年份').selectOption('2022');
  await expect(card.locator('strong')).toHaveText('—');
  await expect(card).toContainText('没有可用数据');
  await expect(page).toHaveURL(/period=2022/);
  await card.getByLabel('统计年份').selectOption('latest');
  await expect(page).not.toHaveURL(/period=/);
  await expect(card.locator('strong')).toHaveText('0.67');
});

test('keeps New York boroughs distinct when searching by city and switching measures', async ({
  page,
}) => {
  await page.goto('./?v=2&mode=crime&point=40.74%2C-73.99');
  const card = page.locator('[data-crime-result]');
  const area = card.getByRole('combobox', { name: '行政区' });
  await expect(area).toHaveValue('36061');
  await card.getByRole('searchbox', { name: '查找行政区' }).fill('纽约市');
  const boroughIds = (
    await area
      .locator('option')
      .evaluateAll((options) =>
        options.map((option) => (option as HTMLOptionElement).value),
      )
  ).filter(Boolean);
  expect(boroughIds.sort()).toEqual([
    '36005',
    '36047',
    '36061',
    '36081',
    '36085',
  ]);
  await area.selectOption('36047');
  await expect(
    card.getByRole('heading', { name: 'Kings County (NY)' }),
  ).toBeVisible();
  await card.getByRole('button', { name: /FBI/ }).click();
  await expect(area).toHaveValue('36047');
  await expect(card).toContainText('州司法部门统计');
  await expect(card.locator('strong')).not.toHaveText('—');
  await card.getByLabel('统计年份').selectOption('2022');
  await expect(area).toHaveValue('36047');
  await expect(card).toContainText('2022 年 · 县');
});

test('labels modeled homicide and keeps an unavailable county violent rate distinct from its state reference', async ({
  page,
}) => {
  await page.goto('./?v=2&mode=crime&point=32.46%2C-86.46');
  const card = page.locator('[data-crime-result]');
  await expect(
    card.getByRole('heading', { name: 'Autauga County (AL)' }),
  ).toBeVisible();
  await expect(card).toContainText('CDC 县级模型估计');
  await expect(card.locator('strong')).toHaveText('8.8');
  await expect(card.getByText('受害者', { exact: true })).toHaveCount(0);
  await card.getByRole('button', { name: /FBI/ }).click();
  await expect(card.locator('strong')).toHaveText('—');
  await expect(card).toContainText('此行政区缺少可核实');
  await expect(card).toContainText('州级参考 · Alabama');
});
