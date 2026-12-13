const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');

const base = process.env.BASE_URL || 'http://127.0.0.1:4175';
const weather = humid => ({
  current: { temperature_2m: 23, relative_humidity_2m: humid, precipitation: 0, weather_code: 3 },
  daily: { time: ['2026-10-10', '2026-10-11', '2026-10-12'], temperature_2m_min: [18, 18, 18], temperature_2m_max: [25, 25, 25], precipitation_sum: [0, 0, humid > 90 ? 50 : 0], wind_gusts_10m_max: [8, 8, 8], weather_code: [3, 3, 3] },
  hourly: { time: ['2026-10-10', '2026-10-11', '2026-10-12'].flatMap(date => Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`)), temperature_2m: Array(72).fill(18), relative_humidity_2m: Array(72).fill(humid) },
});

async function lowContrast(page) {
  return page.evaluate(() => {
    // Chromium returns color(srgb ...) for color-mix. Convert to 8-bit sRGB before measuring.
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently:true });
    const rgb = value => {
      ctx.clearRect(0,0,1,1);
      ctx.fillStyle = value;
      ctx.fillRect(0,0,1,1);
      const [r,g,b,a] = ctx.getImageData(0,0,1,1).data;
      return [r,g,b,a/255];
    };
    const blend = (front, back) => front.slice(0, 3).map((v, i) => v * (front[3] ?? 1) + back[i] * (1 - (front[3] ?? 1)));
    const luminance = channels => channels.slice(0, 3).map(v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const failures = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode; const text = node.textContent.trim();
      if (!text) continue;
      const element = node.parentElement; const range = document.createRange(); range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || getComputedStyle(element).visibility !== 'visible') continue;
      if (element.closest('input, option, script, style, noscript, [aria-hidden="true"]')) continue;
      let background = [247, 241, 223]; let painted = false;
      const ancestors = []; for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) ancestors.unshift(ancestor);
      for (const ancestor of ancestors) {
        const style = getComputedStyle(ancestor);
        if (style.backgroundImage !== 'none') { painted = true; break; }
        const layer = rgb(style.backgroundColor);
        if (layer.length >= 4 && layer[3] === 0) continue;
        if (layer.length >= 3) background = blend(layer, background);
      }
      if (painted) continue; // CSS gradients/images cannot be sampled by computedStyle.
      const foreground = rgb(getComputedStyle(element).color);
      if (foreground.length < 3) continue;
      const a = luminance(blend(foreground, background)); const b = luminance(background);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) failures.push({ text: text.slice(0, 55), ratio: +ratio.toFixed(2), tag: element.tagName, className: String(element.className).slice(0, 50) });
    }
    return failures;
  });
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [375, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 667 : 800 }, serviceWorkers: 'block', timezoneId: 'Asia/Dhaka' });
      await context.addInitScript(() => { localStorage.setItem('alusathi-lang', 'bn'); if (!localStorage.getItem('alusathi-farmer-profile-v1')) localStorage.setItem('alusathi-farmer-profile-v1', JSON.stringify({name:'Test farmer'})); sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer'); });
      await context.route('https://api.open-meteo.com/**', route => route.fulfill({ json: weather(95) }));
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-10-12T02:00:00Z'));
      await page.goto(`${base}/farmer`);
      await page.locator('.weather-current').getByText('২৩°').waitFor();
      assert.equal(await page.locator('.farmer-settings input[type=date]').inputValue(), '');
      assert.equal(await page.locator('.field-card-illustration').count(), 0, 'The field illustration is shown once, above the page content');
      assert.match(await page.locator('.weather-readings').innerText(), /৯৫/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.locator('.today-helpline').getAttribute('href'),'tel:16123');
      await page.locator('.today-record-links a[href="/farmer#photos"]').focus();
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('.today-helpline').evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'), 'Keyboard focus follows the primary action and stays visible');
      assert.doesNotMatch(await page.locator('.weather-current').innerText(), /[0-9]/, 'Weather chip uses Bangla numerals');
      assert.deepEqual(await lowContrast(page), [], 'Farmer home low-contrast text');
      await page.screenshot({ path: `test-results/field-first-${width}.png` });
      await page.locator('.today-age-editor summary').click();
      await page.locator('.planting-choices').first().getByRole('button', { name: '১–২ মাস', exact: true }).click();
      assert.match(await page.locator('.today-crop-context').innerText(), /প্রায় ১–২ মাস/);
      const rain = page.locator('.today-weather-card .today-weather-reason');
      await rain.waitFor();
      assert.equal(await page.locator('.today-task .today-weather-reason').first().innerText(), await rain.innerText());
      await page.locator('.today-record-links a[href="/farmer#photos"]').click();
      await page.locator('#scan .camera-stage').waitFor();
      assert.equal(await page.locator('.farmer-today').isVisible(), false);
      const photosTop = await page.locator('#scan').evaluate(el => el.getBoundingClientRect().top);
      const headerBottom = await page.locator('.farmer-header').evaluate(el => el.getBoundingClientRect().bottom);
      assert.ok(photosTop >= headerBottom, 'Photos section clears sticky header');
      assert.deepEqual(await lowContrast(page), [], 'Photo section low-contrast text');
      await page.locator(width === 375 ? '.farmer-bottom-tabs a[href="/farmer#diary"]' : '.farmer-tabs a[href="/farmer#diary"]').click();
      await page.locator('#diary').waitFor();
      assert.ok(await page.locator('.notebook-empty').evaluate(el => el.scrollHeight <= el.clientHeight && el.getBoundingClientRect().height < innerHeight / 2));
      assert.ok(await page.locator('#diary').evaluate(el => el.getBoundingClientRect().top) >= headerBottom);
      assert.deepEqual(await lowContrast(page), [], 'Diary low-contrast text');
      await page.screenshot({ path: `test-results/field-diary-${width}.png` });
      await page.locator(width === 375 ? '.farmer-bottom-tabs a[href="/farmer#photos"]' : '.farmer-tabs a[href="/farmer#photos"]').click();
      await page.locator('.leaf-check-details > summary').click();
      await page.locator('#leaf-scan input[type=file]').setInputFiles(path.resolve('public/life-cycle/growth-foliage.png'));
      await page.locator('#leaf-scan').getByRole('button',{name:'ছবি যোগ করুন'}).click();
      await page.locator('.symptom-check fieldset').first().waitFor();
      assert.equal(await page.locator('.symptom-check fieldset').count(), 4);
      assert.deepEqual(await lowContrast(page), [], 'Photo questions low-contrast text');
      await page.screenshot({ path: `test-results/field-photos-${width}.png`, fullPage: true });
      await page.goto(base+'/farmer#diary');
      await page.getByRole('button',{name:'হিসাব করুন',exact:true}).click();
      const calculator = page.locator('.notebook-calculator');
      assert.equal(await calculator.locator('input[inputmode=decimal]').count(),2);
      assert.doesNotMatch(await calculator.innerText(), /[0-9]/);
      assert.deepEqual(await lowContrast(page), [], 'Calculator low-contrast text');
      await page.keyboard.press('Escape');
      await page.goto(base+'/selling-preparation');
      await page.locator('.selling-shell').waitFor();
      assert.equal(await page.locator('.selling-next a').getAttribute('href'),'/farmer#market');
      assert.deepEqual(await lowContrast(page), [], 'Selling page low-contrast text');
      await page.screenshot({ path: `test-results/field-selling-${width}.png`, fullPage: true });
      await context.close();
    }
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => { localStorage.setItem('alusathi-lang', 'bn'); if (!localStorage.getItem('alusathi-farmer-profile-v1')) localStorage.setItem('alusathi-farmer-profile-v1', JSON.stringify({name:'Test farmer'})); sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer'); localStorage.setItem('alusathi-planting-age', '30to60'); localStorage.setItem('alusathi-planting-age-recorded', '2026-10-12'); });
    await context.route('https://api.open-meteo.com/**', route => route.fulfill({ json: weather(50) }));
    const page = await context.newPage(); await page.clock.setFixedTime(new Date('2026-10-12T02:00:00Z')); await page.goto(`${base}/farmer`);
    await page.locator('.weather-current').getByText('২৩°').waitFor();
    assert.equal(await page.locator('.today-weather-reason').count(), 0, 'No alert under low weather risk');
    assert.match(await page.locator('.today-crop-context').innerText(), /১–২ মাস/);
    await context.close();
    console.log('Farmer field-first layout, conditional alerts, numerals, contrast, calculator inputs and selling navigation passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
