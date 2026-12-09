const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
    await context.route('**/api/auth/**', route => route.fulfill({ json: { user: null, access_token: null } }));
    const page = await context.newPage(); page.setDefaultTimeout(30000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:4176/admin', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.getByRole('button', { name: 'Run local test', exact: true }).click();
    console.log('Started local run through Admin.');
    await page.getByText('Local test — not live AI or web search.', { exact: true }).waitFor();
    // A repeated check reopens the same saved run, without duplicating outreach.
    if (await page.locator('.admin-consent').count()) {
      await page.getByRole('checkbox', { name: 'I reviewed the draft and approve delivery to the local mailbox.', exact: true }).check();
      await page.getByRole('button', { name: 'Send to local mailbox', exact: true }).click();
    }
    const offer = page.getByRole('heading', { name: 'Offer for farmer review', exact: true });
    if (!(await offer.count())) {
      await page.getByRole('link', { name: 'Open buyer’s local mailbox →', exact: true }).click();
      await page.getByRole('textbox', { name: 'Your reply', exact: true }).fill('600 kg at 21 taka');
      await page.getByRole('button', { name: 'Send reply', exact: true }).click();
      await page.getByText('This conversation is not waiting for another reply. Check progress in Admin.', { exact: true }).waitFor();
      await page.getByRole('link', { name: '← Back to Admin', exact: true }).click();
    }
    await offer.waitFor();
    await page.getByText('No potatoes sold or reserved.', { exact: true }).waitFor();
    assert((await page.locator('.admin-events').textContent()).includes('12600'));
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Overflow at ${width}`);
    }
    await page.screenshot({ path: 'test-results/local-agent-complete.png', fullPage: true, timeout: 15000 });
    assert.deepEqual(errors, []);
    console.log('PASS actual local Admin → approved local delivery → buyer reply → offer review; 320/390/1440 layouts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
