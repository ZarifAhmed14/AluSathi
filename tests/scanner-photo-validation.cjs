const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

// Supply a reviewed photo manifest: [{id,label,file,source,group}]. No external downloads or model mocks.
const manifest = process.argv[2];
if (!manifest) throw new Error('Pass a reviewed photo manifest JSON path.');
const output = path.resolve(process.env.SCANNER_REPORT_DIR || 'test-results/scanner-photo-validation');
const base = process.env.BASE_URL || 'http://127.0.0.1:8080';

(async () => {
  const photos = JSON.parse(await fs.readFile(manifest, 'utf8')).filter(row => !row.excluded && !row.error);
  assert.ok(photos.length > 0);
  await fs.mkdir(output, {recursive:true});
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'msedge'});
  const errors = [], uploads = [], rows = [];
  try {
    const context = await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
    await context.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo','true'); sessionStorage.setItem('alusathi-role','farmer');
      localStorage.setItem('alusathi-lang','en');
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
      if (request.method() === 'GET') return;
      if (/multipart\/form-data|image\//.test(request.headers()['content-type'] || '') ||
          request.postDataBuffer()?.includes(Buffer.from('data:image'))) uploads.push(request.url());
    });
    await page.goto(base + '/farmer#photos');
    for (let index = 0; index < photos.length; index++) {
      const photo = photos[index];
      const bytes = await fs.readFile(photo.file);
      const started = Date.now();
      const result = await page.evaluate(async ({b64,type}) => {
        const file = new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))], 'photo.jpg', {type});
        const {detectPotato} = await import('/src/lib/potato-object-model.ts');
        const {potatoPresenceScore} = await import('/src/lib/potato-presence-model.ts');
        const {presenceDecision} = await import('/src/lib/scan-policy.ts');
        const detection = await detectPotato(file);
        const legacyScore = await potatoPresenceScore(file);
        return {...detection, baselineScore:legacyScore, baselineDecision:presenceDecision(legacyScore)};
      }, {b64:bytes.toString('base64'),type:photo.file.endsWith('.webp')?'image/webp':'image/jpeg'});
      const row = {...photo,...result,inferenceMs:Date.now()-started};
      // Fresh scanner and records per photo, so rejected photos cannot inherit a previous success.
      await page.evaluate(() => localStorage.removeItem('alusathi-field-actions-v1'));
      await page.reload();
      const scanner = page.locator('.potato-scan');
      await scanner.locator('input[type=file]').setInputFiles(photo.file);
      await scanner.getByRole('button',{name:'Check photo',exact:true}).click();
      await scanner.locator('.tuber-result').filter({hasText:/Potato detected|No potato detected|Potato presence is unclear/}).waitFor({timeout:90000});
      row.uiText = await scanner.locator('.tuber-result').innerText();
      row.uiDecision = /Potato detected/.test(row.uiText)?'accepted':/No potato detected/.test(row.uiText)?'rejected':'uncertain';
      row.savedCount = await page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').length);
      row.overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      await scanner.screenshot({path:path.join(output,`${index}-desktop.png`)});
      rows.push(row);
      await fs.writeFile(path.join(output,'report.json'),JSON.stringify({rows,errors,uploads},null,2));
      console.log(`${photo.group || 'photos'} | ${photo.id}: ${row.baselineDecision} -> ${row.decision}; UI=${row.uiDecision}; saved=${row.savedCount}`);
      assert.equal(row.uiDecision,row.decision,photo.id);
      assert.equal(row.savedCount,row.decision==='accepted'?1:0,photo.id);
      assert.equal(row.overflow,false,photo.id);
    }
    // Actual inference again at narrow width, including the original false positives.
    await page.setViewportSize({width:390,height:844});
    for (const id of ['onion','apple','potato-patates','Red_potatoes']) {
      const row = rows.find(row=>row.id===id);
      if (!row) continue;
      await page.reload();
      const scanner = page.locator('.potato-scan');
      await scanner.locator('input[type=file]').setInputFiles(row.file);
      await scanner.getByRole('button',{name:'Check photo',exact:true}).click();
      await scanner.locator('.tuber-result').filter({hasText:/Potato detected|No potato detected|Potato presence is unclear/}).waitFor({timeout:90000});
      row.mobileText = await scanner.locator('.tuber-result').innerText();
      row.mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      assert.equal(row.mobileOverflow,false,id);
      await scanner.screenshot({path:path.join(output,`${id}-mobile.png`)});
    }
    const counts = {};
    for (const row of rows) {
      const key = `${row.group || 'photos'}/${row.label}`;
      const count = counts[key] ||= {accepted:0,rejected:0,uncertain:0,baselineAccepted:0,baselineRejected:0,baselineUncertain:0};
      count[row.decision]++;
      count[`baseline${row.baselineDecision[0].toUpperCase()+row.baselineDecision.slice(1)}`]++;
    }
    await fs.writeFile(path.join(output,'report.json'),JSON.stringify({counts,rows,errors,uploads},null,2));
    console.log(JSON.stringify(counts,null,2));
    assert.deepEqual(errors,[]);
    assert.deepEqual(uploads,[]);
    assert.equal(rows.filter(row=>row.label==='not-potato' && row.decision==='accepted').length,0,'Non-potato falsely accepted');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
