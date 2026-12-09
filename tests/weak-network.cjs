const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4186';
(async () => {
  const profile = fs.mkdtempSync(path.resolve('tmp/weak-network-'));
  const launch = () => chromium.launchPersistentContext(profile, { viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
  let context = await launch();
  try {
    await context.addInitScript(() => {
      localStorage.setItem('alusathi-lang', 'en');
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
    });
    let page = await context.newPage();
    await page.goto(base + '/farmer');
    const task = page.locator('.today-task input').first();
    await task.waitFor();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.goto(base + '/farmer#diary');
    await page.locator('.notebook-heading').waitFor();
    await page.locator('.notebook-add').getByRole('button', { name: 'Add expense', exact: true }).click();
    const form = page.locator('.notebook-entry-form');
    await form.getByLabel('Amount', { exact: true }).fill('125');
    await form.getByLabel('Note', { exact: true }).fill('weak-network-save-check');
    // Disconnect with a filled form, before pressing Save.
    await context.setOffline(true);
    await form.getByRole('button', { name: 'Save expense', exact: true }).click();
    await form.waitFor({ state: 'hidden' });
    const ledgerKey = await page.evaluate(() => Object.keys(localStorage).find(key => key.startsWith('alusathi-farm-ledger-v1')));
    assert(ledgerKey, 'Expense notebook must exist');
    const saved = await page.evaluate(key => localStorage.getItem(key), ledgerKey);
    assert(saved.includes('weak-network-save-check'));
    await page.goto(base + '/farmer');
    await page.locator('.today-task input').first().check();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.today-task input:checked').first().waitFor();
    await page.goto(base + '/farmer#diary');
    await page.locator('.notebook-heading').waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), ledgerKey), saved);
    await context.close();
    context = await launch();
    await context.setOffline(true);
    page = await context.newPage();
    await page.goto(base + '/farmer', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Enter as farmer/ }).click();
    await page.goto(base + '/farmer#today', { waitUntil: 'domcontentloaded' });
    await page.locator('.today-task input:checked').first().waitFor();
    await page.goto(base + '/farmer#diary');
    await page.locator('.notebook-heading').waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), ledgerKey), saved);
    await context.setOffline(false);
    await page.reload();
    await page.locator('.notebook-heading').waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), ledgerKey), saved, 'Reconnect must not erase or duplicate saved expenses');
    console.log('PASS: disconnect before saving, offline expense save, task save, reload, full browser restart, role re-entry and reconnect; records preserved. Isolated guest profile only.');
  } finally { await context.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
