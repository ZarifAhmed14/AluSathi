const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4175';

(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {});
  try {
    const legacy = await browser.newContext({ serviceWorkers: 'block' });
    await legacy.addInitScript(() => {
      if (localStorage.getItem('alusathi-lang') === null && localStorage.getItem('krishimitra-lang') === null) {
        localStorage.setItem('krishimitra-lang', 'en');
      }
    });
    const page = await legacy.newPage();
    await page.goto(base + '/life-cycle');
    await page.getByRole('button', { name: 'Change language', exact: true }).click();
    await page.locator('html[lang=bn] .life-language').waitFor();
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem('alusathi-lang'), localStorage.getItem('krishimitra-lang')]), ['bn', null]);
    await page.reload();
    await page.locator('html[lang=bn] .life-language').waitFor();
    await legacy.close();

    const restricted = await browser.newContext({ serviceWorkers: 'block' });
    await restricted.addInitScript(() => {
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function(key, ...rest) {
          if (key === 'alusathi-lang' || key === 'krishimitra-lang') throw new DOMException('Storage unavailable', 'SecurityError');
          return original.call(this, key, ...rest);
        };
      }
    });
    const guest = await restricted.newPage();
    const errors = [];
    guest.on('pageerror', error => errors.push(error.message));
    await guest.goto(base + '/life-cycle');
    await guest.locator('html[lang=bn] .life-language').click();
    await guest.getByRole('button', { name: 'Change language', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await restricted.close();
    console.log('PASS: legacy language preference, persistence, and language switching when storage is blocked.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
