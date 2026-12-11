import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { tableNames } from '../public/schedule.js';

async function accessibility(page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
}

test('desktop scrubs the route, compares two disruptions and exports source evidence', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Route 4 replay' })).toBeVisible();
  await expect(page.locator('#clock')).toHaveText('08:25:00');
  await expect(page.locator('#map-count')).toHaveText('1 observed · 1 interpolated');
  await expect(page.locator('[data-vehicle="H-42"]')).toHaveClass(/interpolated/);
  await expect(page.locator('[data-vehicle="H-43"]')).toHaveClass(/observed/);
  await expect(page.locator('li.gap')).toContainText('17m');
  await expect(page.locator('li.bunch')).toContainText('3m');
  await expect(page.locator('#headways')).not.toContainText('null');
  await expect(page.getByRole('row', { name: /h42 08:15:00 08:22:00 7m late Observed departure/ })).toBeVisible();
  await accessibility(page);
  await page.screenshot({ path: info.outputPath('dwellclock-desktop.png'), fullPage: true });

  await page.locator('li.gap').getByRole('button').click();
  await expect(page.locator('#clock')).toHaveText('08:22:00');
  await expect(page.locator('#map-count')).toHaveText('1 observed · 0 interpolated');
  await page.getByRole('button', { name: 'Forward one minute' }).click();
  await expect(page.locator('#clock')).toHaveText('08:23:00');
  await expect(page.locator('#map-count')).toHaveText('0 observed · 0 interpolated');
  const playhead = page.getByRole('slider', { name: 'Service time' });
  await playhead.focus();
  await playhead.press('Home');
  await expect(page.locator('#clock')).toHaveText('08:00:00');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByText(/^Recording quality/).click();
  await expect(page.getByText('Exact duplicate rows')).toBeVisible();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export review' }).click();
  const file = await event;
  expect(file.suggestedFilename()).toBe('dwellclock-review.json');
  const report = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(report.intervals.map(row => row.kind)).toEqual(['gap', 'bunch', 'regular']);
  expect(report.quality.unknownTrips).toBe(1);
  expect(report.schedule[1].time - report.schedule[1].planned).toBe(420);
  expect(errors).toEqual([]);
});

test('mobile imports a different real file selection and preserves the previous replay on rejection', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    baseURL: 'http://127.0.0.1:8086' });
  const page = await context.newPage();
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  try {
    await page.goto('/');
    await expect(page.locator('#clock')).toHaveText('08:25:00');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await accessibility(page);
    await page.screenshot({ path: info.outputPath('dwellclock-narrow.png'), fullPage: true });

    const files = await Promise.all(tableNames.map(async name => {
      let text = await readFile('examples/harbor/' + name, 'utf8');
      if (name === 'routes.txt') text = text.replace(',4,', ',19R,');
      return { name, mimeType: 'text/plain', buffer: Buffer.from(text) };
    }));
    const customRecording = (await readFile('examples/harbor/positions.csv', 'utf8')).replaceAll('H-', 'Board-');
    const open = page.getByRole('button', { name: 'Import files' });
    const dialog = page.getByRole('dialog', { name: 'Import a service day' });
    await open.click();
    await dialog.getByLabel('GTFS tables').setInputFiles(files);
    await dialog.getByLabel('Vehicle recording CSV').setInputFiles({
      name: 'local-recording.csv', mimeType: 'text/csv', buffer: Buffer.from(customRecording),
    });
    await dialog.getByRole('button', { name: 'Open replay' }).click();
    await expect(page.getByRole('heading', { name: 'Route 19R replay' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Headway checkpoint', exact: true }).selectOption({ label: 'Market Hall' });
    await page.locator('li.bunch').getByRole('button').click();
    await expect(page.locator('[data-vehicle="Board-43"]')).toHaveClass(/observed/);
    await expect(page.getByText('Replay imported.', { exact: true })).toBeVisible();

    await open.click();
    await dialog.getByLabel('Vehicle recording CSV').setInputFiles({
      name: 'invalid.csv', mimeType: 'text/csv', buffer: Buffer.from('invalid\nvalue\n'),
    });
    await dialog.getByRole('button', { name: 'Open replay' }).click();
    await expect(dialog.getByRole('alert')).toContainText('requires the vehicle_id column');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Route 19R replay' })).toBeVisible();
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:8086/'))).toEqual([]);
  } finally { await context.close(); }
});

test('loopback service exposes only declared static files', async ({ request }) => {
  expect((await request.get('/')).headers()['content-security-policy']).toContain("default-src 'none'");
  expect((await request.head('/examples/harbor/positions.csv')).status()).toBe(200);
  expect((await request.get('/package-lock.json')).status()).toBe(404);
  expect((await request.post('/')).status()).toBe(405);
  expect((await request.get('/', { headers: { Host: 'example.invalid:8086' } })).status()).toBe(421);
});
