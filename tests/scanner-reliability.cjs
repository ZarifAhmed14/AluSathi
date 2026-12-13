const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
const fixture = 'tests/fixtures/potato-diamant.jpg';
(async () => {
  const browser = await chromium.launch();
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
    })) await context.route(new RegExp('/src/lib/' + module + '\\.ts(?:\\?|$)'), r => r.fulfill({ contentType: 'text/javascript', body }));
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
    await check('local result precedes Groq and duplicate photo reuses review and entry', async ({page,scan,inspect,input}) => {
      const rows = () => page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').filter(r=>r.category==='photo'));
      let calls = 0, release;
      const gate = new Promise(resolve => { release = resolve; });
      await page.route('**/api/today-ai', async route => {
        calls++;
        await gate;
        await route.fulfill({json:{mode:'ai', choice:'potato', variety:'asterix', damage:'marks'}});
      });
      await inspect();
      await scan.getByText('Checking with Groq AI…').waitFor();
      await scan.getByText('Potato detected',{exact:true}).waitFor();
      const [first] = await rows();
      assert.equal(first.advice, 'healthy');
      release();
      await scan.getByText(/Possible variety: Asterix/).waitFor();
      assert.equal((await rows())[0].advice,'observe');
      await input.setInputFiles(fixture);
      await inspect();
      await scan.getByText(/Possible variety: Asterix/).waitFor();
      assert.deepEqual((await rows()).map(r=>r.id),[first.id]);
      assert.equal(calls,1);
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
      await scan.getByRole('checkbox',{name:/Groq/}).uncheck();
      await inspect();
      await scan.getByText('Potato detected',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('alusathi-field-actions-v1')).some(r=>r.advice==='observe')),false);
    });
    const rejected = { 'potato-object-model': 'export async function prepareDetector(){} export async function detectPotato(){return {decision:"rejected"}}' };
    await check('Groq recovery saves marks for Today', async ({ page, scan, inspect }) => {
      let calls = 0;
      await page.route('**/api/today-ai', route => {
        calls++;
        const payload = route.request().postDataJSON();
        assert.deepEqual(Object.keys(payload).sort(), ['data','review']);
        assert.match(payload.data, /^data:image\/jpeg;base64,/);
        return route.fulfill({json:{ mode:'ai', choice:'potato', variety:'asterix', damage:'marks' }});
      });
      await inspect();
      await scan.getByText(/Possible variety: Asterix/).waitFor();
      await scan.getByRole('link', { name: /See details in today/ }).click();
      await page.locator('[data-photo-action="separate_spotted"]').waitFor();
      assert.equal(calls,1);
    }, rejected);
    await check('device-only rejection sends no photo', async ({ page, scan, inspect }) => {
      let calls = 0;
      page.on('request', r => { if (r.url().endsWith('/api/today-ai')) calls++; });
      await scan.getByRole('checkbox', {name:/Groq/}).uncheck();
      await inspect();
      await scan.getByText(/No potato detected/).waitFor();
      assert.equal(calls,0);
    }, rejected);
    await check('condition completes when optional variety stalls', async ({ scan, inspect }) => {
      await inspect(); await scan.getByText(/The photo was checked on this device/).waitFor({timeout:60000});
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
      await inspect(); await scan.getByText(/The photo was checked on this device/).waitFor();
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
