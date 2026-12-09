const fs = require('node:fs');
const { chromium } = require('playwright');
(async () => {
  const manifest = JSON.parse(fs.readFileSync('.ml-data/presence-refresh/manifest.json', 'utf8'));
  const trainingPixels = new Set(manifest.filter(row => row.split === 'train').map(row => row.sha256_pixels));
  const samples = [];
  for (const [category, matches, limit] of [
    ['no-source-defect', row => row.label === 1 && /healthy|^Potato$/i.test(row.category), 32],
    ['source-defect', row => row.label === 1 && /rot|scab|scurf/i.test(row.category), 32],
    ['unrelated', row => row.label === 0, 20],
  ]) {
    const group = manifest.filter(row => row.split === 'test' && matches(row)).sort((a,b) => a.source_id.localeCompare(b.source_id));
    for (let i=0; i<Math.min(limit,group.length); i++) {
      const row = group[Math.floor(i*group.length/Math.min(limit,group.length))];
      if (trainingPixels.has(row.sha256_pixels)) throw Error('Training pixels in test sample');
      samples.push({ category, source: row.source, id: row.source_id, data: fs.readFileSync(row.file).toString('base64') });
    }
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:4176')+'/auth', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const readings = await page.evaluate(async samples => {
      const { checkPhotoQuality, modelCheck, SCAN_MODEL_VERSIONS } = await import('/src/lib/photo-check.ts');
      const { potatoPresenceScore, POTATO_MATCH_SCORE } = await import('/src/lib/potato-presence-model.ts');
      const { scanPotatoTuberOffline } = await import('/src/lib/tuber-offline-model.ts');
      const readings = [];
      for (const {data,...row} of samples) {
        const start = performance.now(), result = {...row};
        try {
          const file = new File([Uint8Array.from(atob(data), x=>x.charCodeAt(0))], 'photo.jpg', {type:'image/jpeg'});
          await checkPhotoQuality(file);
          result.presence = await modelCheck('presence', potatoPresenceScore(file));
          if (result.presence >= POTATO_MATCH_SCORE) result.condition = await modelCheck('condition', scanPotatoTuberOffline(file));
          else result.abstention = 'presence_unconfirmed';
        } catch(error) { result.abstention = error.code || 'unexpected_error'; }
        result.elapsedMs = Math.round(performance.now()-start); readings.push(result);
      }
      return { versions: SCAN_MODEL_VERSIONS, readings };
    }, samples);
    const rows = readings.readings, decisions = rows.filter(row => row.condition && row.condition.label !== 'uncertain');
    const labelled = decisions.filter(row => row.category !== 'unrelated');
    const elapsed = rows.map(row=>row.elapsedMs).sort((a,b)=>a-b);
    const summary = {
      photos:rows.length, surfaceDecisions:labelled.length,
      abstentions:rows.filter(row=>row.abstention || row.condition?.label==='uncertain').length,
      sourceLabelAgreement:labelled.filter(row=>(row.condition.label==='defective')===(row.category==='source-defect')).length,
      sourceDefectsReportedClear:labelled.filter(row=>row.category==='source-defect' && row.condition.label==='healthy').length,
      sourceClearReportedDefective:labelled.filter(row=>row.category==='no-source-defect' && row.condition.label==='defective').length,
      unrelatedAccepted:rows.filter(row=>row.category==='unrelated' && row.condition).length,
      p50Ms:elapsed[Math.floor(elapsed.length*.5)], p95Ms:elapsed[Math.floor(elapsed.length*.95)],
    };
    fs.mkdirSync('test-results',{recursive:true});
    fs.writeFileSync('test-results/tuber-screening-benchmark.json',JSON.stringify({
      scope:'Public source-labelled screening benchmark, not expert-reviewed field accuracy. Physical specimen independence is unknown.',
      ...readings, summary,
    },null,2));
    console.log(summary);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
