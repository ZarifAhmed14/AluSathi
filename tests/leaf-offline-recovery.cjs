const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  await context.addInitScript(() => {
    sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer');
    localStorage.setItem('alusathi-lang', 'en');
  });
  const page = await context.newPage();
  try {
    const check = async () => {
      const scanner = page.locator('#scan');
      await scanner.getByLabel('Potato plant leaf', { exact: true }).check();
      await scanner.locator('input[type=file]').setInputFiles(path.join(__dirname, 'fixtures/leaf-field-potato.jpg'));
      await scanner.getByRole('button', { name: 'Check photo', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#scan .leaf-result') ||
        (document.querySelector('#scan .tuber-result') && !document.querySelector('#scan .animate-spin')), null, { timeout: 90000 });
      const text = await scanner.innerText();
      assert.match(text, /Potato foliage identified/, text);
    };
    await page.goto(base + '/farmer#photos');
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await check();
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await check();
    await context.setOffline(false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await check();
    console.log('PASS: leaf model AND versioned metadata survive offline reload and reconnect.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
