const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  try {
    fs.mkdirSync('test-results/buyer-preview', { recursive: true });
    for (const width of [1440, 390]) for (const language of ['bn', 'en']) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: 'block' });
      await context.addInitScript(lang => localStorage.setItem('alusathi-lang', lang), language);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(process.env.BASE_URL || 'http://127.0.0.1:4176/');
      const url = page.url();
      const panel = page.locator('#business');
      const original = await panel.locator('h3').innerText();
      const cards = page.locator('.buyer-tools button');
      assert.equal(await cards.count(), 2);
      for (const [index, kind, title, href] of [
        [0, 'news', language === 'bn' ? 'বাজারের খবর' : 'Market Insights', '/marketplace/buyer.html#buyer-plan'],
        [1, 'find', language === 'bn' ? 'আলু খুঁজুন' : 'Find potatoes', '/marketplace/buyer.html'],
      ]) {
        await cards.nth(index).focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(title => document.querySelector('#business-title').textContent === title, title);
        assert.equal(page.url(), url);
        assert.equal(await panel.locator('.business-cta').getAttribute('href'), href);
        const images = await page.locator('.home-audience-buyer img').evaluateAll(imgs => imgs.map(i => i.getAttribute('src')));
        assert.equal(new Set(images).size, 3);
        await panel.locator('img').evaluate(i => i.decode());
        await panel.screenshot({ path: `test-results/buyer-preview/${language}-${width}-${kind}.png` });
      }
      await cards.nth(0).click();
      assert.equal(await panel.locator('h3').innerText(), original);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Buyer previews passed: bn/en, desktop/mobile, reciprocal swaps, keyboard and destination links.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
