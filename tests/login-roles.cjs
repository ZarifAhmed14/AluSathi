const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const vercel = require('../vercel.json');
const base = process.env.BASE_URL || 'http://127.0.0.1:4175';

assert.ok(vercel.rewrites.some(route => route.source === '/account' && route.destination === '/index.html'), 'Vercel must serve /account on direct visits and refreshes');

(async () => {
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  try {
    for (const language of ['bn', 'en']) {
      for (const width of [390, 1280]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
        await context.addInitScript(lang => localStorage.setItem('alusathi-lang', lang), language);
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date('2026-10-08T06:00:00+06:00'));
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(`${base}/auth`);
        await page.goto(`${base}/account`);
        await page.locator(`html[lang=${language}] .account-card h1`).waitFor();
        assert.match(await page.locator('.account-card h1').innerText(), language === 'bn' ? /অ্যাকাউন্টে লগইন করুন/ : /Log in to your account/);
        await page.goto(`${base}/auth`);
        await page.locator(`html[lang=${language}] .account-card > .main-button`).first().waitFor();
        const bn = language === 'bn';
        const buttons = await page.locator('.account-card > .main-button').evaluateAll(elements => elements.map(element => ({ width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height, background: getComputedStyle(element).backgroundColor })));
        assert.equal(buttons.length, 3);
        assert.deepEqual(buttons[0], buttons[1]);

        await page.locator('.account-card button.main-button').click();
        await page.waitForURL(`${base}/farmer#photos`);
        await page.locator('.farmer-tabs a[href="/farmer"], .farmer-bottom-tabs a[href="/farmer"]').filter({ visible: true }).first().click();
        assert.equal(await page.locator('a[href="/account"]').count(), 0, 'Do not advertise login when the API is disabled');
        assert.equal(await page.evaluate(() => sessionStorage.getItem('alusathi-role')), 'farmer');
        await page.locator('.farmer-today').waitFor();
        assert.equal(await page.locator('.farmer-header').count(), 1);
        await page.locator('.farmer-more summary').click();
        await page.locator('.farmer-more a[href="/farmer#profile"]').click();
        await page.locator('.profile-utilities a[href="/farmer#settings"]').click();
        await page.locator('.farmer-settings input[type=date]').fill('2026-09-18');
        await page.locator('.farmer-tabs a[href="/farmer"], .farmer-bottom-tabs a[href="/farmer"]').filter({visible:true}).first().click();
        assert.match(await page.locator('.today-crop-context').innerText(), bn ? /২১ দিন/ : /Day 21/);
        assert.equal(await page.locator('.farmer-tabs a').count(), 6);
        assert.equal(await page.locator('.site-header .top-nav').getByText(bn ? 'সাহায্য' : 'Help').count(), 0);
        assert.equal(await page.locator('.connection-chip').count(), 0);
        assert.match(await page.locator('.farmer-field-scene').evaluate(element => getComputedStyle(element).backgroundImage), /alusathi-farmer-field-children\.webp/);
        await page.evaluate(() => scrollTo(0, 0));
        if (bn && width === 390) await page.screenshot({ path: 'test-results/farmer-home-mobile.png', fullPage: true });
        if (bn && width === 1280) await page.screenshot({ path: 'test-results/farmer-home-desktop.png' });
        await page.locator('.farmer-more summary').click();
        await page.locator('.farmer-more a[href="/"]').click();
        await page.waitForURL(`${base}/`);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('alusathi-role')), 'farmer', 'Home preserves the current session until role switch');
        assert.equal(await page.locator('.role-badge').count(), 0);
        await page.goto(`${base}/auth`);
        await page.locator('.account-card button.main-button').click();
        await page.waitForURL(`${base}/farmer#photos`);
        await page.locator('.farmer-tabs a[href="/farmer"], .farmer-bottom-tabs a[href="/farmer"]').filter({ visible: true }).first().click();
        await page.goto(`${base}/marketplace/`);
        await page.waitForURL(`${base}/marketplace/farmer.html`);
        await page.locator('.farmer-portal').waitFor();
        assert.equal(await page.locator('#demo-login').count(), 0);

        await page.goto(`${base}/auth`);
        await page.locator('.account-card a[href*=buyer]').click();
        await page.waitForURL(`${base}/marketplace/buyer.html`);
        await page.locator('.buyer-portal').waitFor();
        assert.equal(await page.locator('#demo-login').count(), 0);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('alusathi-role')), 'buyer');
        await page.locator('.lot-card').first().waitFor();
        assert.equal(await page.locator('[data-action=offer-lot]').count(),0);
        await page.goto(base+'/marketplace/buyer.html#profile');
        const profile = page.locator('#buyer-profile-form');
        for (const [name,value] of Object.entries({businessName:'Test Traders',contactPerson:'Rahim'}))
          await profile.locator('[name='+name+']').fill(value);
        await page.click('[data-profile-tab=contact]');
        await profile.locator('[name=phone]').fill('01712345678');
        await page.click('[data-profile-tab=collection]');
        await profile.locator('select').selectOption('pickup');
        await profile.locator('[type=submit]').click();
        await page.reload();
        assert.equal(await profile.locator('[name=phone]').inputValue(),'01712345678');
        assert.equal(await profile.locator('[name=contactPerson]').inputValue(),'Rahim');
        assert.equal(await profile.locator('select').inputValue(),'pickup');
        await page.goto(`${base}/marketplace/`);
        await page.waitForURL(`${base}/marketplace/buyer.html`);
        await page.goto(base);
        await page.locator('.public-landing').waitFor();
        assert.equal(await page.locator('.hero-role-card').count(), 2);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('alusathi-role')), 'buyer');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        assert.deepEqual(errors, []);
        if (bn && width === 390) await page.screenshot({ path: 'test-results/login-roles-mobile.png', fullPage: true });
        await context.close();
      }
    }
    const hostile = await browser.newContext({ serviceWorkers: 'block' });
    await hostile.addInitScript(() => localStorage.setItem('alusathi-buyer-profile-v1', JSON.stringify({ businessName: '<img src=x onerror="window.__xss=1">', contactPerson: '<svg onload="window.__xss=1">', contactPhone: '01712345678', buyerUpazila: '<script>bad()</script>', buyerAddress: '<img src=x onerror="window.__xss=1">' })));
    const hostilePage = await hostile.newPage();
    await hostilePage.goto(base+'/marketplace/buyer.html#profile');
    assert.match(await hostilePage.locator('#buyer-profile-form [name=businessName]').inputValue(), /onerror/);
    assert.equal(await hostilePage.evaluate(() => window.__xss), undefined);
    assert.equal(await hostilePage.locator('#buyer-profile-form img[onerror], #buyer-profile-form svg[onload], #buyer-profile-form script').count(), 0);
    await hostile.close();
    console.log('Role flow passed in Bengali and English on mobile and desktop.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
