import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

/** Every test also fails on console problems, policy violations or external requests. */
const test = base.extend<{ page: Page }>({
  page: async ({ page, baseURL }, provide) => {
    const problems: string[] = [];
    const origin = new URL(baseURL ?? '').origin;
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('request', (request) => {
      if (!request.url().startsWith(origin) && !request.url().startsWith('data:')) {
        problems.push(`External request: ${request.url()}`);
      }
    });
    await provide(page);
    expect(problems).toEqual([]);
  },
});

const state = (page: Page) => page.getByTestId('connection-state');
const feedCount = (page: Page) => page.getByTestId('feed-count');

async function openLive(page: Page, path = '/?severity=all') {
  await page.goto(path);
  await expect(state(page)).toHaveText('Live');
  await expect(page.locator('button.row').first()).toBeVisible();
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings and diagnostics' }).click();
  return page.getByRole('dialog');
}

test('sends the security headers', async ({ page }) => {
  const response = await page.goto('/');
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("default-src 'none'");
  expect(headers['content-security-policy']).toContain("require-trusted-types-for 'script'");
  expect(headers['x-content-type-options']).toBe('nosniff');
});

test('goes live and shows KPIs, chart and events', async ({ page }) => {
  await openLive(page);
  await expect(page.getByTestId('kpi-Events')).toBeVisible();
  await expect(page.locator('.plot canvas')).toBeVisible();
  expect(await page.locator('button.row').count()).toBeLessThan(40);
});

test('opens on critical events', async ({ page }) => {
  await page.goto('/');
  await expect(state(page)).toHaveText('Live');
  await expect(page.getByTestId('kpi-Critical')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('button.row .cell-severity').first()).toHaveText('Critical', {
    timeout: 20_000,
  });
});

test('pauses everything and resumes', async ({ page }) => {
  await openLive(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(state(page)).toHaveText('Paused');
  const frozen = await feedCount(page).textContent();
  await expect(page.getByText(/[1-9]\d* new events since/)).toBeVisible();
  await expect(feedCount(page)).toHaveText(frozen ?? '');
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(feedCount(page)).not.toHaveText(frozen ?? '');
});

test('keeps filters in the address and applies them', async ({ page }) => {
  await openLive(page, '/?severity=info&window=300');
  await expect(page.getByLabel('Severity')).toHaveValue('info');
  await expect(page.locator('button.row .cell-severity').first()).toHaveText('Info');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\?severity=all&window=300$/);
});

test('recovers from a dropped connection', async ({ page }) => {
  await openLive(page);
  const dialog = await openSettings(page);
  await dialog.getByLabel('Server outage (refuse connections)').check();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(state(page)).toHaveText('Reconnecting');
  await expect(page.getByText('Showing the last data received')).toBeVisible();
  const again = await openSettings(page);
  await again.getByLabel('Server outage (refuse connections)').uncheck();
  await again.getByRole('button', { name: 'Close' }).click();
  // Backoff reconnects without any operator action.
  await expect(state(page)).toHaveText('Live', { timeout: 20_000 });
});

test('detects a silent feed', async ({ page }) => {
  await openLive(page);
  const dialog = await openSettings(page);
  await dialog.getByLabel('Silent feed (open but sends nothing)').check();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(state(page)).toHaveText('Reconnecting', { timeout: 12_000 });
});

test('stays responsive through bursts and keeps rows bounded', async ({ page }) => {
  await openLive(page);
  const dialog = await openSettings(page);
  await dialog.getByLabel('Events per second').selectOption('5000');
  for (let i = 0; i < 3; i += 1) {
    await dialog.getByRole('button', { name: 'Send burst of 5,000' }).click();
  }
  await expect(dialog.getByTestId('count-Rows held in memory')).toHaveText('1,000');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(state(page)).toHaveText('Paused');
});

test('holds the reading position while new events arrive', async ({ page }) => {
  await openLive(page);
  const list = page.getByRole('region', { name: 'Event rows' });
  await page.waitForTimeout(1_500);
  await list.evaluate((el) => el.scrollTo({ top: 400 }));
  await page.waitForTimeout(300);
  const topRow = () =>
    list.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const row = document.elementFromPoint(box.left + 40, box.top + box.height / 2);
      return row?.closest('button')?.textContent ?? '';
    });
  const before = await topRow();
  await page.waitForTimeout(1_500);
  expect(await topRow()).toBe(before);
  await page.getByRole('button', { name: /new events/ }).click();
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(0);
});

test('opens event detail from the keyboard', async ({ page }) => {
  await openLive(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.locator('button.row').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Event ID');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('never scrolls sideways', async ({ page }) => {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await openLive(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no detectable accessibility violations in the ${colorScheme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openLive(page);
    await page.getByRole('button', { name: 'Pause' }).click();
    const scan = () =>
      new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect((await scan()).violations).toEqual([]);
    await openSettings(page);
    expect((await scan()).violations).toEqual([]);
  });
}

test('loads source names over REST and exports a CSV file', async ({ page }) => {
  await openLive(page);
  await expect(
    page.getByLabel('Source').locator('option', { hasText: 'API gateway' }),
  ).toBeAttached();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('events.csv');
});
