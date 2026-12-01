const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await page.addInitScript(() => {
      localStorage.setItem('alusathi-lang', 'en');
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
    });
    for (const [route, selector] of [
      ['/farmer#season', '.farmer-season-banner img'],
      ['/farmer#market', '.farmer-market-banner'],
      ['/selling-preparation', '.farmer-selling-banner'],
      ['/marketplace/buyer.html#transport', '.buyer-transport-banner img'],
      ['/marketplace/buyer.html#saved', '.buyer-purchases-banner img'],
    ]) {
      await page.goto(base + route, { waitUntil: 'domcontentloaded' });
      const image = page.locator(selector);
      await image.waitFor();
      await image.evaluate(img => img.decode());
      const source = await image.evaluate(img => img.currentSrc);
      const response = await page.request.get(source);
      const bytes = (await response.body()).length;
      assert.equal(response.status(), 200);
      assert(bytes <= 350000, `${route}: mobile banner is ${bytes} bytes; budget is 350000`);
      await image.evaluate(img => img.decode());
      console.log(`${route}: ${bytes} bytes`);
    }
    for (const [route, selector] of [['', '.buyer-market-banner'], ['#buyer-plan', '.buyer-offers-banner']]) {
      await page.goto(base + '/marketplace/buyer.html' + route);
      const frame = page.frameLocator(selector), image = frame.locator('.banner > img');
      await image.waitFor();
      await image.evaluate(img => img.decode());
      const source = await image.evaluate(img => img.currentSrc);
      const bytes = (await (await page.request.get(source)).body()).length;
      assert(bytes <= 350000, `Buyer ${route}: banner is ${bytes} bytes`);
      console.log(`Buyer ${route || 'home'}: ${bytes} bytes`);
    }
    console.log('PASS: phone banner download budgets across farmer and buyer pages.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
