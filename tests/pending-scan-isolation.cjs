const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await page.route('**/api/**', route => route.abort());
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:4176') + '/auth');
    const result = await page.evaluate(async () => {
      const api = await import('/src/lib/pending-scans.ts');
      const file = new File(['isolated test photo'], 'test.jpg', { type: 'image/jpeg' });
      await api.savePendingScan(file, 'Bogura', 'account-a');
      await api.savePendingScan(file, 'Bogura', 'account-b');
      await api.savePendingScan(file, 'Bogura');
      const a = await api.listPendingScans('account-a'), b = await api.listPendingScans('account-b');
      await api.deletePendingScan(a[0].id, 'account-b');
      const crossDeleteBlocked = (await api.listPendingScans('account-a')).length === 1;
      await api.clearPendingScans('account-a');
      return { initialA: a.length, initialB: b.length, crossDeleteBlocked, removedA: (await api.listPendingScans('account-a')).length, keptB: (await api.listPendingScans('account-b')).length, keptGuest: (await api.listPendingScans()).length };
    });
    assert.deepEqual(result, { initialA: 1, initialB: 1, crossDeleteBlocked: true, removedA: 0, keptB: 1, keptGuest: 1 });
    console.log('PASS: queued photos are separated by account; another account cannot list/delete them; scoped removal preserves other accounts and guest photos.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
