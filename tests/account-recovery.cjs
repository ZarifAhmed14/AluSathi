const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4182';
const width = Number(process.env.TEST_WIDTH || 390);
const owner = '33333333-3333-4333-8333-333333333333';
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 844 } });
    await context.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
    let signedIn = false; const actions = [];
    await context.route('**/api/auth/*', route => {
      const action = new URL(route.request().url()).pathname.split('/').pop(); actions.push(action);
      if (action === 'exchange') signedIn = true;
      return route.fulfill({ json: action === 'exchange' || action === 'session' ? { user: signedIn ? { id: owner, email: 'farmer@example.invalid' } : null, access_token: signedIn ? 'test-session' : null, recovering: action === 'exchange' } : { sent: true, updated: true } });
    });
    await context.route('**/rest/v1/**', route => route.fulfill({ json: [] }));
    const page = await context.newPage(); page.setDefaultTimeout(20000);
    await page.goto(base + '/signup');
    await page.getByLabel('Your name', { exact: true }).fill('Test Farmer');
    await page.getByLabel('Email', { exact: true }).fill('farmer@example.invalid');
    await page.getByLabel('Password', { exact: true }).fill('temporary-test-password');
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.locator('.account-success').waitFor(); assert(actions.includes('signup'));
    await page.goto(base + '/account');
    await page.getByRole('button', { name: 'Forgot password?', exact: true }).click();
    await page.getByLabel('Email', { exact: true }).fill('farmer@example.invalid');
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await page.locator('.account-success').waitFor(); assert(actions.includes('recover'));
    const recoveredSession = page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/auth/session' && signedIn && response.ok());
    await page.goto(base + '/account?code=abcdefghijklmnop');
    // Workspace binding reloads the app; finish that reload before testing a manual one.
    await recoveredSession;
    await page.getByRole('button', { name: 'Update password', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => sessionStorage.getItem('alusathi-auth-recovery')), owner);
    await page.reload();
    await page.getByRole('button', { name: 'Update password', exact: true }).waitFor();
    await page.getByLabel('New password', { exact: true }).fill('replacement-test-password');
    await page.getByRole('button', { name: 'Update password', exact: true }).click();
    await page.waitForURL('**/farmer#photos');
    assert(actions.includes('password')); assert.equal(await page.evaluate(() => sessionStorage.getItem('alusathi-auth-recovery')), null);
    const expiredContext = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 844 } });
    await expiredContext.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
    await expiredContext.route('**/api/auth/*', route => route.fulfill({ status: 400, json: { detail: 'auth_failed' } }));
    const expired = await expiredContext.newPage();
    await expired.goto(base + '/account?code=expiredabcdefghijklmnop');
    await expired.getByText('This link has expired or was already used. Request a new link.', { exact: true }).waitFor();
    assert.equal(await expired.getByRole('button', { name: 'Update password', exact: true }).count(), 0);
    console.log('PASS: signup, reset request, PKCE callback, recovery across workspace/page reload and password update. All provider/email responses isolated.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
