const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';

(async () => {
  const source = fs.readFileSync('src/lib/whatsapp-groups.ts', 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  const { whatsappInvite } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
  const invite = 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv';
  assert.equal(whatsappInvite(invite + '?mode=gi_t'), invite);
  for (const url of ['javascript:alert(1)', 'http://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv', 'https://chat.whatsapp.com.evil.test/AbCdEfGhIjKlMnOpQrStUv', 'https://evil.test@chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv', 'https://chat.whatsapp.com/', 'https://chat.whatsapp.com:444/AbCdEfGhIjKlMnOpQrStUv']) assert.equal(whatsappInvite(url), '', url);
  const browser = await chromium.launch();
  try {
    for (const configured of [false, true]) {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      await context.addInitScript(() => {
        if (!localStorage.getItem('alusathi-lang')) localStorage.setItem('alusathi-lang', 'en');
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      });
      if (configured) await context.route('**/src/lib/whatsapp-groups.ts', async route => {
        const response = await route.fetch();
        const body = await response.text();
        assert(body.includes('export const whatsappGroups = [];'));
        // Fixture stays inside this isolated browser; no real invitation is published.
        await route.fulfill({ response, body: body.replace('export const whatsappGroups = [];', `export const whatsappGroups = ${JSON.stringify([
          { name: 'Bogura potato buyers', nameBn: 'বগুড়ার আলুর ক্রেতা', url: invite },
          { name: 'Unsafe link', nameBn: 'Unsafe link', url: 'javascript:alert(1)' }
        ])};`) });
      });
      await context.route('https://chat.whatsapp.com/**', route => route.fulfill({ contentType: 'text/html', body: '<title>Invitation destination check</title>' }));
      const page = await context.newPage();
      await page.goto(base + '/farmer#market');
      await page.locator('.fm-form').waitFor();
      assert.equal(await page.locator('.whatsapp-buyer-groups').count(), 0);
      await page.getByRole('button', { name: 'List for sale', exact: true }).click();
      assert.equal(await page.locator('.whatsapp-buyer-groups').count(), 0, 'Invalid form must not show post-publish groups');
      await page.locator('[name=quantityKg]').fill('275');
      await page.locator('[name=askingPriceKg]').fill('22');
      await page.getByRole('button', { name: 'Provided photo 1', exact: true }).click();
      await page.getByRole('button', { name: 'List for sale', exact: true }).click();
      await page.locator('.fm-success').waitFor();
      const section = page.locator('.whatsapp-buyer-groups');
      await section.waitFor();
      if (configured) {
        assert.equal(await section.getByRole('link').count(), 1);
        const link = section.getByRole('link');
        assert.equal(await link.getAttribute('href'), invite);
        assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
        const popupEvent = page.waitForEvent('popup');
        await link.click();
        const popup = await popupEvent; await popup.waitForLoadState();
        assert.equal(popup.url(), invite); await popup.close();
      } else {
        assert((await section.innerText()).includes('No WhatsApp groups have been added yet'));
        assert.equal(await section.getByRole('link').count(), 0);
      }
      await page.goto(base + '/farmer#my-listings');
      await section.waitFor();
      await page.reload(); await section.waitFor();
      assert((await page.locator('.fm-form').first().innerText()).includes('275'));
      fs.mkdirSync('test-results/whatsapp-groups', { recursive: true });
      for (const language of ['en', 'bn']) {
        await page.evaluate(language => localStorage.setItem('alusathi-lang', language), language);
        await page.reload(); await section.waitFor();
        assert((await section.innerText()).includes(language === 'bn' ? 'WhatsApp-এ ক্রেতাদের সঙ্গে যুক্ত হন' : 'Connect with buyers on WhatsApp'));
        for (const width of [320, 390, 1440]) {
          await page.setViewportSize({ width, height: 1000 });
          await page.evaluate(() => document.fonts.ready);
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${configured}/${language}/${width} overflow`);
          if (width === 390) await section.screenshot({ path: `test-results/whatsapp-groups/${configured ? 'configured' : 'empty'}-${language}.png` });
        }
      }
      await context.close();
    }
    console.log('PASS: invite allowlist, publish gating, empty/configured groups, safe external navigation, reload persistence and bilingual phone/desktop layouts. No WhatsApp requests sent.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
