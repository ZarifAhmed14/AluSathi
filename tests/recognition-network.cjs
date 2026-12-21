const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'https://alusathi-fieldwatch.vercel.app';
const photo = path.join(__dirname, 'fixtures/potato-diamant.jpg');
(async () => {
  const browser = await chromium.launch();
  try {
    async function device(serviceWorkers) {
      const context = await browser.newContext({ serviceWorkers, viewport: { width: 390, height: 844 } });
      await context.addInitScript(() => {
        localStorage.setItem('alusathi-lang', 'en');
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      });
      const page = await context.newPage(); page.setDefaultTimeout(30000);
      await page.route('**/api/today-ai**', r => r.fulfill({json:{photoAvailable:false,mode:'offline'}}));
      await page.goto(base + '/farmer#photos');
      const scanner = page.locator('.potato-scan'); await scanner.waitFor();
      return { context, page, scanner };
    }
    async function check(device) {
      await device.scanner.locator('input[type=file]:not([capture])').setInputFiles(photo);
      await device.scanner.getByRole('button', { name: 'Check photo', exact: true }).click();
    }
    const broken = await device('block'); let interrupted = false;
    await broken.context.route(/\/models\/potato_object_clip\.onnx(?:\.packed)?(?:\?|$)/, route => {
      if (!interrupted) { interrupted = true; return route.abort('connectionreset'); }
      return route.continue();
    });
    await check(broken);
    await broken.scanner.getByText('The potato-recognition model could not run. Check your connection and retry.', { exact: true }).waitFor();
    assert(interrupted);
    assert(await broken.scanner.getByRole('button', { name: 'Check photo', exact: true }).isEnabled());
    assert.equal(await broken.page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').length), 0);
    await broken.scanner.getByRole('button', { name: 'Check photo', exact: true }).click();
    await broken.scanner.getByText(/Potato detected/).waitFor({ timeout: 90000 });
    await broken.context.close();
    console.log('PASS: interrupted model download creates no result; the same selected photo succeeds on retry.');

    const offline = await device('allow');
    await offline.page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await check(offline);
    await offline.scanner.getByText(/Potato detected/).waitFor({ timeout: 90000 });
    await offline.context.setOffline(true);
    await offline.page.reload({ waitUntil: 'domcontentloaded' });
    await offline.scanner.waitFor();
    await check(offline);
    await offline.scanner.getByText(/Potato detected/).waitFor({ timeout: 90000 });
    await offline.context.setOffline(false);
    await offline.page.reload(); await offline.scanner.waitFor();
    assert(await offline.page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').length > 0));
    await offline.context.close();
    console.log('PASS: downloaded recognition models work after offline reload; saved result survives reconnect. First-ever model downloads still require internet.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
