const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    fs.mkdirSync('test-results/farmer-preview', { recursive: true });
    for (const width of [1440, 390]) {
      for (const language of ['bn', 'en']) {
        const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: 'block' });
        await context.addInitScript(lang => localStorage.setItem('alusathi-lang', lang), language);
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(process.env.BASE_URL || 'http://127.0.0.1:4176/');
        const initialUrl = page.url();
        const panel = page.locator('#how-it-works');
        const cards = page.locator('.home-audience-farmer .farmer-tools button');
        assert.equal(await cards.count(), 2);
        const defaultHeading = await panel.locator('h3').innerText();
        for (const [index, route, title, image] of [
          [0, 'today', language === 'bn' ? 'আজকের কাজ' : "Today's tasks", 'alusathi-home-today-work-v3.webp'],
          [1, 'diary', language === 'bn' ? 'জমির খাতা' : 'Field Khata', 'alusathi-home-field-record-v2.webp'],
        ]) {
          await cards.nth(index).focus();
          await page.keyboard.press('Enter');
          await page.waitForFunction(expected => document.querySelector('#workflow-title').textContent === expected, title);
          assert.equal(page.url(), initialUrl);
          const images = await page.locator('.home-audience-farmer img').evaluateAll(imgs => imgs.map(img => img.getAttribute('src')));
          for (const imageName of ['photo-guide', 'today-work-v3', 'field-record-v2']) {
            assert.equal(images.filter(src => src === `/alusathi-home-${imageName}.webp`).length, 1);
          }
          assert.equal(await cards.nth(index).locator('img').getAttribute('src'), index === 0 ? '/alusathi-home-photo-guide.webp' : '/alusathi-home-today-work-v3.webp');
          assert.equal(await panel.locator('.button-primary').getAttribute('href'), `/farmer#${route}`);
          assert.equal(await panel.locator('li').count(), 3);
          assert.equal(await panel.locator('img').getAttribute('src'), `/${image}`);
          await panel.locator('img').evaluate(img => img.decode());
          await panel.screenshot({ path: `test-results/farmer-preview/${language}-${width}-${route}.png` });
        }
        await cards.nth(0).click();
        assert.equal(await panel.locator('h3').innerText(), defaultHeading);
        assert.equal(await panel.locator('.button-primary').getAttribute('href'), '/farmer#photos');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
    console.log('Farmer homepage previews passed: both cards, reciprocal swaps, all three pictures retained, keyboard, bn/en, desktop/mobile.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
