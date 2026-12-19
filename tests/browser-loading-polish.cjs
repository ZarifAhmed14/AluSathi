const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium, devices } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4175';

(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
  try {
    const context = await browser.newContext({...devices['Pixel 7'],viewport:{width:390,height:844},serviceWorkers:'block'});
    const page = await context.newPage();
    await context.addInitScript(() => {
      sessionStorage.setItem('alusathi-role','farmer');
      sessionStorage.setItem('alusathi-demo','true');
      localStorage.setItem('alusathi-lang','en');
    });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const route = async request => { await gate; await request.continue(); };
    await page.route('**/assets/AluSathiDashboard-*.js', route);
    try {
      await page.goto(base+'/farmer#profile', {waitUntil:'domcontentloaded'});
      await page.locator('.farmer-page-loading').waitFor();
      assert(await page.locator('footer.project-footer').evaluate(footer => footer.getBoundingClientRect().top >= innerHeight),
        'Do not show the footer above the fold until the dashboard mounts');
    } finally { release(); }
    await page.locator('.farmer-profile-page').waitFor();
    await page.unroute('**/assets/AluSathiDashboard-*.js', route);
    await page.close();
    const reopened = await context.newPage();
    await reopened.goto(base+'/farmer#profile');
    await reopened.locator('.farmer-profile-page').waitFor();
    const baseline = process.env.COMPARE_BASE ? execFileSync('git', ['show', process.env.COMPARE_BASE + ':public/marketplace/app.js']) : null;
    const marketURL = base+'/marketplace/buyer.html?preview=public';
    for (const [label, device] of [['mobile',{...devices['Pixel 7'],viewport:{width:390,height:844}}],['desktop',{viewport:{width:1440,height:900}}]]) {
      const buyer = await browser.newContext({...device,serviceWorkers:'block'});
      await buyer.addInitScript(() => localStorage.setItem('alusathi-lang','en'));
      const market = await buyer.newPage();
      await market.goto(marketURL);
      const photoSelector = 'img.lot-photo[src*="/listing-photos/"]';
      const card = market.locator('.lot-card').filter({has:market.locator(photoSelector)}).first();
      const full = card.locator('img.lot-photo').first();
      await full.scrollIntoViewIfNeeded();
      await full.evaluate(img => img.decode());
      assert.match(await full.evaluate(img => img.currentSrc), /\/listing-photos\/[^/]+-(320|640)\.webp$/);
      const box = await full.boundingBox();
      const originalSrc = await full.getAttribute('src');
      const detailsButton = card.getByRole('button',{name:'View details'});
      const lotId = await detailsButton.getAttribute('data-id');
      if (baseline) {
        const before = await buyer.newPage();
        await before.route('**/marketplace/app.js*', route => route.fulfill({body:baseline,contentType:'application/javascript'}));
        await before.goto(marketURL);
        const sameLot = before.locator('.lot-card').filter({has:before.locator('button[data-id="'+lotId+'"]')});
        const original = sameLot.locator('img.lot-photo[src="'+originalSrc+'"]').first();
        await original.scrollIntoViewIfNeeded();
        await original.evaluate(img => img.decode());
        const oldBox = await original.boundingBox();
        assert.equal(box.width,oldBox.width);
        assert(Math.abs(box.height-oldBox.height) < 1, 'Displayed photo height must not change by a pixel');
      }
      await detailsButton.click();
      const detail = market.locator('.catalogue-detail-gallery .lot-photo');
      await detail.waitFor();
      assert.equal(await detail.getAttribute('src'), originalSrc);
      console.log(label + ' photo displayed at ' + box.width + ' × ' + box.height + ' CSS pixels');
      await buyer.close();
    }
    await context.close();
    console.log('PASS: reserved farmer viewport, reopened profile, lighter catalog thumbnails, original detail photo.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
