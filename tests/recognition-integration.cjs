const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const requests = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => console.error('Browser error:', error.message));
  page.on('request', r => { if (r.url().includes('/models/')) requests.push(r.url()); });
  try {
    await page.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer');
      localStorage.setItem('alusathi-lang', 'en');
    });
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:4176') + '/farmer#photos', { waitUntil: 'domcontentloaded' });
    const scan = page.locator('#scan');
    await scan.getByLabel('Potato plant leaf', { exact: true }).check();
    await scan.locator('input[type=file]').setInputFiles(path.join(__dirname, 'fixtures/leaf-field-potato.jpg'));
    await scan.getByRole('button', { name: 'Check photo', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#scan .leaf-result') ||
      (document.querySelector('#scan .tuber-result') && !document.querySelector('#scan .animate-spin')), null, { timeout: 60000 });
    console.log('Leaf scanner:', await scan.locator('.leaf-result,.tuber-result').innerText());
    await page.screenshot({ path: 'test-results/leaf-integration-check.png' });
    assert.match(await scan.locator('.leaf-result').innerText(), /Potato foliage identified/);
    assert(!requests.some(url => /potato_variety|tuber_binary/.test(url)), 'Leaf classification must not run tuber models');
    assert.equal(await scan.getByText('How long since harvest?', { exact: true }).count(), 0);
    await scan.getByRole('button', { name: 'Record leaf symptoms', exact: true }).click();
    assert(await page.locator('#leaf-scan').isVisible(), 'Leaf follow-up must exist on farmer page');
    await scan.locator('input[type=file]').setInputFiles(path.join(__dirname, 'fixtures/leaf-other-plant.jpg'));
    await scan.getByRole('button', { name: 'Check photo', exact: true }).click();
    await scan.locator('.leaf-result').waitFor();
    assert.doesNotMatch(await scan.locator('.leaf-result').innerText(), /Potato foliage identified/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: 'test-results/leaf-integrated-mobile.png', fullPage: true });
    await scan.getByLabel('Potato', { exact: true }).check();
    await scan.locator('input[type=file]').setInputFiles(path.join(__dirname, 'fixtures/potato-diamant.jpg'));
    await scan.getByRole('button', { name: 'Check photo', exact: true }).click();
    await scan.getByText(/The photo was checked on this device/).waitFor({ timeout: 90000 });
    assert(requests.some(url => /potato_variety\.onnx/.test(url)), 'Tuber flow loads the three-class rejection model');
    assert.doesNotMatch(await scan.innerText(), /Hagrai/);
    console.log('PASS: real ONNX leaf inference in farmer UI, other plant handling, no tuber/age inference on leaves, visible follow-up, mobile width, 3-class rejection output and no Hagrai fallback.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
