const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    fs.mkdirSync('test-results', { recursive: true });
    for (const width of [320, 390, 1280]) for (const language of ['bn', 'en']) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      await context.addInitScript(lang => {
        sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer');
        localStorage.setItem('alusathi-lang', lang);
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
        const planting = new Date(); planting.setDate(planting.getDate() - 24);
        localStorage.setItem('alusathi-planting-date', planting.toISOString().slice(0, 10));
        localStorage.setItem('alusathi-field-actions-v1', JSON.stringify([{ id: 'ai-review-photo', date: today, district: 'Rangpur', kind: 'observation', category: 'photo', advice: 'observe', title: 'Visible marks', image: 'private-photo-do-not-send', text: 'Photo checked' }]));
      }, language);
      const page = await context.newPage();
      await page.route(/https:\/\/(?:api|geocoding-api)\.open-meteo\.com\//, route => route.abort());
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.goto('http://127.0.0.1:4176/farmer');
      const card = page.locator('.today-summary'); await card.waitFor();
      const response = page.waitForResponse(r => r.url().endsWith('/api/today-ai') && r.request().method() === 'POST');
      await card.locator('.today-summary-head button').click();
      const result = await response;
      assert.equal(result.status(), 200);
      const body = await result.json();
      assert.equal(body.mode, 'tasks'); assert.equal(body.reason, 'not_configured');
      const sent = result.request().postDataJSON();
      assert(!JSON.stringify(sent).includes('private-photo-do-not-send'));
      await card.locator('li').first().waitFor();
      assert.equal(await card.locator('li').count(), 3);
      const sources = await card.locator('li > span').allTextContents();
      assert(sources.some(text => text.includes(language === 'bn' ? 'ছবির কাজ' : 'From your photo')));
      assert(sources.some(text => text.includes(language === 'bn' ? 'জমির কাজ' : 'Field work')));
      assert.equal(await page.locator('.today-task input').count(), 3);
      assert.equal(await page.locator('.today-ai-insight').count(), 1);
      assert(!await card.innerText().then(text => /demo|work in progress/i.test(text)));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (width === 390) await card.screenshot({ path: `test-results/today-ai-${language}-390.png` });
      await card.locator('li button').first().click();
      assert.equal(new URL(page.url()).hash, '', 'Summary links must not replace the farmer navigation hash');
      await page.reload(); await card.locator('li').first().waitFor();
      await context.setOffline(true);
      await card.locator('.today-summary-head button').click();
      await card.getByText(language === 'bn' ? 'অফলাইনে আপনার কাজের তালিকা থেকে সাজানো।' : 'Arranged offline from your task list.', { exact: true }).waitFor();
      if (width === 390 && language === 'en') {
        await context.setOffline(false);
        const completedId = (await page.locator('.today-task').first().getAttribute('id')).replace('today-', '');
        await page.locator('.today-task input').first().check();
        await page.waitForFunction(() => !document.querySelector('.today-summary li'));
        const updated = page.waitForResponse(r => r.url().endsWith('/api/today-ai'));
        await card.locator('.today-summary-head button').click();
        assert(!(await (await updated).json()).taskIds.includes(completedId), 'Completed tasks must leave the summary');
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
    // Controlled provider response verifies rendering/cache without spending a token.
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 900 } });
    await page.route(/https:\/\/(?:api|geocoding-api)\.open-meteo\.com\//, route => route.abort());
    await page.addInitScript(() => { sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer'); localStorage.setItem('alusathi-lang', 'en'); });
    await page.route('**/api/today-ai', route => {
      const input = route.request().postDataJSON();
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ mode: 'ai', taskIds: input.tasks.slice(0, 2).map(task => task.id) }) });
    });
    await page.goto('http://127.0.0.1:4176/farmer');
    await page.locator('.today-summary-head button').click();
    await page.locator('.today-summary').getByText('Arranged with AI', { exact: true }).waitFor();
    await page.reload(); await page.locator('.today-summary').getByText('Arranged with AI · Saved summary', { exact: true }).waitFor();
    await page.unroute('**/api/today-ai');
    await page.route('**/api/today-ai', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ mode: 'ai', taskIds: ['invented-spray-dose'] }) }));
    await page.locator('.today-summary-head button').click();
    await page.locator('.today-summary').getByText('AI is unavailable. Arranged from your task list.', { exact: true }).waitFor();
    assert(!(await page.locator('.today-summary').innerText()).includes('invented-spray-dose'));
    console.log('Today summary: real keyless endpoint, age + photo tasks, no photo upload, saved/offline state, bn/en and 320/390/1280px passed. AI rendering uses a controlled response.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
