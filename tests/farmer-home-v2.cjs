const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4175';

(async () => {
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Asia/Dhaka', serviceWorkers: 'block' });
      await context.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
      await context.addInitScript(() => { if (!localStorage.getItem('alusathi-farmer-profile-v1')) localStorage.setItem('alusathi-farmer-profile-v1', JSON.stringify({name:'Test farmer'})); sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer'); });
      await context.route('https://api.open-meteo.com/**', route => route.fulfill({ json: {
        current: { temperature_2m: 23, relative_humidity_2m: 95, precipitation: 0, weather_code: 3 },
        daily: { time: ['2026-10-09', '2026-10-10', '2026-10-11'], temperature_2m_min: [17, 18, 18], temperature_2m_max: [25, 26, 27], precipitation_sum: [0, 12, 5], wind_gusts_10m_max: [8, 15, 12], weather_code: [3, 61, 3] },
        hourly: { time: ['2026-10-09', '2026-10-10', '2026-10-11'].flatMap(date => Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`)), temperature_2m: Array(72).fill(18), relative_humidity_2m: Array(72).fill(95) },
      } }));
      const page = await context.newPage(); const errors = [], modelRequests = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => { if (/\.onnx|\.wasm/.test(request.url())) modelRequests.push(request.url()); });
      await page.clock.setFixedTime(new Date('2026-10-10T20:30:00Z'));
      await page.goto(`${base}/farmer`);
      await page.locator('.farmer-today').waitFor();
      const orderedTabs = await page.locator(width < 761 ? '.farmer-bottom-tabs a' : '.farmer-tabs a').evaluateAll(links => links.map(link => link.getAttribute('href')));
      assert.deepEqual(orderedTabs, ['/farmer#photos', '/farmer', '/farmer#season', '/farmer#diary', '/selling-preparation', ...(width < 761 ? [] : ['/farmer#market'])]);
      assert.equal(await page.locator('.farmer-v2').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(237, 246, 248)');
      assert.ok(await page.locator('.farmer-field-scene').evaluate(el => getComputedStyle(el).backgroundImage.includes('alusathi-farmer-field-children.webp')));
      assert.equal(await page.locator('.farmer-field-scene').evaluate(el => getComputedStyle(el, '::before').content), 'none', 'No chopped foreground duplicate');
      assert.equal(await page.locator('.farmer-field-scene').evaluate(el => el.getAnimations().length), 0, 'The illustration stays still');
      assert.equal(await page.locator('.field-leaves').count(), 5);
      await page.locator('.field-leaves').evaluateAll(images => Promise.all(images.map(image => image.decode())));
      assert.ok(await page.locator('.field-leaves').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0)), 'Leaf layers load');
      const leafTravel = await page.locator('.field-leaves-two').evaluate(el => {
        const animation = el.getAnimations()[0]; animation.pause(); animation.currentTime = -animation.effect.getTiming().delay;
        const start = Math.atan2(new DOMMatrix(getComputedStyle(el).transform).b, new DOMMatrix(getComputedStyle(el).transform).a);
        animation.currentTime = -animation.effect.getTiming().delay + animation.effect.getTiming().duration - 1;
        const end = Math.atan2(new DOMMatrix(getComputedStyle(el).transform).b, new DOMMatrix(getComputedStyle(el).transform).a);
        animation.play();
        return Math.abs(end - start) * el.clientHeight;
      });
      assert.ok(leafTravel >= 4 && leafTravel <= 12, `Leaf-tip travel should be a few pixels, not a moving field: ${leafTravel.toFixed(1)}px`);
      if (width > 760) {
        const treeTravel = await page.locator('.field-tree-one').evaluate(el => {
          const animation = el.getAnimations()[0]; animation.pause(); animation.currentTime = -animation.effect.getTiming().delay;
          const start = Math.atan2(new DOMMatrix(getComputedStyle(el).transform).b, new DOMMatrix(getComputedStyle(el).transform).a);
          animation.currentTime = -animation.effect.getTiming().delay + animation.effect.getTiming().duration - 1;
          const end = Math.atan2(new DOMMatrix(getComputedStyle(el).transform).b, new DOMMatrix(getComputedStyle(el).transform).a);
          animation.play();
          return Math.abs(end - start) * el.clientHeight;
        });
        assert.ok(treeTravel > 0 && treeTravel < 3, `Distant-tree motion stays subtle: ${treeTravel.toFixed(1)}px`);
      }
      assert.ok(await page.locator('.field-bird-one').evaluate(el => { const s = getComputedStyle(el); return parseFloat(s.animationDuration) >= 4 && parseFloat(s.animationDuration) <= 8; }), 'Bird flight is visible in a short loop');
      assert.ok(await page.locator('.field-bird-one').evaluate(el => el.getBoundingClientRect().left >= innerWidth * .5), 'Birds stay in the open sky, clear of the farmer');
      const birdStart = await page.locator('.field-bird-one').evaluate(el => el.getBoundingClientRect().left);
      await page.waitForTimeout(2400);
      assert.ok(await page.locator('.field-bird-one').evaluate(el => el.getBoundingClientRect().left) > birdStart + 30, 'Bird crosses the illustration');
      assert.equal(await page.locator('.hero-section').count(), 0);
      assert.equal(await page.locator('#scan').isVisible(), false);
      assert.equal(await page.locator('#diary').isVisible(), false);
      assert.equal(await page.locator('[href="tel:16123"]').count(), 1);
      await page.locator('.today-age-editor summary').click();
      await page.locator('.planting-choices').first().getByRole('button', { name: '১–২ মাস', exact: true }).click();
      assert.equal(await page.evaluate(() => localStorage.getItem('alusathi-planting-date')), null);
      assert.equal(await page.evaluate(() => localStorage.getItem('alusathi-planting-age')), '30to60');
      assert.match(await page.locator('.today-crop-context').innerText(), /প্রায় ১–২ মাস/);
      await page.locator('.farmer-more summary').click();
      await page.locator('.farmer-more a[href="/farmer#profile"]').click();
      await page.locator('.profile-utilities a[href="/farmer#settings"]').click();
      await page.locator('.farmer-settings input[type=date]').fill('2026-09-21');
      await page.goto(`${base}/farmer`);
      assert.match(await page.locator('.today-crop-context').innerText(), /২১ দিন/);
      await page.reload();
      assert.match(await page.locator('.today-crop-context').innerText(), /২১ দিন/);
      await page.locator('.weather-readings').waitFor();
      assert.deepEqual(modelRequests, []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `test-results/farmer-v2-viewport-${width}.png` });
      await page.screenshot({ path: `test-results/farmer-v2-${width}.png`, fullPage: true });
      await page.locator('.today-record-links a[href="/farmer#photos"]').click();
      await page.locator('#scan .camera-stage').waitFor();
      assert.equal(await page.locator('.farmer-today').isVisible(), false);
      assert.deepEqual(modelRequests, []);
      const nav = page.locator(width < 761 ? '.farmer-bottom-tabs' : '.farmer-tabs');
      await nav.getByRole('link', { name: 'খাতা', exact: true }).click();
      await page.locator('#diary').waitFor();
      assert.match(await page.locator('.notebook-heading h1').innerText(), /জমির খাতা/);
      await nav.locator('a[href="/farmer#photos"]').click();
      await page.locator('.photo-demo-grid').waitFor();
      assert.equal(await page.locator('#scan').count(), 1);
      assert.deepEqual(modelRequests, []);
      assert.equal(await page.locator('.photo-demo-card').count(), 5);
      const legacy = JSON.stringify({ plan: { district: 'Rangpur', readyDate: '2026-10-11', quantityKg: 1000, transportPerKg: 2 }, demands: [] });
      await page.evaluate(value => localStorage.setItem('alusathi-harvest-market-v1-demo', value), legacy);
      await nav.locator('a[href="/selling-preparation"]').click();
      await page.locator('.selling-shell').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('alusathi-harvest-market-v1-demo')), legacy);
      assert.equal(await page.locator('.selling-next a').getAttribute('href'), '/farmer#market');
      await page.goto(base+'/farmer#diary');
      await page.getByRole('button',{name:'খরচ লিখুন',exact:true}).click();
      const form = page.locator('.notebook-entry-form');
      await form.getByLabel('টাকা',{exact:true}).fill('2000');
      await form.getByLabel('নোট',{exact:true}).fill('Truck');
      await form.getByRole('button',{name:'খরচ রাখুন',exact:true}).click();
      await form.waitFor({state:'hidden'});
      await page.locator('.notebook-message').filter({hasText:'খাতায় রাখা হয়েছে।'}).waitFor();
      await page.reload();
      await page.locator('.notebook-heading button').filter({hasText:'হিসাব করুন'}).click();
      const calc = page.locator('.notebook-calculator');
      await calc.locator('input').first().fill('1000');
      await calc.locator('input').last().fill('30');
      await calc.locator('[type=submit]').click();
      assert.match(await calc.locator('.notebook-calc-result').innerText(),/২৮,০০০/);
      await page.keyboard.press('Escape');
      // A separate guest has an expired age range and no exact planting date.
      const stale = await browser.newPage({ viewport: { width, height: 900 }, timezoneId: 'Asia/Dhaka', serviceWorkers: 'block' });
      await stale.clock.setFixedTime(new Date('2026-10-10T20:30:00Z'));
      await stale.addInitScript(() => {
        sessionStorage.setItem('alusathi-demo', 'true');
        sessionStorage.setItem('alusathi-role', 'farmer');
        localStorage.setItem('alusathi-planting-age', '30to60');
        localStorage.setItem('alusathi-planting-age-recorded', '2026-08-01');
      });
      await stale.goto(base + '/farmer', { waitUntil: 'domcontentloaded' });
      await stale.locator('.today-age-editor summary').click();
      assert.match(await stale.locator('.planting-choices legend').innerText(), /এখন গাছের বয়স কত/);
      assert.match(await stale.locator('.today-crop-context').innerText(), /বয়স দেওয়া হয়নি/);
      assert.equal(await stale.evaluate(() => localStorage.getItem('alusathi-planting-date')), null);
      await stale.close();
      assert.deepEqual(errors, []);
      await context.close();
    }
    const reduced = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
    await reduced.addInitScript(() => { if (!localStorage.getItem('alusathi-farmer-profile-v1')) localStorage.setItem('alusathi-farmer-profile-v1', JSON.stringify({name:'Test farmer'})); sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer'); });
    const reducedPage = await reduced.newPage();
    await reducedPage.goto(`${base}/farmer`);
    assert.equal(await reducedPage.locator('.field-bird-one').evaluate(el => getComputedStyle(el).display), 'none');
    assert.equal(await reducedPage.locator('.field-leaves-one').evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.equal(await reducedPage.locator('.field-tree-one').evaluate(el => getComputedStyle(el).animationName), 'none');
    await reduced.close();
    console.log('Farmer v2: responsive navigation, field motion, reduced motion, range migration, dates, model consent, notebook profit and listing preparation passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
