// Compare actual pages before/after lossless font packing. No external writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const sharp = require('sharp');
const base = process.env.BASE_URL || 'http://127.0.0.1:4206';
const root = path.resolve('.local-data/performance-2026-12-09');
const phase = process.argv[2] || 'after';
const routes = ['/', '/signup', '/account', '/auth', '/about', '/contact', '/privacy', '/terms', '/help', '/life-cycle', '/selling-preparation', '/selling-preparation/details', '/farmer#photos', '/farmer#today', '/farmer#season', '/farmer#diary', '/farmer#market', '/admin', '/agent-mailbox', '/agent-theatre', '/missing-route', '/marketplace/buyer.html', '/marketplace/buyer.html#buyer-plan', '/marketplace/buyer.html#notebook'];
(async () => {
  fs.mkdirSync(root, { recursive: true });
  const browser = await chromium.launch();
  const rows = [];
  try {
    for (const width of [1440, 390]) for (const lang of ['bn', 'en']) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await context.addInitScript(language => {
        localStorage.setItem('alusathi-lang', language);
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      }, lang);
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort('blockedbyclient');
        if (url.pathname === '/api/admin') return route.fulfill({ json: { localAccess: false, monitoringAvailable: false, runs: [], events: [] } });
        if (url.pathname.startsWith('/api/auth/')) return route.fulfill({ json: { user: null, access_token: null } });
        if (url.pathname === '/api/public-listings') return route.fulfill({ json: [] });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { detail: 'unavailable' } });
        return route.continue();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-12-09T06:00:00Z'));
      for (const route of routes) {
        const errors = [];
        const onError = error => errors.push(error.message);
        page.on('pageerror', onError);
        await page.goto(base + route, { waitUntil: 'networkidle' });
        await page.locator('main').first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: '* { animation: none !important; transition: none !important; caret-color: transparent !important; }' });
        await page.locator('video').evaluateAll(videos => videos.forEach(video => video.pause()));
        // Measure every visible text/control box, not just screenshot similarity.
        const state = await page.evaluate(() => ({
          text: document.body.innerText,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          boxes: [...document.querySelectorAll('h1,h2,h3,p,a,button,input,label,select,summary')].filter(el => el.getBoundingClientRect().width && el.getBoundingClientRect().height).map(el => {
            const r = el.getBoundingClientRect(), s = getComputedStyle(el);
            return { tag: el.tagName, text: el.textContent, x: r.x, y: r.y, w: r.width, h: r.height, font: s.font, color: s.color };
          }),
        }));
        const id = `${width}-${lang}-${route.replace(/[^a-z0-9]/gi, '_')}`;
        assert.deepEqual(errors, [], id);
        const snapshot = path.join(root, `${phase}-layout-${id}.json`);
        fs.writeFileSync(snapshot, JSON.stringify(state, null, 2));
        const image = path.join(root, `${phase}-layout-${id}.png`);
        await page.screenshot({ path: image });
        let pixelDifference;
        if (phase === 'after') {
          const before = JSON.parse(fs.readFileSync(path.join(root, `before-layout-${id}.json`)));
          assert.deepEqual(state, before, `${id}: copy, geometry, styles and overflow must match baseline`);
          const a = await sharp(path.join(root, `before-layout-${id}.png`)).raw().toBuffer();
          const b = await sharp(image).raw().toBuffer();
          assert.equal(a.length, b.length);
          pixelDifference = 0;
          for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) pixelDifference++;
          // Save differences for inspection; animations/media can vary between captures.
        }
        rows.push({ id, errors, overflow: state.overflow, pixelDifference });
        page.off('pageerror', onError);
      }
      await context.close();
      console.log(`${phase}: ${width}px/${lang}, ${routes.length} routes checked`);
    }
    fs.writeFileSync(path.join(root, `${phase}-font-rendering.json`), JSON.stringify(rows, null, 2));
    console.log(`PASS: ${rows.length} page/layout checks; ${rows.filter(row => row.pixelDifference === 0).length} pixel-identical captures.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
