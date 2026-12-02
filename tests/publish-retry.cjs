const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => {
      localStorage.setItem('alusathi-lang', 'en');
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
    });
    await context.route('**/src/mobile/runtime.ts', async route => {
      const response = await route.fetch();
      const body = await response.text();
      assert(body.includes('export async function flushDeviceStorage() {'));
      await route.fulfill({ response, body: body.replace('export async function flushDeviceStorage() {', 'export async function flushDeviceStorage() { if (sessionStorage.getItem("fail-publish-flush") && JSON.parse(localStorage.getItem("alusathi-marketplace-pilot-v1") || "{}").listings?.some(l => l.quantityKg === 318)) throw new Error("forced");') });
    });
    const page = await context.newPage();
    await page.goto(base + '/farmer#market'); await page.locator('.fm-form').waitFor();
    await page.locator('[name=quantityKg]').fill('318');
    await page.locator('[name=askingPriceKg]').fill('24');
    await page.getByRole('button', { name: 'Provided photo 1', exact: true }).click();
    await page.evaluate(() => sessionStorage.setItem('fail-publish-flush', 'true'));
    const lots = () => page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-marketplace-pilot-v1')).listings.filter(l => l.quantityKg === 318));
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.getByRole('button', { name: 'List for sale', exact: true }).click();
      await page.getByRole('alert').waitFor();
      assert.equal((await lots()).length, 1);
    }
    const id = (await lots())[0].id;
    await page.reload(); await page.locator('.fm-form').waitFor();
    await page.evaluate(() => sessionStorage.removeItem('fail-publish-flush'));
    await page.getByRole('button', { name: 'List for sale', exact: true }).click();
    await page.locator('.fm-success').waitFor();
    assert.equal((await lots()).length, 1);
    assert.equal((await lots())[0].id, id);
    await page.getByRole('button', { name: 'Add another lot', exact: true }).click();
    await page.locator('[name=quantityKg]').fill('318');
    await page.locator('[name=askingPriceKg]').fill('25');
    await page.getByRole('button', { name: 'Provided photo 1', exact: true }).click();
    await page.getByRole('button', { name: 'List for sale', exact: true }).click();
    await page.locator('.fm-success').waitFor();
    assert.equal((await lots()).length, 2);
    assert.notEqual((await lots())[0].id, id);
    console.log('PASS: failed flush, repeated retry and page reload keep one listing; a new lot gets a new ID.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
