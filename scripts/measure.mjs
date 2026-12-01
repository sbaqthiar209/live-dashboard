// Measures the production build under load. Start `npm run preview` first.
// Usage: npm run measure -- [seconds per rate] [soak seconds]
import { chromium } from '@playwright/test';

const SECONDS = Number(process.argv[2] ?? 30);
const SOAK = Number(process.argv[3] ?? 0);
const URL = process.env.MEASURE_URL ?? 'http://localhost:4173';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
  window.longTasks = [];
  window.vitals = { lcp: 0, cls: 0, worstInteraction: 0 };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.vitals.lcp = entry.startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) window.vitals.cls += entry.value;
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.interactionId) {
        window.vitals.worstInteraction = Math.max(window.vitals.worstInteraction, entry.duration);
      }
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.longTasks.push(entry.duration);
  }).observe({ type: 'longtask', buffered: false });
});
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await page.goto(`${URL}/?severity=all`);
await page.getByTestId('kpi-Events').waitFor();
await page.waitForTimeout(5_000);
const loaded = await page.evaluate(() => ({ ...window.vitals }));

const heapMb = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  return +(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1_048_576).toFixed(1);
};

async function settings(action) {
  await page.getByRole('button', { name: 'Settings and diagnostics' }).click();
  const dialog = page.getByRole('dialog');
  const result = await action(dialog);
  await dialog.getByRole('button', { name: 'Close' }).click();
  return result;
}

const counter = (dialog, name) =>
  dialog
    .getByTestId(`count-${name}`)
    .textContent()
    .then((text) => Number(text.replaceAll(',', '')));

const read = () =>
  settings(async (dialog) => ({
    updates: await counter(dialog, 'Screen updates'),
    accepted: await counter(dialog, 'Events accepted'),
    discarded: await counter(dialog, 'Discarded under load'),
    buffered: await counter(dialog, 'Rows held in memory'),
  }));

async function sample(rate, seconds) {
  await settings((dialog) => dialog.getByLabel('Events per second').selectOption(String(rate)));
  await page.waitForTimeout(3_000);
  const before = await read();
  await page.evaluate(() => (window.longTasks.length = 0));
  const started = Date.now();
  await page.waitForTimeout(seconds * 1_000);
  const tasks = await page.evaluate(() => [...window.longTasks]);
  const elapsed = (Date.now() - started) / 1_000;
  const after = await read();
  return {
    'target events/s': rate,
    seconds,
    'accepted/s': Math.round((after.accepted - before.accepted) / elapsed),
    'screen updates/s': +((after.updates - before.updates) / elapsed).toFixed(1),
    'long tasks': tasks.length,
    'longest ms': Math.round(Math.max(0, ...tasks)),
    discarded: after.discarded - before.discarded,
    'rows in memory': after.buffered,
    'rows in DOM': await page.locator('button.row').count(),
    'heap MB': await heapMb(),
  };
}

const results = [];
for (const rate of [25, 100, 1000, 5000]) results.push(await sample(rate, SECONDS));
console.table(results);

await page.getByRole('button', { name: 'Pause' }).click();
await page.getByRole('button', { name: 'Resume' }).click();
await page.waitForTimeout(500);
const interaction = await page.evaluate(() => window.vitals.worstInteraction);
console.table([
  {
    'LCP ms': Math.round(loaded.lcp),
    CLS: +loaded.cls.toFixed(3),
    'worst interaction ms': Math.round(interaction),
  },
]);

if (SOAK > 0) {
  await settings((dialog) => dialog.getByLabel('Events per second').selectOption('1000'));
  const heap = [];
  for (let elapsed = 0; elapsed <= SOAK; elapsed += 60) {
    heap.push({ 'seconds at 1,000 events/s': elapsed, 'heap MB': await heapMb() });
    if (elapsed < SOAK) await page.waitForTimeout(60_000);
  }
  console.table(heap);
}

await browser.close();
