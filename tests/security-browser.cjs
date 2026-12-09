const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
(async () => {
  const { initialData } = await import('../public/marketplace/market.mjs');
  const data = initialData();
  const payload = '\"><img src=x onerror="window.__securityInjected=1">';
  const lot = { ...data.listings[0], id: 'security-untrusted-lot', sample: false, variety: payload, varietyBn: payload,
    farmerName: payload, farmerNameBn: payload, notes: payload, notesBn: payload, upazila: payload,
    photo: 'javascript:alert(1)', photos: [{ src: 'javascript:alert(1)' }], createdAt: new Date().toISOString() };
  data.listings = [lot];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
    await page.addInitScript(data => {
      localStorage.setItem('alusathi-marketplace-pilot-v1', JSON.stringify(data));
      localStorage.setItem('alusathi-lang', 'en');
    }, data);
    await page.goto(base + '/marketplace/buyer.html');
    const content = page.locator('.buyer-discovery');
    await content.waitFor();
    assert((await content.innerText()).includes(payload), 'Untrusted listing text must render as text');
    assert.equal(await page.locator('img[onerror], img[src^="javascript:"]').count(), 0);
    assert.equal(await page.evaluate(() => window.__securityInjected), undefined);
    const details = page.locator('[data-action="view-lot"][data-id="security-untrusted-lot"]').first();
    await details.click();
    await page.locator('.catalogue-detail-dialog').waitFor();
    assert.equal(await page.locator('img[onerror], img[src^="javascript:"]').count(), 0);
    assert.equal(await page.evaluate(() => window.__securityInjected), undefined);
    console.log('PASS: untrusted saved listing text remains text, executable photo URLs rejected, no injected image handlers. Isolated browser records only.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
