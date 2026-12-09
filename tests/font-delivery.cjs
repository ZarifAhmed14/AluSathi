const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4206';
const before = process.argv[2] === 'before';
async function loadFonts(page) {
  const loaded = await page.evaluate(async () => {
    const faces = [...document.fonts].filter(face => /Fraunces|Hind Siliguri|Plus Jakarta Sans/.test(face.family));
    await Promise.all(faces.map(face => document.fonts.load(`${face.weight} 20px ${face.family}`, 'বাংলা Potato 123')));
    return faces.map(face => ({ family: face.family, weight: face.weight, status: face.status }));
  });
  assert.equal(loaded.length, 11);
  assert(loaded.every(face => face.status === 'loaded'), JSON.stringify(loaded));
}
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const sources = [];
    page.on('request', req => { if (/\/fonts\/.*\.(ttf|woff2)$/.test(req.url())) sources.push(req.url()); });
    await page.goto(base + '/signup');
    await loadFonts(page);
    const extension = before ? '.ttf' : '.woff2';
    assert.equal(new Set(sources.filter(url => new URL(url).pathname.startsWith('/fonts/') && url.endsWith(extension))).size, 11);
    if (!before) assert(!sources.some(url => url.endsWith('.ttf')), 'Supported browsers must not download duplicate TTF fonts');
    await context.close();
    if (!before) {
      const fallback = await browser.newContext({ serviceWorkers: 'block' });
      await fallback.route('**/fonts/*.woff2', route => route.abort('failed'));
      const page = await fallback.newPage();
      await page.goto(base + '/signup');
      await loadFonts(page);
      const ttf = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => /\/fonts\/.*\.ttf$/.test(r.name)).length);
      assert.equal(ttf, 11, 'All original TTF fallbacks still work');
      await fallback.close();
    }
    const offline = await browser.newContext({ serviceWorkers: 'allow' });
    const pageOffline = await offline.newPage();
    await pageOffline.goto(base + '/signup');
    await pageOffline.waitForFunction(async () => {
      await navigator.serviceWorker.ready;
      return Boolean(navigator.serviceWorker.controller);
    }, null, { timeout: 60000 });
    const cached = await pageOffline.evaluate(async () => {
      const paths = [];
      for (const name of await caches.keys()) {
        if (name.startsWith('workbox-precache')) {
          const requests = await (await caches.open(name)).keys();
          paths.push(...requests.map(req => new URL(req.url).pathname));
        }
      }
      return paths;
    });
    assert.equal(cached.filter(url => url.startsWith('/fonts/') && url.endsWith(extension)).length, 11);
    if (!before) assert.equal(cached.filter(url => url.startsWith('/fonts/') && url.endsWith('.ttf')).length, 0);
    await offline.setOffline(true);
    await pageOffline.reload();
    await pageOffline.locator('.account-card h1').waitFor();
    await loadFonts(pageOffline);
    await offline.close();
    console.log('PASS: all 11 font weights load; offline reload retains them.' + (before ? '' : ' TTF fallback works; offline cache avoids duplicate TTF copies.'));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
