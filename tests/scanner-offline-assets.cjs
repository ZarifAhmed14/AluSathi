const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const server = await (await import('vite')).preview({preview:{host:'127.0.0.1',port:0}});
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'msedge'});
  try {
    const base = server.resolvedUrls.local[0];
    const unopened = await browser.newContext({serviceWorkers:'block', viewport:{width:390,height:844}});
    await unopened.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo','true'); sessionStorage.setItem('alusathi-role','farmer');
      localStorage.setItem('alusathi-lang','en');
    });
    const unopenedPage = await unopened.newPage();
    const scannerChunks = [];
    unopenedPage.on('request', request => {
      if (/\/assets\/TuberScan-/.test(request.url())) scannerChunks.push(request.url());
    });
    for (const [route, ready] of [['farmer','.farmer-today'],['farmer#profile','.farmer-profile-page'],['farmer#market','.fm-form']]) {
      await unopenedPage.goto(base + route);
      await unopenedPage.locator(ready).waitFor();
      assert.equal(await unopenedPage.locator('.potato-scan').count(),0);
    }
    assert.deepEqual(scannerChunks, [], 'Other farmer tabs should not request the scanner chunk');
    await unopenedPage.locator('.farmer-bottom-tabs a[href="/farmer#photos"]').click();
    await unopenedPage.locator('.potato-scan').waitFor();
    assert(scannerChunks.some(url => /\.js$/.test(url)), 'Photos should request the scanner chunk');
    await unopened.close();

    const context = await browser.newContext({viewport:{width:390,height:844}});
    await context.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo','true'); sessionStorage.setItem('alusathi-role','farmer');
      localStorage.setItem('alusathi-lang','en');
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/cache-audit.html', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Cache audit</title>'}));
    await page.goto(base + 'cache-audit.html');
    await page.evaluate(async () => {
      const old = await caches.open('ml-assets');
      await old.put('/models/potato_presence.onnx', new Response('outdated model'));
    });
    await page.goto(base + 'farmer#photos');
    await page.waitForFunction(() => navigator.serviceWorker.controller, {timeout:60000});
    await page.waitForFunction(async () => !(await caches.keys()).includes('ml-assets'));
    const scanner = page.locator('.potato-scan');
    const photo = path.resolve('tests/fixtures/potato-diamant.jpg');
    async function check() {
      await scanner.locator('input[type=file]:not([capture])').setInputFiles(photo);
      await scanner.getByRole('button',{name:'Check photo',exact:true}).click();
      await scanner.locator('.tuber-result').getByText('Potato detected',{exact:true}).waitFor({timeout:90000});
    }
    await scanner.getByText('Offline settings',{exact:true}).click();
    await scanner.getByRole('button', {name:'Download on Wi-Fi',exact:true}).waitFor();
    await check();
    const transfers = await page.evaluate(()=>performance.getEntriesByType('resource')
      .filter(r=>/\.onnx(\.packed)?\?|ort-wasm.*\.wasm/.test(r.name))
      .map(r=>({url:r.name,bytes:r.encodedBodySize})));
    assert.equal(transfers.filter(r=>r.url.includes('potato_object_clip')).length,1);
    assert.equal(transfers.filter(r=>r.url.includes('.wasm.packed')).length,1);
    assert(transfers.reduce((sum,r)=>sum+r.bytes,0)<100000000);
    console.table(transfers.map(r=>({file:new URL(r.url).pathname,bytes:r.bytes})));
    console.log('Cold scan model and WASM response bytes:',transfers.reduce((sum,r)=>sum+r.bytes,0));
    await page.waitForFunction(async () => {
      const cache = await caches.open('ml-assets-v2');
      return (await cache.keys()).length >= 5;
    });
    const urls = await page.evaluate(async () => (await (await caches.open('ml-assets-v2')).keys()).map(r=>r.url));
    assert.ok(urls.some(url=>/potato_object_clip\.onnx\.packed\?v=[a-f0-9]{64}$/.test(url)));
    assert.ok(urls.some(url=>/ort-wasm.*\.mjs\?v=[a-f0-9]{64}$/.test(url)));
    assert.ok(urls.some(url=>/ort-wasm.*\.wasm\.packed\?v=[a-f0-9]{64}$/.test(url)));
    await scanner.getByRole('button', {name:'Download on Wi-Fi',exact:true}).click();
    await scanner.getByText('Ready to scan offline', {exact:true}).waitFor({timeout:180000});
    await context.setOffline(true);
    await page.goto(base + 'farmer');
    await page.locator('.farmer-today').waitFor();
    assert.equal(await scanner.count(),0);
    await page.locator('.farmer-bottom-tabs a[href="/farmer#photos"]').click();
    if (!await scanner.getByText('Ready to scan offline',{exact:true}).isVisible()) await scanner.getByText('Offline settings',{exact:true}).click();
    await scanner.getByText('Ready to scan offline', {exact:true}).waitFor();
    await check();
    await page.locator('.farmer-bottom-tabs a[href="/farmer"]').click();
    await page.locator('.farmer-bottom-tabs a[href="/farmer#photos"]').click();
    await scanner.locator('.tuber-result').getByText('Potato detected',{exact:true}).waitFor();
    if (!await scanner.getByText('Ready to scan offline',{exact:true}).isVisible()) await scanner.getByText('Offline settings',{exact:true}).click();
    await scanner.getByText('Ready to scan offline', {exact:true}).waitFor();
    await page.evaluate(async () => {
      const cache = await caches.open('ml-assets-v2');
      const key = (await cache.keys()).find(request => request.url.includes('potato_object_clip'));
      if (!key || !await cache.delete(key)) throw new Error('Expected detector to be cached');
    });
    await page.reload();
    await scanner.getByText('Offline settings',{exact:true}).click();
    await scanner.getByRole('button', {name:'Download on Wi-Fi',exact:true}).waitFor();
    assert.equal(await scanner.getByText('Ready to scan offline', {exact:true}).count(), 0);
    assert.deepEqual(errors, []);
    console.log('Production: legacy model cache removed; hash-versioned models and runtime cached; actual inference passed after offline reload.');
    await context.close();
  } finally { await browser.close(); await new Promise(resolve=>server.httpServer.close(resolve)); }
})().catch(error=>{console.error(error);process.exitCode=1;});
