const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4177';

(async () => {
  const browser = await chromium.launch();
  try {
    fs.mkdirSync('test-results', { recursive: true });
    for (const language of ['bn', 'en']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      const bn = language === 'bn';
      let submissions = 0, rejectSignup = false;
      await context.addInitScript(language => {
        localStorage.setItem('alusathi-lang', language);
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
      }, language);
      await context.route('**/api/auth/**', route => {
        if (route.request().url().endsWith('/signup')) {
          submissions++;
          const body = route.request().postDataJSON();
          assert.equal(body.name, 'কৃষক');
          return route.fulfill({ status: rejectSignup ? 503 : 200, json: rejectSignup ? { detail: 'unavailable' } : { sent: true } });
        }
        return route.fulfill({ json: { user: null, access_token: null } });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      await page.goto(`${BASE}/signup`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: bn ? 'নতুন অ্যাকাউন্ট খুলুন' : 'Create your account', exact: true }).waitFor();
      const name = page.getByLabel(bn ? 'আপনার নাম' : 'Your name', { exact: true });
      const email = page.getByLabel(bn ? 'ইমেইল' : 'Email', { exact: true });
      const password = page.getByLabel(bn ? 'পাসওয়ার্ড' : 'Password', { exact: true });
      const create = page.getByRole('button', { name: bn ? 'অ্যাকাউন্ট খুলুন' : 'Create account', exact: true });
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Signup overflow: ${language}/${width}`);
        const sizes = await page.locator('.account-card input, .account-card button').evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { width: r.width, height: r.height, font: parseFloat(getComputedStyle(node).fontSize) }; }));
        assert(sizes.every(r => r.height >= 44 && r.width >= 44 && r.font >= 14), JSON.stringify(sizes));
        await page.screenshot({ path: `test-results/signup-${language}-${width}.png`, fullPage: true });
      }
      await page.setViewportSize({ width: 320, height: 900 });
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      const overflow = await page.evaluate(() => [...document.querySelectorAll('main *, footer *')].filter(node => { const r = node.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).slice(0, 8).map(node => ({ tag: node.tagName, class: node.className, text: node.textContent.slice(0, 70) })));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Signup must support enlarged text: ${language} ${JSON.stringify(overflow)}`);
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
      await name.fill('   '); await email.fill('farmer@example.invalid'); await password.fill('test-password');
      await create.click();
      await page.getByRole('alert').getByText(bn ? 'আপনার নাম লিখুন।' : 'Enter your name.', { exact: true }).waitFor();
      assert.equal(submissions, 0);
      await name.fill(' কৃষক ');
      await page.getByRole('button', { name: bn ? 'পাসওয়ার্ড দেখান' : 'Show password', exact: true }).click();
      assert.equal(await password.getAttribute('type'), 'text');
      await page.getByRole('button', { name: bn ? 'পাসওয়ার্ড লুকান' : 'Hide password', exact: true }).click();
      assert.equal(await password.getAttribute('type'), 'password');
      await create.click();
      await page.getByRole('status').getByText(bn ? 'ইমেইল দেখুন। পাঠানো লিংক খুলে অ্যাকাউন্ট চালু করুন, তারপর লগইন করুন।' : 'Check your email. Open the confirmation link, then log in.', { exact: true }).waitFor();
      assert.equal(submissions, 1); assert.equal(await password.inputValue(), '');
      await name.fill('কৃষক'); await email.fill('farmer@example.invalid'); await password.fill('test-password');
      rejectSignup = true;
      await create.click(); await page.getByRole('alert').waitFor();
      assert(await create.isEnabled(), 'Signup failure must allow retry');
      await page.getByRole('link', { name: bn ? 'অ্যাকাউন্ট আছে? লগইন করুন' : 'Already have an account? Log in', exact: true }).click();
      await page.getByRole('heading', { name: bn ? 'অ্যাকাউন্টে লগইন করুন' : 'Log in to your account', exact: true }).waitFor();
      assert(new URL(page.url()).pathname === '/account');
      assert.equal(await page.locator('input[name=password]').inputValue(), '', 'Do not carry a signup password to another form');
      await page.goto(`${BASE}/farmer`, { waitUntil: 'domcontentloaded' });
      await page.locator('.farmer-header').waitFor();
      for (const hash of ['', '#photos', '#diary', '#season']) {
        await page.evaluate(hash => { location.hash = hash; }, hash);
        await page.evaluate(() => window.scrollTo(0, 0));
        const small = await page.locator('.farmer-v2 button, .farmer-v2 summary').evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { label: node.getAttribute('aria-label') || node.textContent.trim().slice(0, 45), width: Math.round(r.width), height: Math.round(r.height) }; }).filter(r => r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44)));
        assert.equal(small.length, 0, `Small farmer controls: ${language}/${hash} ${JSON.stringify(small)}`);
        await page.screenshot({ path: `test-results/farmer-${language}-${hash.slice(1) || 'today'}-320.png`, fullPage: true });
        const overflow = await page.evaluate(() => [...document.querySelectorAll('main *, .farm-notebook *')].filter(node => { const r = node.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).slice(0, 8).map(node => ({ tag: node.tagName, class: node.className, text: node.textContent.slice(0, 50) })));
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Farmer overflow: ${language}/${hash} ${JSON.stringify(overflow)}`);
      }
      await context.close();
    }
    console.log('PASS: signup in Bangla/English, validation, retry, password visibility, 320/390/1440px layouts, enlarged text and farmer screen checks. Signup requests intercepted; no emails sent.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
