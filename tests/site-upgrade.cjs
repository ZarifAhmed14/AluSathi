const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const base = process.env.LIVE_URL || 'https://alusathi-fieldwatch.vercel.app';
const note = 'release-upgrade-preservation-check';
(async () => {
  const context = await chromium.launchPersistentContext(path.resolve('tmp/site-upgrade-profile'), { viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await page.evaluate(() => localStorage.setItem('alusathi-lang', 'en'));
    await page.goto(base + '/marketplace/buyer.html#notebook');
    if (process.env.PHASE === 'before') {
      await page.locator('[name=amount]').fill('75');
      await page.locator('[name=note]').fill(note);
      await page.locator('[data-notebook-form] button[type=submit]').click();
      await page.getByText(note, { exact: true }).waitFor();
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      console.log('PASS: saved isolated browser notebook on the previous live release; ready for upgrade check.');
    } else {
      await page.getByText(note, { exact: true }).waitFor();
      await page.evaluate(async () => { await (await import('/mobile-runtime.js')).ready; });
      await page.reload();
      await page.getByText(note, { exact: true }).waitFor();
      const rows = await page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-buyer-notebook-v1')));
      assert.equal(rows.filter(row => row.note === note).length, 1);
      assert.equal(rows.find(row => row.note === note).amount, 75);
      console.log('PASS: old live-release notebook survived production upgrade, new durable-store initialization and reload without duplication.');
    }
  } finally { await context.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
