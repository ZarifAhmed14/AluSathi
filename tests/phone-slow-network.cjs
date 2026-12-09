const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4183';
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    await context.addInitScript(() => { localStorage.setItem('alusathi-lang', 'bn'); sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer'); });
    const page = await context.newPage(); page.setDefaultTimeout(45000);
    const network = await context.newCDPSession(page);
    await network.send('Network.enable');
    await network.send('Network.emulateNetworkConditions', { offline: false, latency: 250, downloadThroughput: 180 * 1024, uploadThroughput: 60 * 1024 });
    const checks = [];
    for (const route of ['/', '/farmer', '/selling-preparation', '/marketplace/buyer.html#buyer-plan']) {
      const start = Date.now(); await page.goto(base + route, { waitUntil: 'domcontentloaded' });
      await page.locator('header').first().waitFor(); await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow: ' + route);
      const images = page.locator('img').filter({ visible: true });
      for (const image of (await images.all()).slice(0, 3)) await image.evaluate(async element => { if (element.loading !== 'lazy') await element.decode(); });
      const headings = await page.locator('h1,h2').allTextContents(); assert(headings.some(text => /[\u0980-\u09ff]/.test(text)), 'Bangla heading missing: ' + route);
      checks.push({ route, readyMs: Date.now() - start, overflow: false });
    }
    fs.mkdirSync('test-results', { recursive: true });
    fs.writeFileSync('test-results/phone-slow-network.json', JSON.stringify({ viewport: '360x800', latencyMs: 250, downloadKBps: 180, checks }, null, 2));
    console.log('PASS: four main phone screens render Bangla content and visible artwork without overflow under throttled internet.'); console.log(checks);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
