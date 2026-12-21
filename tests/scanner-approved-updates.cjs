const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const base = process.env.BASE_URL || 'http://127.0.0.1:8080';
const fixture = path.resolve('tests/fixtures/potato-diamant.jpg');

(async () => {
  const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge'});
  const errors = [];
  try {
    for (const width of [1440, 390]) for (const lang of ['en', 'bn']) {
      const context = await browser.newContext({viewport: {width, height: 900}, serviceWorkers: 'block'});
      await context.addInitScript(lang => {
        sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer');
        localStorage.setItem('alusathi-lang', lang);
      }, lang);
      await context.route('**/api/today-ai**', route => route.fulfill({json:{photoAvailable:false}}));
      // Controlled outputs isolate UI decisions; real ONNX replay follows below.
      await context.route('**/src/lib/potato-object-model.ts*', route => route.fulfill({contentType: 'text/javascript', body: `export async function prepareDetector(){} export async function detectPotato(){return {decision:'accepted'};}`}));
      await context.route('**/src/lib/tuber-offline-model.ts*', route => route.fulfill({contentType: 'text/javascript', body: `export async function scanPotatoTuberOffline(){return {label:'healthy',defectScore:.1};}`}));
      const unavailable = width === 390 && lang === 'en';
      await context.route('**/src/lib/variety-offline-model.ts*', route => route.fulfill({contentType: 'text/javascript', body: `export async function scanPotatoVarietyOffline(){return ${unavailable ? 'null' : "{label:'diamant',score:.55}"};}`}));
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base + '/farmer#photos', {waitUntil:'domcontentloaded',timeout:90000});
      const scanner = page.locator('.potato-scan');
      await scanner.locator('input[type=file]').setInputFiles(fixture);
      await scanner.getByRole('button', {name: lang === 'bn' ? 'ছবি পরীক্ষা করুন' : 'Check photo', exact:true}).click();
      await scanner.locator('.tuber-result').getByText(lang === 'bn' ? 'আলু শনাক্ত হয়েছে।' : 'Potato detected', {exact: true}).waitFor();
      const resultText = await scanner.locator('.tuber-result').innerText();
      assert.ok(!resultText.includes('Diamant'));
      assert.doesNotMatch(resultText, /জাত মিলিয়ে দেখতে|Show the other side|Add another angle|আরেক দিকের ছবি দিন/);
      const records = await page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1')));
      assert.equal(records[0].tuberModelResult, 'healthy');
      assert.equal(records[0].variety, undefined);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await fs.mkdir('test-results/scanner-approved', {recursive:true});
      await scanner.screenshot({path:`test-results/scanner-approved/${lang}-${width}.png`});
      console.log(`${lang} ${width}px: weak variety does not block detection/condition or become a saved variety`);
      await context.close();
    }
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base, {waitUntil:'domcontentloaded',timeout:90000});
    const result = await page.evaluate(async () => {
      const {scanPolicy, probabilities, presenceDecision, varietyDecision} = await import('/src/lib/scan-policy.ts');
      const {modelAssets, loadModel} = await import('/src/lib/model-assets.ts');
      const gate = await import('/src/lib/potato-object-model.ts');
      const leaf = await import('/src/lib/disease-leaf-offline-model.ts');
      const rows = [];
      for (const url of ['/tests/fixtures/potato-diamant.jpg', '/tests/fixtures/not-potato-orange.jpg', '/marketplace/listing-photos/potato-01.webp', '/tests/fixtures/not-potato-onion.jpg', '/tests/fixtures/not-potato-apple.jpg', '/tests/fixtures/potato-mixed-varieties.jpg']) {
        const blob = await (await fetch(url)).blob();
        const file = new File([blob], 'photo.jpg', {type:blob.type});
        const result = await gate.detectPotato(file);
        rows.push({url, ...result});
      }
      const blob = await (await fetch('/tests/fixtures/potato-diamant.jpg')).blob();
      const checked = await leaf.scanPotatoLeafOffline(new File([blob], 'photo.jpg', {type:'image/jpeg'}));
      return {rows, checked, reject:scanPolicy.presence.reject,
        conflict:varietyDecision([{label:'diamant',score:.95},{label:'asterix',score:.95}]),
        weak:varietyDecision([{label:'diamant',score:.55}]),
        assets:modelAssets, normalized:probabilities([1000,-1000],null,''),
        boundary:[presenceDecision(.001),presenceDecision(.8)], loader:typeof loadModel};
    });
    assert.equal(result.reject, .001);
    assert.deepEqual(result.boundary, ['rejected','accepted']);
    assert.equal(result.conflict.matched, null); assert.equal(result.weak.matched, null);
    assert.equal(result.weak.candidate.label, 'diamant');
    assert.equal(result.rows[0].decision, 'accepted'); assert.equal(result.rows[1].decision, 'rejected');
    assert.equal(result.rows[2].decision, 'accepted');
    assert.equal(result.rows[3].decision, 'rejected'); // Onion must not reach variety/condition.
    assert.equal(result.rows[4].decision, 'rejected'); // Apple must not reach variety/condition.
    assert.equal(result.rows[5].decision, 'accepted'); // Previously rejected real mixed potatoes.
    assert.equal(result.checked.label, 'unknown'); assert.equal(result.checked.confidence, 0);
    assert.deepEqual(result.checked.probabilities, {});
    assert.ok(result.checked.rejection_reasons.includes('field_validation_pending'));
    assert.ok(result.checked.rejection_reasons.includes('calibration_pending'));
    for (const asset of Object.values(result.assets)) assert.ok(asset.url.endsWith('?v=' + asset.sha256));
    assert.deepEqual(errors, []);
    console.log('Actual ONNX replay:', JSON.stringify(result.rows));
    console.log('Actual leaf ONNX executed; unvalidated predictions stay hidden. Versioned model assets loaded.');
    await page.close();
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo','true'); sessionStorage.setItem('alusathi-role','farmer');
      localStorage.setItem('alusathi-lang','en');
    });
    const leafPage = await context.newPage();
    leafPage.on('pageerror', error => errors.push(error.message));
    const uploads = [];
    leafPage.on('request', request => {
      if (request.method() !== 'POST') return;
      const type = request.headers()['content-type'] || '';
      const body = request.postDataBuffer();
      if (/multipart\/form-data|image\//.test(type) || /\/disease\/predict/.test(request.url()) ||
          body?.includes(Buffer.from('data:image'))) uploads.push(request.url());
    });
    await leafPage.goto(base + '/farmer#photos');
    await leafPage.locator('.leaf-check-details > summary').click();
    const leafSection = leafPage.locator('#leaf-scan');
    await leafSection.locator('input[type=file]').setInputFiles(fixture);
    await leafSection.getByRole('button', {name:'Add photo', exact:true}).click();
    const useAnyway = leafSection.getByRole('button', {name:'Use anyway', exact:true});
    await useAnyway.or(leafSection.getByText('Leaf model check complete', {exact:true})).waitFor({timeout:90000});
    if (await useAnyway.isVisible()) await useAnyway.click();
    await leafSection.getByText('Leaf model check complete', {exact:true}).waitFor({timeout:90000});
    assert.ok((await leafSection.innerText()).includes('Field validation and score calibration are pending'));
    assert.deepEqual(uploads, []);
    console.log('Leaf UI runs actual inference locally and preserves the validation block; no photo upload.');
    await context.close();
    const tampered = await browser.newContext();
    await tampered.route('**/models/*.onnx*', route => route.fulfill({body:Buffer.from('wrong model')}));
    const tamperPage = await tampered.newPage();
    await tamperPage.goto(base);
    for (const model of ['potato_presence.onnx', 'potato_object_clip.onnx']) {
      const rejected = await tamperPage.evaluate(async model => {
        const {loadModel} = await import('/src/lib/model-assets.ts');
        try { await loadModel(model); return false; }
        catch (error) { return error.message.includes('version does not match'); }
      }, model);
      assert.equal(rejected, true, model);
    }
    console.log('Wrong legacy/object model bytes rejected before inference.');
    await tampered.close();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode=1;});
