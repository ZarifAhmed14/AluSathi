const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4186';

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      localStorage.setItem('alusathi-lang', 'en');
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
    });
    const page = await context.newPage();
    await page.goto(base + '/farmer#diary');
    await page.locator('.notebook-add').getByRole('button', { name: 'Add expense', exact: true }).click();
    const form = page.locator('.notebook-entry-form');
    await form.getByLabel('Amount', { exact: true }).fill('125');
    await form.getByLabel('Note', { exact: true }).fill('backup-roundtrip-farmer');
    await form.getByRole('button', { name: 'Save expense', exact: true }).click();
    await form.waitFor({ state: 'hidden' });
    await page.goto(base + '/marketplace/buyer.html#notebook');
    const buyer = page.locator('[data-notebook-form]');
    await buyer.locator('[name=amount]').fill('75');
    await buyer.locator('[name=note]').fill('backup-roundtrip-buyer');
    await buyer.getByRole('button', { name: 'Save entry', exact: true }).click();
    await page.getByText('backup-roundtrip-buyer', { exact: true }).waitFor();
    // A credential-shaped key must never be included in portable record backups.
    await page.evaluate(() => localStorage.setItem('alusathi-auth-token', 'test-secret-must-not-export'));
    await page.locator('[data-device-store]').first().evaluate(button => button.click());
    const downloaded = page.waitForEvent('download');
    await page.locator('#device-records [data-export]').click();
    const raw = await fs.readFile(await (await downloaded).path(), 'utf8');
    const backup = JSON.parse(raw);
    assert(raw.includes('backup-roundtrip-farmer') && raw.includes('backup-roundtrip-buyer'));
    assert(!raw.includes('test-secret-must-not-export'));
    const expected = new Map(backup.records.map(row => [row.key, row.value]));
    const clean = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await clean.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
    const restored = await clean.newPage();
    await restored.goto(base + '/marketplace/buyer.html#notebook');
    async function open() { await restored.locator('[data-device-store]').first().evaluate(button => button.click()); }
    await open();
    await restored.locator('[data-import]').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{broken') });
    await restored.locator('[data-device-message]').filter({ hasText: 'Could not finish' }).waitFor();
    assert.equal(await restored.evaluate(() => localStorage.getItem('alusathi-buyer-notebook-v1')), null);
    restored.on('dialog', dialog => dialog.accept());
    async function restore() {
      await Promise.all([
        restored.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        restored.locator('[data-import]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(raw) }),
      ]);
      await restored.getByText('backup-roundtrip-buyer', { exact: true }).waitFor();
    }
    await restore();
    await restored.getByText('backup-roundtrip-buyer', { exact: true }).waitFor();
    for (const [key, value] of expected) assert.equal(await restored.evaluate(key => localStorage.getItem(key), key), value);
    await restored.reload();
    await restored.getByText('backup-roundtrip-buyer', { exact: true }).waitFor();
    await open();
    await restore();
    assert.equal(await restored.getByText('backup-roundtrip-buyer', { exact: true }).count(), 1, 'Repeated restore must not duplicate entries');
    await clean.close(); await context.close();
    console.log('PASS: farmer and buyer entries exported, credentials excluded, malformed file rejected, fresh-browser restore, reload and repeated restore without duplicates.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
