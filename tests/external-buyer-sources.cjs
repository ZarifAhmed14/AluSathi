const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
const disabled = process.env.EXPECT_DISABLED === '1';
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => {
      if (!localStorage.getItem('alusathi-lang')) localStorage.setItem('alusathi-lang', 'en');
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
    });
    // Verify opening the external destination without requesting Facebook itself.
    await context.route('https://www.facebook.com/**', route => route.fulfill({ contentType: 'text/html', body: '<title>External destination check</title>' }));
    const page = await context.newPage();
    await page.goto(base + '/farmer#market', { waitUntil: 'domcontentloaded' });
    await page.locator('.fm-form').waitFor();
    if (disabled) {
      assert.equal(await page.locator('.external-buyers').count(), 0);
      console.log('PASS: feature switch removes the experiment; existing listing form remains.');
      return;
    }
    await page.locator('[name=quantityKg]').fill('275');
    const section = page.locator('.external-buyers');
    const summary = section.locator('summary');
    await summary.press('Enter');
    assert(await section.evaluate(element => element.open), 'Keyboard must expand section');
    assert.equal(await section.locator('.external-buyers-groups li').count(), 3);
    const urls = await section.locator('a').evaluateAll(links => links.map(link => ({ href: link.href, rel: link.rel, target: link.target })));
    for (const link of urls) {
      assert.equal(new URL(link.href).origin, 'https://www.facebook.com');
      assert.equal(link.target, '_blank');
      assert(link.rel.includes('noopener') && link.rel.includes('noreferrer'));
    }
    const popupEvent = page.waitForEvent('popup');
    await section.getByRole('link', { name: /Open group/ }).first().click();
    const popup = await popupEvent;
    await popup.waitForLoadState();
    assert.equal(new URL(popup.url()).pathname, '/groups/120064833508166/');
    await popup.close();
    await section.getByRole('button', { name: 'Buying requests', exact: true }).click();
    await section.getByRole('heading', { name: 'No buying requests have been added yet', exact: true }).waitFor();
    await section.getByRole('button', { name: 'View market groups', exact: true }).click();
    assert.equal(await page.locator('[name=quantityKg]').inputValue(), '275', 'Exploring groups must retain listing draft');
    fs.mkdirSync('test-results/external-buyers', { recursive: true });
    for (const language of ['en', 'bn']) {
      await page.evaluate(language => localStorage.setItem('alusathi-lang', language), language);
      await page.reload(); await page.locator('.fm-form').waitFor();
      assert((await section.locator('summary').innerText()).includes(language === 'bn' ? 'আরও ক্রেতা খুঁজুন' : 'Find more buyers'));
      await section.locator('summary').click();
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.evaluate(() => document.fonts.ready);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Overflow: ${language}/${width}`);
        assert.equal(await section.getByRole('link').count(), 6);
        if (width !== 320) await section.screenshot({ path: `test-results/external-buyers/${language}-${width}.png` });
      }
    }
    console.log('PASS: keyboard expansion, real group destinations, safe external links, honest empty state, draft retention and Bangla/English 320/390/1440px layouts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
