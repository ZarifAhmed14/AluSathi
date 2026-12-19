const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
const weather = {
  current: { temperature_2m: 23, relative_humidity_2m: 95, precipitation: 2, weather_code: 61 },
  daily: { time: ['2026-10-17', '2026-10-18', '2026-10-19'], temperature_2m_max: [25, 25, 25], temperature_2m_min: [18, 18, 18], precipitation_sum: [4, 2, 0], wind_gusts_10m_max: [20, 20, 20], weather_code: [61, 61, 3] },
  hourly: { time: ['2026-10-17', '2026-10-18', '2026-10-19'].flatMap(date => Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`)), temperature_2m: Array(72).fill(18), relative_humidity_2m: Array(72).fill(95) },
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 667 }]) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
      await context.addInitScript(() => {
        localStorage.setItem('alusathi-lang', 'bn');
        localStorage.setItem('alusathi-planting-age', '30to60');
        localStorage.setItem('alusathi-planting-age-recorded', '2026-10-17');
        localStorage.setItem('alusathi-field-diary-v1', JSON.stringify([{ id: 'check-1', createdAt: new Date().toISOString(), mode: 'quick', risk: 'uncertain', label: 'unknown', district: 'Rangpur', scanCount: 1, affectedCount: 0, triage: true, thumbnails: ['data:image/jpeg;base64,/9j/2Q=='] }]));
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      });
      await context.route('https://api.open-meteo.com/**', route => route.fulfill({ json: weather }));
      const page = await context.newPage();
      await page.goto(`${base}/farmer`, { waitUntil: 'domcontentloaded' });
      await page.locator('.weather-current').getByText('২৩°').waitFor();
      assert.match(await page.locator('.weather-readings').innerText(), /৯৫%/);
      await page.locator('.today-task-list .today-weather-reason').waitFor();
      assert.equal(await page.locator('.weather-chip select').count(), 0);
      const checks = page.locator('.today-task-check input');
      assert.ok(await checks.count() > 0 && await checks.count() <= 3);
      await page.locator('.today-task-toggle').first().click();
      await page.locator('.today-task-details').first().waitFor();
      await checks.first().check();
      const taskActions = await page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]'));
      assert.equal(taskActions[0].kind, 'task', 'Ticking a task saves a dated action');

      await page.locator('a[href="/farmer#diary"]:visible').first().click();
      await page.locator('.notebook-record').first().waitFor();
      assert.equal(await page.locator('.notebook-record').count(), 2, 'Saved photo and completed task share one timeline');
      assert.match(await page.locator('.farm-notebook').innerText(), /আগের ছবির রেকর্ড/);
      await page.locator('.farmer-profile-trigger').click();
      await page.locator('.profile-sidebar button').nth(1).click();
      await page.locator('#profile-field').waitFor();
      await page.locator('.profile-exit').click();
      await page.locator('.weather-current').waitFor();
      await context.setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));
      await page.locator('.offline-status').waitFor();
      assert.equal(await page.locator('.today-task-check input:checked').count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'No horizontal overflow');
      await page.screenshot({ path: `test-results/farmer-today-${viewport.width}.png`, fullPage: true });
      await context.close();
    }
    console.log('Farmer today tasks, rain guidance, field profile, offline state and responsive layout passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
