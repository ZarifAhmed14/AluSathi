// Explicit opt-in only. Creates two temporary accounts; never emails real users.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
const folder = '.local-data/mobile-web-2026-12-10';

(async () => {
  assert.equal(process.env.ALUSATHI_LIVE_ACCOUNT_TESTS, '1', 'Live account tests need explicit opt-in');
  const { loadEnv } = await import('vite');
  const env = loadEnv('production', process.cwd(), 'VITE_');
  const url = env.VITE_SUPABASE_URL, publicKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  assert(serviceKey, 'Server-side test credential required');
  assert.equal(new URL(url).protocol, 'https:');
  assert(new URL(url).hostname.endsWith('.supabase.co'));
  const run = crypto.randomUUID();
  const accounts = [], contexts = [], checks = [];
  let browser;
  async function admin(method, path, body) {
    const response = await fetch(url + '/auth/v1/admin/' + path, {
      method, headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000),
    });
    assert(response.ok, `Test account administration failed (${response.status})`);
    return response.status === 204 ? null : response.json();
  }
  async function rest(token, path, body) {
    const response = await fetch(url + '/rest/v1/' + path, {
      method: body === undefined ? 'GET' : 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000),
    });
    assert(response.ok, `Authenticated sync API failed (${response.status})`);
    return response.json();
  }
  async function until(fn, label) {
    const end = Date.now() + 30000;
    while (Date.now() < end) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 300)); }
    assert.fail(label);
  }
  async function device(account, width) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'allow' });
    contexts.push(context);
    await context.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(base + '/account', { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Email', { exact: true }).fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(account.password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.locator('.farmer-header').waitFor();
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 60000 });
    const session = await context.request.post(base + '/api/auth/session', { headers: { Origin: base, 'X-AluSathi-Request': '1' }, data: {} });
    assert(session.ok(), 'Real local session API must accept the authenticated cookie');
    const data = await session.json();
    assert.equal(data.user.id, account.id);
    assert(data.access_token);
    return { context, page, token: data.access_token };
  }
  try {
    for (const letter of ['a', 'b']) {
      const email = `alusathi-mobile-${letter}-${run}@example.invalid`;
      const password = crypto.randomBytes(24).toString('base64url') + '9!aA';
      const user = await admin('POST', 'users', { email, password, email_confirm: true, user_metadata: { name: 'Mobile browser QA', qa_run: run } });
      assert(user.id && user.email === email);
      accounts.push({ id: user.id, email, password });
    }
    browser = await chromium.launch();
    const first = await device(accounts[0], 360);
    const note = 'Offline mobile QA ' + run;
    const ledger = 'alusathi-farm-ledger-v1-' + accounts[0].id;
    await first.page.goto(base + '/farmer#photos', { waitUntil: 'domcontentloaded' });
    await first.page.locator('#scan input[type=file]').setInputFiles(path.join(__dirname, 'fixtures/potato-diamant.jpg'));
    await first.page.locator('#scan').getByRole('button', { name: 'Check photo', exact: true }).click();
    await first.page.locator('#scan').getByText('The photo was checked on this device', { exact: false }).waitFor({ timeout: 120000 });
    const photoTitle = await first.page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').find(row => row.category === 'photo')?.title);
    assert(photoTitle, 'Real screening must save a photo note');
    await until(async () => {
      const rows = await rest(first.token, 'mobile_records?select=value&record_key=eq.alusathi-field-actions-v1');
      return rows.length === 1 && JSON.parse(rows[0].value).some(row => row.category === 'photo' && row.title === photoTitle);
    }, 'Screening photo note must reach Supabase');
    checks.push('real screening photo result syncs to Supabase');
    await first.page.goto(base + '/farmer#diary', { waitUntil: 'domcontentloaded' });
    await first.context.setOffline(true);
    await first.page.locator('.notebook-add').getByRole('button', { name: 'Add expense', exact: true }).click();
    const form = first.page.locator('.notebook-entry-form');
    await form.getByLabel('Amount', { exact: true }).fill('125');
    await form.getByLabel('Note', { exact: true }).fill(note);
    await form.getByRole('button', { name: 'Save expense', exact: true }).click();
    await form.waitFor({ state: 'hidden' });
    await first.page.reload({ waitUntil: 'domcontentloaded' });
    await first.page.locator('.notebook-filters').getByRole('button', { name: 'Expenses', exact: true }).click();
    await first.page.getByRole('rowheader').getByText(note, { exact: true }).waitFor();
    checks.push('real login, offline save and offline page reload');
    await first.context.setOffline(false);
    await until(async () => {
      const rows = await rest(first.token, 'mobile_records?select=record_key,value,version&record_key=eq.' + encodeURIComponent(ledger));
      return rows.length === 1 && rows[0].value.includes(note);
    }, 'Reconnected record must reach the actual Supabase table');
    checks.push('reconnect uploads the record to Supabase');
    const second = await device(accounts[0], 390);
    await second.page.goto(base + '/farmer#diary', { waitUntil: 'domcontentloaded' });
    await second.page.locator('.notebook-filters').getByRole('button', { name: 'Expenses', exact: true }).click();
    await second.page.getByRole('rowheader').getByText(note, { exact: true }).waitFor();
    assert.equal(await second.page.getByRole('rowheader').getByText(note, { exact: true }).count(), 1);
    await second.page.locator('.notebook-filters').getByRole('button', { name: 'Work and photos', exact: true }).click();
    await second.page.locator('.farm-notebook').getByRole('combobox', { name: 'Work type' }).selectOption('photo');
    await second.page.getByRole('rowheader').getByText(photoTitle, { exact: true }).waitFor();
    checks.push('second browser restores one copy of the synced expense');
    checks.push('second browser restores the actual screening photo note');
    const other = await device(accounts[1], 360);
    const forbiddenRows = await rest(other.token, 'mobile_records?select=record_key&user_id=eq.' + accounts[0].id);
    assert.deepEqual(forbiddenRows, [], 'Account B must not read account A records');
    const attemptedWrite = await fetch(url + '/rest/v1/mobile_records', { method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${other.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: accounts[0].id, record_key: 'alusathi-qa-unauthorized', value: 'forbidden' }), signal: AbortSignal.timeout(10000) });
    assert.equal(attemptedWrite.status, 403, 'Direct writes bypassing ownership RPC must be rejected');
    await other.page.goto(base + '/farmer#diary', { waitUntil: 'domcontentloaded' });
    assert.equal(await other.page.getByText(note, { exact: true }).count(), 0);
    checks.push('real RLS isolates accounts and rejects unauthorized direct writes');
    console.log('PASS: real email/password login, offline persistence, live Supabase sync, second-browser restore and account isolation. No emails sent.');
  } finally {
    for (const context of contexts) await context.close().catch(() => {});
    await browser?.close();
    const cleanup = [];
    for (const account of accounts) {
      try { await admin('DELETE', 'users/' + account.id); cleanup.push(true); }
      catch { cleanup.push(false); }
    }
    let remainingTestRecords = 0;
    if (accounts.length) {
      const response = await fetch(url + '/rest/v1/mobile_records?select=user_id&user_id=in.(' + accounts.map(account => account.id).join(',') + ')', {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, signal: AbortSignal.timeout(15000),
      });
      assert(response.ok, 'Test-data cleanup verification must succeed');
      remainingTestRecords = (await response.json()).length;
    }
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(folder + '/live-account-results.json', JSON.stringify({ checks, createdTestAccounts: accounts.length, removedTestAccounts: cleanup.filter(Boolean).length, remainingTestRecords, noEmailsSent: true }, null, 2));
    assert(cleanup.every(Boolean), 'Temporary test-account cleanup must succeed');
    assert.equal(remainingTestRecords, 0, 'Deleted test accounts must not leave synced test records');
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
