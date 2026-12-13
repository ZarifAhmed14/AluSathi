const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL || 'http://127.0.0.1:4175';

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 768, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      await context.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base);
      await page.locator('.hero-role-card[href="/marketplace/buyer.html"]').click();
      await page.waitForURL(url => url.pathname === '/marketplace/buyer.html');
      await page.locator('.buyer-portal').waitFor();
      await page.locator('.lot-card [data-action=view-lot]').first().click();
      await page.locator('.catalogue-detail-dialog .lot-photo').waitFor();
      assert.equal(await page.evaluate(() => sessionStorage.getItem('alusathi-role')), 'buyer');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Marketplace routing and mobile/tablet/desktop layouts passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
