const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4206';
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await context.addInitScript(() => {
        localStorage.setItem('alusathi-lang', 'en');
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      });
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort('blockedbyclient');
        if (url.pathname === '/api/public-listings') return route.fulfill({ json: [] });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { user: null, access_token: null } });
        return route.continue();
      });
      const page = await context.newPage();
      const sceneRequests = [];
      page.on('request', req => { if (/\/field-(potato-leaves|tree-canopy)\.webp$/.test(req.url())) sceneRequests.push(req.url()); });
      await page.goto(base + '/farmer#season', { waitUntil: 'networkidle' });
      await page.locator('.farmer-season-banner').waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(3000);
      assert.deepEqual(sceneRequests, [], 'Hidden Today decorations must not download on the season tab');
      await page.evaluate(() => { location.hash = 'today'; });
      await page.locator('.farmer-today').waitFor();
      await page.locator('.farmer-field-scene img').first().scrollIntoViewIfNeeded();
      await page.waitForFunction(() => [...document.querySelectorAll('.farmer-field-scene img')].every(image => image.complete && image.naturalWidth));
      assert(sceneRequests.some(url => url.endsWith('/field-potato-leaves.webp')));
      assert(sceneRequests.some(url => url.endsWith('/field-tree-canopy.webp')));
      const task = page.locator('.today-task-toggle').first();
      await task.click();
      assert.equal(await task.getAttribute('aria-expanded'), 'true');
      await page.evaluate(() => { location.hash = 'season'; });
      await page.locator('.farmer-season-banner').waitFor();
      await page.evaluate(() => { location.hash = 'today'; });
      await page.locator('.farmer-today').waitFor();
      assert.equal(await task.getAttribute('aria-expanded'), 'true', 'Task state must survive tab switches');
      await context.close();
    }
    console.log('PASS: hidden Today decorations deferred; visible scene loads; task state survives tab switches at desktop/mobile widths.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
