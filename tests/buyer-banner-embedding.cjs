const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
(async () => {
  const browser = await chromium.launch();
  fs.mkdirSync('test-results/buyer-banner-embedding', {recursive:true});
  try {
    for (const width of [1440,390]) for (const [view,selector] of [['','.buyer-market-banner'],['#buyer-plan','.buyer-offers-banner']]) {
      const page = await browser.newPage({viewport:{width,height:1000},serviceWorkers:'block'});
      const blocked = [];
      page.on('console', message => {if (/Refused to frame|frame-ancestors|refused to connect/i.test(message.text())) blocked.push(message.text());});
      await page.goto(base+'/marketplace/buyer.html'+view, {waitUntil:'domcontentloaded'});
      const iframe = page.locator(selector);
      await iframe.waitFor();
      const response = await page.request.get(new URL(await iframe.getAttribute('src'),base).href);
      console.log(width,view||'home','banner status',response.status(),'CSP',response.headers()['content-security-policy'] || 'local dev');
      assert.equal(response.status(),200);
      await page.frameLocator(selector).locator('.banner > img').waitFor({timeout:5000});
      assert.equal(await page.frameLocator(selector).locator('.banner > img').evaluate(async img => {await img.decode();return img.naturalWidth > 0;}),true);
      assert.deepEqual(blocked,[]);
      await iframe.screenshot({path:`test-results/buyer-banner-embedding/${width}-${view?'market-news':'find-potatoes'}.png`});
      console.log(width,view||'home','embedded banner rendered');
      await page.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
