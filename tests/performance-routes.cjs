const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4206';
const output = process.argv[2] || 'before';
const root = path.resolve('.local-data/performance-2026-12-09');
fs.mkdirSync(root, { recursive: true });
const cases = [
  ['home', '/', '.public-landing'],
  ['farmer', '/farmer#photos', '#scan .camera-stage'],
  ['season', '/farmer#season', '.farmer-season-banner'],
  ['buyer', '/marketplace/buyer.html', '.lot-card'],
  ['account', '/signup', '.account-card h1'],
  ['admin', '/admin', 'main'],
];
(async () => {
  const browser = await chromium.launch();
  const rows = [];
  try {
    for (const width of [1440, 390]) for (const [name, route, selector] of cases) for (let repeat = 0; repeat < 3; repeat++) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await context.addInitScript(() => {
        localStorage.setItem('alusathi-lang', 'en');
        localStorage.setItem('alusathi-marketplace-language', 'en');
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      });
      // Use identical deterministic reads, never an outside write or paid AI request.
      await context.route('**/*', request => {
        const url = new URL(request.request().url());
        if (url.origin !== base) return request.abort('blockedbyclient');
        if (url.pathname === '/api/admin') return request.fulfill({ json: { localAccess: false, monitoringAvailable: false, runs: [], events: [] } });
        if (url.pathname.startsWith('/api/auth/')) return request.fulfill({ json: { user: null, access_token: null } });
        if (url.pathname === '/api/public-listings') return request.fulfill({ json: [] });
        if (url.pathname.startsWith('/api/')) return request.fulfill({ status: 503, json: { detail: 'measurement fixture unavailable' } });
        return request.continue();
      });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 1250000, uploadThroughput: 250000 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const requests = new Map(), errors = [];
      cdp.on('Network.requestWillBeSent', event => requests.set(event.requestId, { url: event.request.url, type: event.type, bytes: 0 }));
      cdp.on('Network.loadingFinished', event => { if (requests.has(event.requestId)) requests.get(event.requestId).bytes = event.encodedDataLength; });
      page.on('pageerror', error => errors.push(error.message));
      const start = performance.now();
      await page.goto(base + route, { waitUntil: 'domcontentloaded' });
      await page.locator(selector).first().waitFor({ timeout: 30000 });
      const readyMs = performance.now() - start;
      await page.evaluate(() => document.fonts.ready);
      const fontsReadyMs = performance.now() - start;
      await page.waitForTimeout(3000);
      const resources = [...requests.values()];
      const fontBytes = resources.filter(r => r.type === 'Font').reduce((n, r) => n + r.bytes, 0);
      const row = { name, route, width, repeat, readyMs: Math.round(readyMs), fontsReadyMs: Math.round(fontsReadyMs), requests: resources.length, transferBytes: resources.reduce((n, r) => n + r.bytes, 0), jsBytes: resources.filter(r => r.type === 'Script').reduce((n, r) => n + r.bytes, 0), cssBytes: resources.filter(r => r.type === 'Stylesheet').reduce((n, r) => n + r.bytes, 0), fontBytes, errors, resources };
      assert.deepEqual(errors, [], `${name}/${width} runtime errors`);
      if (repeat === 0) {
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: '* { animation: none !important; transition: none !important; caret-color: transparent !important; }' });
        await page.screenshot({ path: path.join(root, `${output}-${name}-${width}.png`), fullPage: false });
      }
      rows.push(row);
      fs.writeFileSync(path.join(root, `${output}-metrics.json`), JSON.stringify({ browser: browser.version(), base, rows }, null, 2));
      console.log(JSON.stringify({ ...row, resources: undefined }));
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
