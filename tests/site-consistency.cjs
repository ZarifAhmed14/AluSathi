const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const live = process.env.LIVE_URL || 'https://alusathi-fieldwatch.vercel.app';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
(async () => {
  const files = ['index.html', 'mobile-runtime.js', 'mobile.css', 'marketplace/buyer.html', 'marketplace/app.js', 'marketplace/market.mjs', 'marketplace/buyer-personal.mjs', 'marketplace/worker-update.js', 'alusathi-photo-banner-v2-fast.webp', 'banners/farmer-season-breeze/banner-still-fast.webp', 'marketplace/banners/buyer-market-living-v1/banner-still-fast.webp'];
  // Independent builds embed different build timestamps and entry filenames.
  // Compare source fingerprints, exact public assets, and working route scripts instead.
  files.splice(files.indexOf('index.html'), 1);
  const localBuild = JSON.parse(fs.readFileSync('dist/build-info.json'));
  const liveBuildResponse = await fetch(`${live}/build-info.json`, { signal: AbortSignal.timeout(30000) });
  assert(liveBuildResponse.ok, 'Live build metadata unavailable');
  const liveBuild = await liveBuildResponse.json();
  for (const key of ['source', 'server', 'accountsEnabled']) assert.equal(liveBuild[key], localBuild[key], `Build mismatch: ${key}`);
  const assets = [];
  files.push('models/potato_presence.onnx', 'models/alusathi_tuber_binary.onnx', 'models/potato_variety_pair.onnx', 'models/potato_variety_pair.json', 'ort-wasm-simd-threaded.wasm');
  files.push('models/potato_leaf.onnx', 'models/potato_leaf.json', 'models/potato_variety.onnx', 'models/potato_variety.json');
  for (const file of files) {
    const response = await fetch(`${live}/${file}`, { signal: AbortSignal.timeout(30000) });
    const bytes = Buffer.from(await response.arrayBuffer());
    const localFile = path.resolve('dist', file);
    assets.push({ file, status: response.status, type: response.headers.get('content-type'), bytes: bytes.length, same: response.ok && fs.existsSync(localFile) && hash(bytes) === hash(fs.readFileSync(localFile)) });
  }
  const routes = [];
  for (const route of ['/', '/farmer', '/signup', '/account', '/selling-preparation', '/selling-preparation/details', '/cold-storage', '/marketplace/buyer.html']) {
    const response = await fetch(live + route, { signal: AbortSignal.timeout(30000) });
    assert.equal(new URL(response.url).origin, new URL(live).origin, `Route redirected outside the website: ${route}`);
    const html = await response.text();
    const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)/g)].map(match => match[1]);
    const broken = [];
    for (const script of scripts) {
      const resource = await fetch(new URL(script, live + route), { signal: AbortSignal.timeout(30000) });
      if (!resource.ok || !/javascript/.test(resource.headers.get('content-type') || '')) broken.push(script);
    }
    routes.push({ route, status: response.status, brokenScripts: broken });
  }
  const result = { checkedAt: new Date().toISOString(), live, localBuild, liveBuild, assets, routes };
  fs.mkdirSync('test-results/reliability', { recursive: true });
  fs.writeFileSync('test-results/reliability/live-consistency.json', JSON.stringify(result, null, 2));
  console.table(assets.map(({ file, status, same }) => ({ file, status, same })));
  console.table(routes.map(({ route, status, brokenScripts }) => ({ route, status, brokenScripts: brokenScripts.length })));
  assert(routes.every(row => row.status === 200 && !row.brokenScripts.length), 'Broken live route or script');
  if (process.env.REQUIRE_MATCH === '1') assert(assets.every(row => row.same), 'Live build differs from local production build');
})().catch(error => { console.error(error); process.exitCode = 1; });
