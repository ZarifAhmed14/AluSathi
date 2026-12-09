const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const lotId = 'a14215cb-0c34-4dc8-ac82-180efaa7b739';
const user = { id: 'f6a59abc-5555-4b2e-9f18-065bdd0ad5dd', email: 'admin@example.invalid', app_metadata: { role: 'admin' } };

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
    let permission = true, unavailable = false;
    await context.route('**/api/auth/**', route => route.fulfill({ json: { user, access_token: 'test-valid-looking-token' } }));
    await context.route('**/api/admin', route => route.fulfill(permission ? { json: {
      checkedAt: new Date().toISOString(), monitoringAvailable: true,
      runs: [{ id: 'run-1', lot_id: lotId, status: 'running', stage: 'conversation', updated_at: new Date().toISOString() }],
      events: [
        { id: 'event-1', run_id: 'run-1', kind: 'received', agent: 'conversation', body: '<img src=x onerror=alert(1)> 600 kg at 21 taka', provider_message_id: 'provider-1', created_at: new Date().toISOString() },
        { id: 'event-2', run_id: 'run-1', kind: 'activity', agent: 'discovery', body: 'Checked buyer source', created_at: new Date().toISOString() },
      ],
    } } : { status: 403, json: { error: 'admin_required' } }));
    await context.route('**/api/public-listings?*', route => route.fulfill(unavailable ? { status: 503, json: { error: 'unavailable' } } : { json: [{ id: lotId, variety: 'Diamant', farmerName: 'Test farmer', district: 'Bogra', quantityKg: 1000, askingPriceKg: 22, readyDate: '2026-12-15' }] }));
    const page = await context.newPage(); page.setDefaultTimeout(20000);
    await page.goto('http://127.0.0.1:4176/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Listed potato lots', exact: true }).waitFor();
    await page.getByRole('button', { name: /Diamant.*Test farmer/ }).waitFor();
    await page.getByText('<img src=x onerror=alert(1)> 600 kg at 21 taka', { exact: true }).waitFor();
    assert.equal(await page.locator('.admin-events img').count(), 0, 'Messages must render as text');
    await page.getByLabel('Messages only').check();
    assert.equal(await page.locator('.admin-events li').count(), 1);
    await page.getByRole('searchbox').fill('no matching farmer');
    await page.getByText('No matching lots.', { exact: true }).waitFor();
    await page.getByRole('searchbox').fill('');
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Overflow at ${width}`);
      await page.screenshot({ path: `test-results/admin-${width}.png`, fullPage: true });
    }
    unavailable = true;
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Published lots could not be loaded' }).waitFor();
    permission = false;
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'does not have administrator access' }).waitFor();
    assert.equal(await page.locator('.admin-workspace').count(), 0, 'Permission failure must clear all monitoring data');
    await context.close();
    const anonymous = await browser.newPage();
    await anonymous.route('**/api/auth/**', route => route.fulfill({ json: { user: null, access_token: null } }));
    await anonymous.route('**/api/admin', route => route.fulfill({ status: 401, json: { error: 'signin_required' } }));
    await anonymous.goto('http://127.0.0.1:4176/admin', { waitUntil: 'domcontentloaded' });
    await anonymous.getByRole('button', { name: /লগইন করুন|Sign in/, exact: true }).waitFor();
    assert.equal(await anonymous.locator('.admin-workspace').count(), 0);
    const local = await browser.newPage();
    await local.route('**/api/auth/**', route => route.fulfill({ json: { user: null, access_token: null } }));
    await local.goto('http://127.0.0.1:4176/admin', { waitUntil: 'domcontentloaded' });
    await local.locator('.admin-workspace').waitFor();
    assert.equal(await local.locator('input[type=password], input[type=email]').count(), 0);
    console.log('PASS: admin listing/search, per-lot stages/messages, XSS escaping, message filter, mobile/desktop layout, failed storage, revoked access and anonymous gate.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
