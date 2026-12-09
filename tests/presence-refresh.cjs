const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const root = '.ml-data/presence-refresh';
  const manifest = JSON.parse(fs.readFileSync(`${root}/manifest.json`, 'utf8'));
  const trained = new Set(manifest.filter(row => row.split === 'train').map(row => row.sha256_pixels));
  assert(manifest.every(row => row.split !== 'test' || row.sha256_pixels && !trained.has(row.sha256_pixels)), 'Test photos must not duplicate training pixels');
  const rows = [];
  for (const source of ['bogura', 'potatocare', 'banglaveg', 'fruits360']) {
    for (const label of [0, 1]) {
      const group = manifest.filter(row => row.source === source && row.label === label && row.split === 'test').sort((a, b) => a.source_id.localeCompare(b.source_id));
      const count = Math.min(120, group.length);
      for (let index = 0; index < count; index++) rows.push(group[Math.floor(index * group.length / count)]);
    }
  }
  assert(rows.some(row => row.label === 0) && rows.some(row => row.label === 1));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
    await page.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
      localStorage.setItem('alusathi-lang', 'en');
    });
    if (process.env.CANDIDATE_MODEL) await page.route(/\/models\/potato_presence\.onnx(?:\?|$)/, route => route.fulfill({ path: path.resolve(process.env.CANDIDATE_MODEL), contentType: 'application/octet-stream' }));
    await page.goto(`${process.env.BASE_URL || 'http://127.0.0.1:4176'}/farmer#photos`);
    const samples = rows.map(row => ({ source: row.source, id: row.source_id, category: row.category, label: row.label, data: fs.readFileSync(row.file).toString('base64') }));
    const readings = await page.evaluate(async samples => {
      const { potatoPresenceScore } = await import('/src/lib/potato-presence-model.ts');
      const results = [];
      for (const { data, ...sample } of samples) {
        const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0));
        try { results.push({ ...sample, score: await potatoPresenceScore(new File([bytes], 'photo.jpg', { type: 'image/jpeg' })) }); }
        catch (error) {
          if (error.code !== 'photo_dimensions') throw error;
          results.push({ ...sample, score: null, rejectedInput: 'image_dimensions' });
        }
      }
      return results;
    }, samples);
    const valid = readings.filter(row => row.score !== null);
    const positives = valid.filter(row => row.label === 1), negatives = valid.filter(row => row.label === 0);
    const summary = { photos: readings.length, evaluated: valid.length, rejectedInputs: readings.length - valid.length, acceptedPotatoes: positives.filter(row => row.score >= .95).length, potatoes: positives.length,
      acceptedOtherObjects: negatives.filter(row => row.score >= .95).length, otherObjects: negatives.length };
    fs.writeFileSync('test-results/presence-refresh-browser.json', JSON.stringify({ summary, readings }, null, 2));
    console.log(summary);
    for (const [name, matches] of [['healthy', row => /healthy|^Potato$/i.test(row.category)], ['damaged', row => row.label === 1 && /rot|scab|scurf/i.test(row.category)]]) {
      const group = valid.filter(matches); console.log({ group: name, tested: group.length, recognized: group.filter(row => row.score >= .95).length });
    }
    for (const source of new Set(readings.map(row => row.source))) {
      const group = valid.filter(row => row.source === source);
      console.log({ source, potatoes: group.filter(row => row.label === 1).length, acceptedPotatoes: group.filter(row => row.label === 1 && row.score >= .95).length, otherObjects: group.filter(row => row.label === 0).length, acceptedOtherObjects: group.filter(row => row.label === 0 && row.score >= .95).length });
    }
    assert.equal(summary.acceptedOtherObjects, 0, 'Unrelated held-out vegetables must not receive potato results');
    assert(summary.acceptedPotatoes / summary.potatoes >= .9, 'Held-out potatoes must be recognized in browser');
    const scanner = page.locator('.potato-scan');
    const input = scanner.locator('input[type=file]:not([capture])');
    for (const file of ['potato-diamant.jpg', 'potato-diamant-side.jpg']) {
      await input.setInputFiles(path.join(__dirname, 'fixtures', file));
      await scanner.getByRole('button', { name: 'Check photo', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('.potato-scan button .animate-spin'), null, { timeout: 90000 });
      assert((await scanner.innerText()).includes('The photo was checked on this device'), `Real close-up failed: ${file}`);
    }
    await input.setInputFiles(path.join(__dirname, 'fixtures/not-potato-orange.jpg'));
    await scanner.getByRole('button', { name: 'Check photo', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.potato-scan button .animate-spin'), null, { timeout: 90000 });
    const text = await scanner.innerText();
    assert(!text.includes('The photo was checked on this device') && !text.includes('Closest photo match'), 'Orange must not get potato analysis');
    console.log('Browser inference, genuine uploads and unrelated-object handling passed. Model:', process.env.CANDIDATE_MODEL || 'current public model');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
