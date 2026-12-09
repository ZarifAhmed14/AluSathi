const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
const phase = process.env.PHASE || 'current';
const folder = path.resolve('test-results/mobile-competition', phase);
const results = [];
fs.mkdirSync(folder, { recursive: true });

async function noOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth }));
  assert(dimensions.content <= page.viewportSize().width + 1, `${label}: horizontal overflow ${JSON.stringify(dimensions)}`);
}
async function inViewport(locator, label) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const viewport = locator.page().viewportSize();
  assert(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1,
    `${label}: clipped control ${JSON.stringify({ box, viewport })}`);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    for (const width of (process.env.WIDTHS || '360,390').split(',').map(Number)) for (const language of (process.env.LANGUAGES || 'bn,en').split(',')) {
      const bn = language === 'bn', t = (a, b) => bn ? a : b;
      const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', permissions: ['camera'] });
      await context.addInitScript(lang => {
        localStorage.setItem('alusathi-lang', lang);
        localStorage.setItem('alusathi-marketplace-language', lang);
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      }, language);
      // External weather/listing availability must not decide local notebook/inference checks.
      await context.route('https://api.open-meteo.com/**', route => route.abort());
      await context.route('https://geocoding-api.open-meteo.com/**', route => route.abort());
      await context.route('**/api/public-listings?*', route => route.fulfill({ json: [] }));
      await context.route('**/api/retail-potato-prices', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const flows = {
        async photo() {
          await page.goto(base + '/farmer#photos', { waitUntil: 'domcontentloaded' });
          const scan = page.locator('#scan');
          const camera = scan.getByRole('button', { name: t('ছবি তুলুন', 'Take photo'), exact: true });
          await camera.click();
          const dialog = page.getByRole('dialog', { name: t('ক্যামেরায় ছবি তুলুন', 'Take a photo') });
          await dialog.waitFor();
          await page.waitForFunction(() => document.querySelector('[role=dialog] video')?.videoWidth > 0);
          await inViewport(dialog.getByRole('button', { name: t('ছবি তুলুন', 'Capture photo'), exact: true }), 'Camera capture');
          await dialog.getByRole('button', { name: t('ছবি তুলুন', 'Capture photo'), exact: true }).click();
          await dialog.waitFor({ state: 'hidden' });
          await scan.locator('.camera-stage img').waitFor();
          await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); }; });
          await camera.click(); await dialog.getByRole('alert').waitFor();
          assert.match(await dialog.getByRole('alert').innerText(), bn ? /অনুমতি/ : /site settings/);
          await inViewport(dialog.getByRole('button', { name: t('বন্ধ করুন', 'Close'), exact: true }), 'Permission recovery close');
          await dialog.getByRole('button', { name: t('বন্ধ করুন', 'Close'), exact: true }).click();
          const requestedModels = [];
          page.on('request', r => { if (r.url().includes('/models/')) requestedModels.push(r.url()); });
          for (const name of ['potato-diamant.jpg', 'potato-diamant-side.jpg']) {
            const chooser = page.waitForEvent('filechooser');
            await scan.locator('.camera-stage').click();
            await (await chooser).setFiles(path.join(__dirname, 'fixtures', name));
            await scan.getByRole('button', { name: t('ছবি পরীক্ষা করুন', 'Check photo'), exact: true }).click();
            await page.waitForFunction(() => !document.querySelector('#scan .animate-spin'), null, { timeout: 120000 });
            if (await scan.getByText(t('ছবিটি এই ডিভাইসেই পরীক্ষা করা হয়েছে।', 'The photo was checked on this device'), { exact: false }).count()) break;
          }
          await scan.getByText(t('ছবিটি এই ডিভাইসেই পরীক্ষা করা হয়েছে।', 'The photo was checked on this device'), { exact: false }).waitFor();
          assert(requestedModels.some(url => new URL(url).pathname === '/models/potato_presence.onnx'), 'Actual ONNX presence model must run');
          const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').filter(x => x.category === 'photo'));
          assert(saved.length > 0, 'Screening result must save a photo observation');
          await noOverflow(page, 'Photo result');
          await page.screenshot({ path: path.join(folder, `${width}-${language}-photo.png`), fullPage: true });
          await page.locator('a[href="/farmer#diary"]').filter({ visible: true }).first().click();
          await page.waitForURL('**/farmer#diary');
          const notebook = page.locator('.farm-notebook');
          await notebook.getByRole('combobox', { name: t('কাজের ধরন', 'Work type') }).selectOption('photo');
          await notebook.locator('.notebook-row-toggle').first().click();
          await notebook.getByRole('rowheader').getByText(saved[0].title, { exact: true }).waitFor();
          await page.reload({ waitUntil: 'domcontentloaded' });
          await notebook.getByRole('combobox', { name: t('কাজের ধরন', 'Work type') }).selectOption('photo');
          await notebook.getByRole('rowheader').getByText(saved[0].title, { exact: true }).waitFor();
          await noOverflow(page, 'Saved photo notebook');
        },
        async notebook() {
          await page.goto(base + '/farmer#diary');
          const notebook = page.locator('.farm-notebook');
          await notebook.getByRole('button', { name: t('খরচ লিখুন', 'Add expense'), exact: true }).click();
          const form = notebook.locator('.notebook-entry-form');
          await form.getByLabel(t('টাকা', 'Amount'), { exact: true }).fill('125');
          const note = `mobile-${width}-${language}`;
          await form.getByLabel(t('নোট', 'Note'), { exact: true }).fill(note);
          // Short-viewport stress approximates keyboard space; it is not an Android OS keyboard.
          await page.setViewportSize({ width, height: 420 });
          await form.getByLabel(t('নোট', 'Note'), { exact: true }).focus();
          await inViewport(form.getByRole('button', { name: t('খরচ রাখুন', 'Save expense'), exact: true }), 'Notebook save with short viewport');
          await form.getByRole('button', { name: t('খরচ রাখুন', 'Save expense'), exact: true }).click();
          await form.waitFor({ state: 'hidden' });
          await page.setViewportSize({ width, height: 844 });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await notebook.getByRole('button', { name: t('খরচ', 'Expenses'), exact: true }).click();
          await notebook.getByRole('rowheader').getByText(note, { exact: true }).waitFor();
          await noOverflow(page, 'Notebook reload');
          await page.screenshot({ path: path.join(folder, `${width}-${language}-notebook.png`), fullPage: true });
        },
        async buyer() {
          await page.locator('.farmer-header .home-return-link').click();
          await page.locator('.public-landing').waitFor();
          await page.locator('a[href="/marketplace/buyer.html"]').filter({ visible: true }).first().click();
          await page.waitForURL('**/marketplace/buyer.html');
          await page.locator('.lot-card').first().waitFor();
          const selects = await page.locator('select').evaluateAll(nodes => nodes.map(el => ({ name: el.name, options: [...el.options].map(o => o.value) })));
          const district = page.locator('select[name=district]').first();
          await district.selectOption('Rangpur');
          await page.locator('#buyer-catalogue-filters button[type=submit]').click();
          assert((await page.locator('.lot-card').count()) > 0, JSON.stringify(selects));
          const toggles = page.locator('.buyer-card-actions [data-action="catalogue-compare-toggle"]');
          await toggles.nth(0).click(); await toggles.nth(1).click();
          await page.locator('[data-action="catalogue-compare-open"]').click();
          const dialog = page.locator('.catalogue-comparison');
          const budget = dialog.locator('.comparison-budget');
          await budget.locator('[data-comparison-mode=manual]').click();
          await budget.locator('[name=budget]').fill('10000');
          await budget.locator('[name=quantity]').fill('100');
          await budget.locator('[name=resale]').fill('35');
          await budget.locator('[name=other]').fill('500');
          await page.setViewportSize({ width, height: 420 });
          await budget.locator('[name=resale]').focus();
          await inViewport(budget.locator('button[type=submit]'), 'Comparison calculate with short viewport');
          await budget.locator('button[type=submit]').click();
          await budget.locator('.comparison-budget-results tbody tr').first().waitFor();
          await inViewport(dialog.locator('.comparison-close button'), 'Comparison close');
          await dialog.locator('.comparison-close button').click();
          await page.setViewportSize({ width, height: 844 });
          await page.locator('[data-action=lot-costs]').first().click();
          const calculator = page.locator('.buyer-budget-modal');
          const form = calculator.locator('form');
          const price = Number(await form.locator('[name=price]').inputValue());
          await form.locator('[name=budget]').fill('10000');
          await form.locator('[name=quantity]').fill('100');
          await form.locator('[data-expense-mode=manual]').click();
          for (const expense of await form.locator('.budget-expenses input').all()) await expense.fill('0');
          await form.locator('[name=resale]').fill('40');
          await page.setViewportSize({ width, height: 420 });
          await form.locator('[name=resale]').focus();
          await inViewport(form.locator('button[type=submit]'), 'Cost calculator with short viewport');
          await form.locator('button[type=submit]').click();
          await calculator.locator('.budget-total').waitFor();
          const profit = (await calculator.locator('.budget-total > strong').innerText())
            .replace(/[০-৯]/g, digit => '০১২৩৪৫৬৭৮৯'.indexOf(digit)).replace(/[^\d.-]/g, '');
          assert.equal(Number(profit), (40 - price) * 100, 'Manual zero-cost resale profit must match purchase price');
          await inViewport(calculator.locator('.budget-close'), 'Cost calculator close');
          await calculator.locator('.budget-close').click();
          await page.setViewportSize({ width, height: 844 });
          await noOverflow(page, 'Buyer marketplace');
          await page.screenshot({ path: path.join(folder, `${width}-${language}-buyer.png`), fullPage: true });
        },
      };
      for (const [name, test] of Object.entries(flows)) {
        if (process.env.FLOWS && !process.env.FLOWS.split(',').includes(name)) continue;
        try { await test(); assert.deepEqual(errors, []); results.push({ width, language, flow: name, passed: true }); }
        catch (error) { results.push({ width, language, flow: name, passed: false, error: error.message, screenText: name === 'photo' ? await page.locator('#scan').innerText().catch(() => '') : undefined }); await page.screenshot({ path: path.join(folder, `${width}-${language}-${name}-failure.png`), fullPage: true }).catch(() => {}); await page.setViewportSize({ width, height: 844 }); }
        fs.writeFileSync(path.join(folder, 'results.json'), JSON.stringify(results, null, 2));
        console.log(results.at(-1));
      }
      await context.close();
    }
  } finally { await browser.close(); }
  assert(results.every(row => row.passed), 'Mobile journeys failed; see results.json');
})().catch(error => { console.error(error); process.exitCode = 1; });
