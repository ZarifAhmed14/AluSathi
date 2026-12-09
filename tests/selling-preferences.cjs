const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => {
      localStorage.setItem('alusathi-lang', 'en');
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.goto('http://127.0.0.1:4176/farmer#profile', { waitUntil: 'domcontentloaded' });
    console.log('Checking farmer profile');
    const minimum = page.getByLabel('Minimum after selling costs (৳/kg)', { exact: true });
    await minimum.fill('২০.৫০');
    await page.locator('select[name=paymentTiming]').selectOption('within_2_days');
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    await page.getByText('Profile saved.', { exact: true }).waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await assert.doesNotReject(() => minimum.waitFor());
    assert.equal(await minimum.inputValue(), '20.50');
    assert.equal(await page.locator('select[name=paymentTiming]').inputValue(), 'within_2_days');
    await minimum.fill('-5');
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Enter a minimum net price' }).waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-farmer-profile-v1')).minimumNetPrice), '20.50');
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await minimum.fill('');
    await page.locator('select[name=paymentTiming]').selectOption('');
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    await page.getByText('Profile saved.', { exact: true }).waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await minimum.inputValue(), '');
    console.log('Checking agent discovery');
    await page.goto('http://127.0.0.1:4182', { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('#focus').count(), 0);
    await page.getByRole('button', { name: 'Find buyers', exact: true }).click();
    await page.getByRole('button', { name: 'Prepare outreach', exact: true }).waitFor();
    assert.equal(await page.locator('#sources .source').count(), 4);
    console.log('PASS: preferences persist/clear, Bangla numbers normalize, invalid price rejected, narrow layout fits, discovery works without buyer route.');
    await context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
