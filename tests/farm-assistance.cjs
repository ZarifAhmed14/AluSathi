const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4175';
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [360, 1280]) {
      const page = await browser.newPage({ viewport: {width, height: 850}, serviceWorkers:'block' });
      await page.route('https://**', route => route.abort());
      await page.addInitScript(() => {
        sessionStorage.setItem('alusathi-demo','true');
        sessionStorage.setItem('alusathi-role','farmer');
        localStorage.setItem('alusathi-lang','bn');
        window.SpeechRecognition = class {
          start() { this.onresult({results:[[{transcript:'সার ৪০০ টাকা'}]]}); }
          abort() {}
        };
      });
      await page.goto(base+'/farmer#diary');
      await page.getByRole('button',{name:'খরচ লিখুন',exact:true}).click();
      const form = page.locator('.notebook-entry-form');
      await form.getByText('খরচ বলুন',{exact:true}).click();
      assert.equal(await form.getByLabel('টাকা',{exact:true}).inputValue(),'৪০০');
      assert.equal(await form.locator('select').inputValue(),'manure');
      await form.getByRole('button',{name:'খরচ রাখুন',exact:true}).click();
      await form.waitFor({state:'hidden'});
      await page.locator('.notebook-heading button').filter({hasText:'হিসাব করুন'}).click();
      const calc = page.locator('.notebook-calculator');
      await calc.locator('input').first().fill('100');
      await calc.locator('input').last().fill('20');
      await calc.locator('[type=submit]').click();
      await calc.getByText(/ন্যূনতম দাম ৳৪ /).waitFor();
      await page.keyboard.press('Escape');
      await page.goto(base+'/farmer');
      await page.getByText('আলুসাথীকে প্রশ্ন করুন',{exact:true}).click();
      await page.context().setOffline(true);
      const input = page.getByLabel('প্রশ্ন',{exact:true});
      await input.fill('মোট খরচ কত?');
      await input.press('Enter');
      await page.getByText(/মোট খরচ ৳৪০০/).waitFor();
      await input.fill('আগে কী করব?');
      await input.press('Enter');
      await page.locator('.today-summary details [role=status] button').waitFor();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.close();
      console.log('Passed', width);
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
