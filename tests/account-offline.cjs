const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4176';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const cloud = new Map([[A, new Map()], [B, new Map()]]);
const ledger = owner => `alusathi-farm-ledger-v1-${owner}`;
const delay = () => new Promise(resolve => setTimeout(resolve, 100));
async function until(check, message) {
  for (let i = 0; i < 100; i++) { try { if (await check()) return; } catch (error) { if (!/Execution context was destroyed/.test(error.message)) throw error; } await delay(); }
  assert.fail(message);
}

(async () => {
  const browser = await chromium.launch();
  try {
    async function device() {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: process.env.PWA === '1' ? 'allow' : 'block' });
      const state = { owner: null, offline: false };
      await context.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
      await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.startsWith('/api/auth/')) {
          if (state.offline) return route.abort('internetdisconnected');
          assert.equal(request.headers()['x-alusathi-request'], '1');
          const action = url.pathname.split('/').pop();
          if (action === 'signin') state.owner = request.postDataJSON().email === 'a@example.invalid' ? A : B;
          if (action === 'signout') state.owner = null;
          return route.fulfill({ json: state.owner ? { user: { id: state.owner, email: state.owner === A ? 'a@example.invalid' : 'b@example.invalid' }, access_token: `test-${state.owner}` } : { user: null, access_token: null } });
        }
        if (url.pathname.startsWith('/rest/v1/')) {
          if (state.offline) return route.abort('internetdisconnected');
          const headers = { 'access-control-allow-origin': BASE, 'access-control-allow-headers': 'authorization,apikey,content-type,x-client-info', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
          if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
          const owner = request.headers().authorization?.replace('Bearer test-', '');
          if (!cloud.has(owner)) return route.fulfill({ status: 401, headers, json: {} });
          const records = cloud.get(owner);
          if (url.pathname.endsWith('/mobile_records')) return route.fulfill({ headers, json: [...records.values()] });
          if (url.pathname.endsWith('/mobile_record_put')) {
            const { p_key: key, p_value: value, p_expected: expected, ...extra } = request.postDataJSON();
            assert.deepEqual(extra, {}, 'Ownership must come from the session, never a supplied account ID');
            const old = records.get(key);
            if (old && old.value !== value && old.version !== expected) return route.fulfill({ headers, json: { ...old, conflict: true } });
            const row = old?.value === value ? old : { record_key: key, value, version: (old?.version || 0) + 1 };
            records.set(key, row);
            return route.fulfill({ headers, json: { ...row, conflict: false } });
          }
          return route.fulfill({ headers, json: [] });
        }
        if (url.origin !== BASE) return route.abort();
        return route.continue();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(BASE.startsWith('https:') ? 45000 : 15000);
      return { context, state, page };
    }
    async function signIn(device, account) {
      await device.page.goto(`${BASE}/account`, { waitUntil: 'domcontentloaded' });
      await device.page.getByLabel('Email', { exact: true }).fill(account === A ? 'a@example.invalid' : 'b@example.invalid');
      await device.page.getByLabel('Password', { exact: true }).fill('test-password-only');
      await device.page.getByRole('button', { name: 'Log in', exact: true }).click();
      await device.page.locator('.farmer-header').waitFor().catch(async error => {
        console.error('Sign-in ended at', device.page.url(), await device.page.locator('main').innerText());
        throw error;
      });
      await device.page.evaluate(() => { location.hash = 'diary'; });
      await device.page.locator('.notebook-heading').waitFor();
    }
    async function add(device, note, work = false) {
      await device.page.locator('.notebook-add').getByRole('button', { name: work ? 'Add work' : 'Add expense', exact: true }).click();
      const form = device.page.locator('.notebook-entry-form');
      if (!work) await form.getByLabel('Amount', { exact: true }).fill('125');
      await form.getByLabel(work ? 'What did you do?' : 'Note', { exact: true }).fill(note);
      await form.getByRole('button', { name: work ? 'Save work' : 'Save expense', exact: true }).click();
      await form.waitFor({ state: 'hidden' });
    }
    async function records(device, key) { return device.page.evaluate(key => localStorage.getItem(key), key); }
    const first = await device(), second = await device();
    await signIn(first, A);
    await add(first, 'first-phone-expense');
    await until(() => cloud.get(A).get(ledger(A))?.value.includes('first-phone-expense'), 'First device must upload its saved expense');
    await signIn(second, A);
    assert((await records(second, ledger(A)))?.includes('first-phone-expense'), 'Second device must download the account notebook');
    if (process.env.PWA === '1') {
      await second.page.evaluate(async () => { await navigator.serviceWorker.ready; });
      await until(() => second.page.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'PWA must control the page before offline restart');
    }
    second.state.offline = true;
    await second.context.setOffline(true);
    await add(second, 'offline-expense');
    if (process.env.PWA === '1') {
      await second.page.close();
      second.page = await second.context.newPage();
      await second.page.goto(`${BASE}/farmer#diary`, { waitUntil: 'domcontentloaded' });
      await second.page.locator('.notebook-heading').waitFor();
      assert((await records(second, ledger(A)))?.includes('offline-expense'), 'Offline restart must retain the account notebook');
    }
    await add(first, 'remote-fieldwork', true);
    await until(() => cloud.get(A).get('alusathi-field-actions-v1')?.value.includes('remote-fieldwork'), 'Other device must upload work');
    assert(!await records(second, 'alusathi-field-actions-v1'), 'Offline device must not have downloaded the new work yet');
    second.state.offline = false;
    await second.context.setOffline(false);
    await until(async () => (await records(second, 'alusathi-field-actions-v1'))?.includes('remote-fieldwork'), 'Reconnection must download the other device\'s changes');
    await until(() => cloud.get(A).get(ledger(A))?.value.includes('offline-expense'), 'Reconnection must upload offline expenses');
    await second.page.getByText('remote-fieldwork', { exact: true }).first().waitFor();
    await second.page.locator('.farmer-profile-trigger').click();
    await second.page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await until(() => second.page.evaluate(() => localStorage.getItem('alusathi-mobile-workspace') === 'guest'), 'Sign-out must leave the account workspace');
    await signIn(second, B);
    assert.equal(await records(second, ledger(A)), null, 'Account B must not see account A\'s notebook');
    assert.equal(await records(second, 'alusathi-field-actions-v1'), null, 'Account B must not see account A\'s work');
    await add(second, 'account-b-expense');
    await until(() => cloud.get(B).get(ledger(B))?.value.includes('account-b-expense'), 'B changes must go only to B');
    assert(!cloud.get(A).has(ledger(B)), 'B records must never upload to A');
    await second.page.locator('.farmer-profile-trigger').click();
    await second.page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await until(() => second.page.evaluate(() => localStorage.getItem('alusathi-mobile-workspace') === 'guest'), 'Sign-out must finish before switching');
    await signIn(second, A);
    assert((await records(second, ledger(A)))?.includes('offline-expense'), 'A data must survive switching away and back');
    assert.equal(await records(second, ledger(B)), null, 'B notebook must stay hidden after switching back to A');
    await add(first, 'conflicting-first-phone-expense');
    await first.page.locator('.farmer-more > summary').click();
    await first.page.locator('.farmer-more a[href="/farmer#profile"]').click();
    await first.page.getByRole('button', { name: 'Backup and restore', exact: true }).click();
    const conflicts = first.page.locator('#device-records [data-conflicts]');
    await conflicts.getByText(/Expense notebook: Different changes on two devices/).waitFor();
    assert((await records(first, ledger(A))).includes('conflicting-first-phone-expense'), 'A conflicting local edit must remain intact');
    assert(cloud.get(A).get(ledger(A)).value.includes('offline-expense'), 'A conflict must not overwrite the other device\'s copy');
    assert(!(await conflicts.innerText()).includes(ledger(A)), 'Explain conflicts without internal record keys');
    fs.mkdirSync(path.resolve('test-results'), { recursive: true });
    await second.page.screenshot({ path: 'test-results/account-sync-farmer.png', fullPage: true });
    const onlineBeforeRemoval = cloud.get(A).get(ledger(A)).value;
    first.page.once('dialog', dialog => dialog.accept());
    await first.page.getByRole('button', { name: 'Remove notebook from this device', exact: true }).click();
    await first.page.waitForURL('**/auth');
    assert.equal(await records(first, ledger(A)), null, 'Removing this device must remove its private notebook');
    assert.equal(cloud.get(A).get(ledger(A)).value, onlineBeforeRemoval, 'Local removal must never delete the online notebook');
    assert((await records(second, ledger(A))).includes('offline-expense'), 'Local removal must not erase the second device');
    console.log(`PASS: two browser devices, offline writes${process.env.PWA === '1' ? ', offline page restart' : ''}, reconnect pull/push, visible updates, sign-out, account separation and conflict preservation. Provider responses isolated; no live users or emails created.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
