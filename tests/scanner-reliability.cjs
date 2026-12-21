const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
const fixture = 'tests/fixtures/potato-diamant.jpg';
(async () => {
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || undefined});
  const failures = [];
  async function check(name, run, models = {}) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer');
      localStorage.setItem('alusathi-lang', 'en');
    });
    for (const [module, body] of Object.entries({
      'potato-object-model': 'export async function prepareDetector(){} export async function detectPotato(){return {decision:"accepted"}}',
      'tuber-offline-model': 'export async function scanPotatoTuberOffline(){return {label:"healthy",defectScore:.1}}',
      'variety-offline-model': 'export async function scanPotatoVarietyOffline(){return null}', ...models,
    })) if(body) await context.route(new RegExp('/src/lib/' + module + '\\.ts(?:\\?|$)'), r => r.fulfill({ contentType: 'text/javascript', body }));
    await context.route('**/api/today-ai?capability=photo', route => route.fulfill({json:{photoAvailable:true}}));
    await context.route('**/api/today-ai', route => route.fulfill({json:{mode:'offline'}}));
    try {
      const page = await context.newPage(); page.setDefaultTimeout(10000);
      await page.goto(base + '/farmer#photos', { waitUntil: 'domcontentloaded', timeout: 60000 });
      const scan = page.locator('.potato-scan'); await scan.waitFor();
      const input = scan.locator('input[type=file]:not([capture])');
      await input.setInputFiles(fixture);
      await run({ page, scan, input, context, inspect: () => scan.getByRole('button', { name: 'Check photo', exact: true }).click() });
      console.log('PASS:', name);
    } catch (e) { failures.push(name); console.error('FAIL:', name, e.message.split('\n')[0]); }
    finally { await context.close(); }
  }
  try {
    await check('conflicting marks survive device-only recheck and reload', async ({page,scan,inspect,input}) => {
      const rows = () => page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').filter(r=>r.category==='photo'));
      await inspect();
      await scan.getByText('Potato detected',{exact:true}).waitFor();
      await scan.getByText('Online check unavailable.').waitFor();
      const [first] = await rows();
      assert.equal(first.advice,'healthy');
      let calls=0;
      await page.route('**/api/today-ai', route=>{
        calls++;
        return route.fulfill({json:{mode:'ai',choice:'potato',variety:'asterix',damage:'marks'}});
      });
      for(let i=0;i<2;i++){
        await input.setInputFiles(fixture);
        await inspect();
        await scan.getByText(/Uncertain result/).waitFor();
      }
      assert.equal(calls,1);
      await page.reload();
      await scan.waitFor();
      await page.context().setOffline(true);
      await input.setInputFiles(fixture);
      await inspect();
      await scan.getByText(/Uncertain result/).waitFor();
      const records=await rows();
      assert.deepEqual(records.map(r=>r.id),[first.id]);
      assert.equal(records[0].advice,'observe');
      assert.equal(records[0].assessments[1].cloud.damage,'marks');
      assert.equal(records[0].assessments[1].condition,'healthy');
    });
    await check('replacing a photo discards the delayed review', async ({page,scan,inspect,input}) => {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await page.route('**/api/today-ai', async route => {
        await gate;
        await route.fulfill({json:{mode:'ai',choice:'potato',variety:'asterix',damage:'marks'}}).catch(()=>{});
      });
      const started = page.waitForRequest('**/api/today-ai');
      await inspect();
      await started;
      await input.setInputFiles('tests/fixtures/potato-diamant-side.jpg');
      release();
      await page.context().setOffline(true);
      await inspect();
      await scan.getByText('Potato detected',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('alusathi-field-actions-v1')).some(r=>r.advice==='observe')),false);
    });
    const rejected = { 'potato-object-model': 'export async function prepareDetector(){} export async function detectPotato(){return {decision:"rejected"}}' };
    await check('a false cloud positive cannot override device rejection', async ({ page, scan, inspect }) => {
      let calls = 0;
      await page.route('**/api/today-ai', route => {
        calls++;
        const payload = route.request().postDataJSON();
        assert.deepEqual(Object.keys(payload).sort(), ['data','review']);
        assert.match(payload.data, /^data:image\/jpeg;base64,/);
        return route.fulfill({json:{ mode:'ai', choice:'potato', variety:'asterix', damage:'clear' }});
      });
      await inspect();
      await scan.getByText(/Uncertain result/).waitFor();
      const record = await page.evaluate(()=>JSON.parse(localStorage.getItem('alusathi-field-actions-v1')).find(r=>r.category==='photo'));
      assert.equal(record.status,'Uncertain');
      assert.equal(record.tuberModelResult,undefined);
      assert.equal(record.assessments[0].device,'rejected');
      assert.equal(calls,1);
    }, rejected);
    for (const [name, model, choice] of [
      ['unavailable device cannot confirm a cloud potato', 'throw new Error("unavailable")', 'potato'],
      ['cloud rejection cannot leave a healthy verdict', 'return {decision:"accepted"}', 'other'],
    ]) await check(name, async ({page,scan,inspect}) => {
      await page.route('**/api/today-ai', route=>route.fulfill({json:{mode:'ai',choice,variety:'unknown',damage:'clear'}}));
      await inspect();
      await scan.getByText(/Uncertain result/).waitFor();
      const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('alusathi-field-actions-v1')));
      assert(!saved.some(r=>r.advice==='healthy' || r.tuberModelResult==='healthy'));
    }, {'potato-object-model':'export async function prepareDetector(){} export async function detectPotato(){'+model+'}'});
    await check('real apple versus simulated cloud potato', async ({page,scan,inspect,input}) => {
      await input.setInputFiles('tests/fixtures/not-potato-apple.jpg');
      await inspect();
      await scan.getByText(/No potato detected/).waitFor({timeout:60000});
      await page.route('**/api/today-ai', route=>route.fulfill({json:{mode:'ai',choice:'potato',variety:'unknown',damage:'clear'}}));
      await inspect();
      await scan.getByText(/Uncertain result/).waitFor();
      assert.equal(await scan.getByText(/checked on this device/).count(),0);
      const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('alusathi-field-actions-v1')));
      assert(!saved.some(r=>r.advice==='healthy'));
    }, {'potato-object-model':null});
    await check('unconfigured provider receives no image', async ({ page, scan, inspect }) => {
      await page.route('**/api/today-ai?capability=photo', r=>r.fulfill({json:{photoAvailable:false}}));
      let sent=0;
      page.on('request', r=>{if(r.headers()['x-photo-review']) sent++});
      await inspect();
      await scan.getByText('Online check unavailable.').waitFor();
      assert.equal(sent,0);
    }, rejected);
    await check('device-only rejection sends no photo', async ({ page, scan, inspect }) => {
      let calls = 0;
      page.on('request', r => { if (r.url().endsWith('/api/today-ai')) calls++; });
      assert.equal(await scan.getByRole('checkbox').count(),0);
      const notice=scan.getByText(/resized photo to Groq AI/);
      assert.equal(await notice.isVisible(),false);
      await scan.getByText('Online check and privacy').click();
      await notice.waitFor();
      await page.context().setOffline(true);
      await inspect();
      await scan.getByText(/No potato detected/).waitFor();
      assert.equal(calls,0);
    }, rejected);
    for (const [label,name] of Object.entries({lal_pakri:'Lal Pakri',diamant:'Diamant',asterix:'Asterix',hagrai:'Hagrai'})) {
      await check(name+' requires distinct photos', async ({page,scan,inspect,input}) => {
        if (label==='hagrai') await page.route('**/api/today-ai',r=>r.fulfill({json:{mode:'ai',choice:'potato',variety:label,damage:'clear'}}));
        else await page.context().setOffline(true);
        await inspect();
        await scan.getByText(/Show the other side/).waitFor();
        await scan.getByText('Add another angle').click();
        await input.setInputFiles(fixture);
        await inspect();
        await scan.getByText(/Show the other side/).waitFor();
        assert.equal(await scan.getByText(name).count(),0);
        await scan.getByText('Add another angle').click();
        await input.setInputFiles('tests/fixtures/potato-diamant-side.jpg');
        await inspect();
        await scan.locator('.tuber-result strong').filter({hasText:name}).waitFor();
        assert.equal(await scan.locator('.tuber-result strong').filter({hasText:'Closest photo match'}).count(),0);
      }, label==='hagrai' ? {} : { 'variety-offline-model': `export async function scanPotatoVarietyOffline(){return {label:"${label}",score:.99}}` });
    }
    await check('conflicting varieties never force a name', async ({page,scan,inspect,input}) => {
      await page.context().setOffline(true);
      await inspect();
      await scan.getByText('Add another angle').click();
      await input.setInputFiles('tests/fixtures/potato-diamant-side.jpg');
      await inspect();
      await scan.getByText(/Show the other side/).waitFor();
      assert.equal(await scan.getByText(/Closest photo match|Possible variety/).count(),0);
      const entries=await page.evaluate(()=>JSON.parse(localStorage.getItem('alusathi-field-actions-v1')));
      assert(entries.every(r=>!r.variety));
    }, { 'variety-offline-model': 'export async function scanPotatoVarietyOffline(file){return {label:file.name.includes("side")?"asterix":"diamant",score:.99}}' });
    await check('condition completes when optional variety stalls', async ({ scan, inspect }) => {
      await inspect(); await scan.getByText(/Potato detected/).waitFor({timeout:60000});
      await scan.getByText('Variety check is unavailable. The surface result is still shown.', { exact: true }).waitFor();
    }, { 'variety-offline-model': 'export async function scanPotatoVarietyOffline(){return new Promise(()=>{})}' });
    await check('condition-model failure has an actionable, distinct error', async ({ scan, inspect }) => {
      await inspect(); await scan.getByText('The surface-check model could not run. Check your connection and retry.', { exact: true }).waitFor();
      assert.equal(await scan.getByText('How long since harvest?', { exact: true }).count(), 0);
    }, { 'tuber-offline-model': 'export async function scanPotatoTuberOffline(){throw new Error("model_load_failed")}' });
    await check('leaf fallback keeps the first unconfirmed photo', async ({ scan, inspect }) => {
      await inspect(); await scan.getByRole('button', { name: 'Continue with leaf questions', exact: true }).waitFor();
    }, { 'potato-object-model': 'export async function prepareDetector(){} export async function detectPotato(){return {decision:"uncertain"}}' });
    await check('dark photo gets capture guidance instead of a model verdict', async ({ page, scan, input, inspect }) => {
      const data = await page.evaluate(() => { const c = document.createElement('canvas'); c.width=c.height=256; return c.toDataURL('image/png').split(',')[1]; });
      await input.setInputFiles({ name: 'dark.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
      await inspect(); await scan.getByText('The photo is too dark. Retake it in daylight without a shadow over the potato.', { exact: true }).waitFor();
    });
    await check('failed saving preserves the valid surface result', async ({ page, scan, inspect }) => {
      await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function(k,v) { if(k==='alusathi-field-actions-v1') throw new DOMException('Full','QuotaExceededError'); return original.call(this,k,v); }; });
      await inspect(); await scan.getByText(/Potato detected/).waitFor();
      await scan.getByText('The result is shown, but could not be saved. Free some device storage and check again.', { exact: true }).waitFor();
      assert.equal(await scan.getByText('The photo could not be checked. Please try again.', { exact: true }).count(), 0);
    });
    await check('separate rear-camera and gallery controls fit a small phone', async ({ page, scan }) => {
      assert.equal(await scan.locator('.camera-stage input[type=file]:not([capture])').count(), 1);
      await scan.getByRole('button', { name: 'Take photo', exact: true }).waitFor();
      await page.setViewportSize({ width: 320, height: 800 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    });
  } finally { await browser.close(); }
  assert.deepEqual(failures, [], 'Scanner reliability regressions');
})().catch(e => { console.error(e.message); process.exitCode = 1; });
