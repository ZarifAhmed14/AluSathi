const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';

function contrast(a, b) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(n => {
    const c = n / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  }).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [360, 390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
      await context.addInitScript(() => {
        localStorage.setItem('alusathi-lang', 'bn');
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      });
      await context.route('**/api/auth/**', async route => {
        await new Promise(resolve => setTimeout(resolve, 1200));
        await route.fulfill({ json: { user: null, access_token: null } });
      });
      const page = await context.newPage();
      await page.goto(base + '/farmer#photos', { waitUntil: 'domcontentloaded' });
      if (width !== 1440) {
        const loading = page.getByRole('status').filter({ hasText: 'আপনার খাতা খুলছে' });
        await loading.waitFor();
        assert((await loading.boundingBox()).height >= 844, 'Notebook loading must reserve the phone viewport');
        assert((await page.locator('.project-footer').boundingBox()).y >= 844, 'Loading must not pull footer into view');
      }
      await page.locator('#scan .camera-stage').waitFor();
      await page.goto(base);
      for (const theme of ['river', 'monsoon', 'sky', 'paddy']) {
        await page.locator('.public-landing').evaluate((el, value) => el.dataset.homeTheme = value, theme);
        const colors = await page.locator('.home-eyebrow').evaluate(el => ({ foreground: getComputedStyle(el).color, background: getComputedStyle(el.closest('.public-landing')).backgroundColor }));
        assert(contrast(colors.foreground, colors.background) >= 4.5, `${theme}: eyebrow contrast is too low`);
      }
      for (const audience of ['farmer', 'buyer']) {
        const section = page.locator(`.home-audience-${audience}`);
        await section.scrollIntoViewIfNeeded();
        for (let i = 0; i < 3; i++) {
          for (const image of await section.locator('img').all()) {
            await image.scrollIntoViewIfNeeded();
            await image.evaluate(el => el.decode());
            const source = await image.evaluate(el => ({ src: el.src, current: el.currentSrc }));
            assert(width === 1440 ? source.current === source.src : /-(240|640|960)\.webp$/.test(source.current), JSON.stringify(source));
          }
          if (i < 2) await section.locator('.tool-card').nth(i).click();
        }
      }
      await context.route('**/api/public-listings?*', route => route.fulfill({ json: [] }));
      await page.goto(base + '/marketplace/buyer.html');
      const card = page.locator('.lot-card').filter({ has: page.locator('img[src*="/demo-lots/potato-04-v2.webp"]') }).first();
      await card.waitFor();
      const image = card.locator('img[src*="/demo-lots/potato-04-v2.webp"]').first();
      const slide = await image.evaluate(el => [...el.closest('.catalogue-row-gallery-track').children].indexOf(el.closest('.catalogue-row-gallery-slide')));
      await card.locator(`[data-slide="${slide}"]`).click();
      await image.scrollIntoViewIfNeeded(); await image.evaluate(el => el.decode());
      const source = await image.evaluate(el => ({ src: el.src, current: el.currentSrc }));
      assert(width === 1440 ? source.current === source.src : /-(320|640|960)\.webp$/.test(source.current), JSON.stringify(source));
      await card.locator('[data-action="view-lot"]').click();
      const detail = page.locator('.catalogue-detail-dialog .lot-photo');
      await detail.evaluate(el => el.decode());
      for (let i = 0; i < 3 && await detail.evaluate(el => el.src) !== source.src; i++) {
        await page.locator('.catalogue-detail-dialog [data-action="lot-photo"][data-step="1"]').click();
        await detail.evaluate(el => el.decode());
      }
      assert.equal(await detail.evaluate(el => el.currentSrc), source.src, 'Detail view must keep the full original');
      console.log(`PASS ${width}: loading space, contrast, responsive artwork and original detail photo`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
