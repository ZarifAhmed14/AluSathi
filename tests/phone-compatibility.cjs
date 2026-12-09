const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, webkit, firefox } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4186';
const routes = ['/', '/signup', '/account', '/farmer#photos', '/farmer#today', '/farmer#season', '/farmer#diary', '/farmer#market', '/selling-preparation', '/selling-preparation/details', '/cold-storage', '/marketplace/buyer.html', '/marketplace/buyer.html#buyer-plan', '/marketplace/buyer.html#notebook', '/marketplace/buyer.html#transport'];
(async () => {
  fs.mkdirSync('test-results/reliability', { recursive: true });
  const results = [];
  for (const [name, engine] of Object.entries({ chromium, webkit, firefox })) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({ serviceWorkers: 'block', hasTouch: true });
      await context.addInitScript(() => {
        localStorage.setItem('alusathi-lang', 'bn');
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      let documentStatus = 0;
      for (const width of [320, 390, 430, 768]) {
        await page.setViewportSize({ width, height: 844 });
        for (const route of routes) {
          errors.length = 0;
          const response = await page.goto(base + route, { waitUntil: 'domcontentloaded' });
          if (response) documentStatus = response.status();
          await page.locator(route.startsWith('/marketplace') ? '.topbar' : route.startsWith('/farmer') || route.startsWith('/selling') ? '.farmer-header' : 'main').first().waitFor();
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(150);
          const geometry = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, body: document.body.innerText.length }));
          const row = { engine: name, width, route, status: documentStatus, ...geometry, errors: [...errors] };
          results.push(row);
          if (row.scroll > width + 1 || errors.length) await page.screenshot({ path: `test-results/reliability/${name}-${width}-${route.replace(/[^a-z0-9]/gi, '_')}.png` });
        }
        console.log(`${name}: ${width}px, ${routes.length} routes checked`);
      }
      // Exercise the actual date/amount form and backup dialog in each browser engine.
      await page.goto(base + '/marketplace/buyer.html#notebook');
      await page.locator('[name=amount]').fill('75');
      await page.locator('[name=note]').fill('phone-engine-save');
      await page.locator('[data-notebook-form] button[type=submit]').click();
      await page.getByText('phone-engine-save', { exact: true }).waitFor();
      await page.locator('[data-device-store]').first().evaluate(button => button.click());
      await page.locator('#device-records').waitFor();
      assert(await page.locator('#device-records').evaluate(dialog => dialog.open), name + ': native dialog must open');
      await page.locator('#device-records .device-close').click();
      await page.reload();
      await page.getByText('phone-engine-save', { exact: true }).waitFor();
    } finally { await browser.close(); }
  }
  fs.writeFileSync('test-results/reliability/phone-compatibility.json', JSON.stringify(results, null, 2));
  const failures = results.filter(row => ![200, 304].includes(row.status) || row.scroll > row.width + 1 || row.errors.length);
  console.log(JSON.stringify(failures, null, 2));
  assert.equal(failures.length, 0, 'Phone route failures: see reliability artifacts');
  console.log(`PASS: ${results.length} route/width checks across Chromium, WebKit and Firefox, plus notebook save/reload and backup dialog.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
