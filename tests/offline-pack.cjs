const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(() => {
      sessionStorage.setItem('alusathi-role','farmer');
      sessionStorage.setItem('alusathi-demo','true');
      localStorage.setItem('alusathi-lang','en');
    });
    await page.route('**/api/auth/**', route => route.fulfill({json:{user:null}}));
    await page.goto(new URL('/farmer#photos', process.env.BASE_URL || 'http://127.0.0.1:4175').href);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.getByText('Offline settings',{exact:true}).click();
    const prepare = page.getByRole('button',{name:'Download on Wi-Fi'});
    await prepare.click();
    await page.getByText('Ready to scan offline').waitFor({timeout:180000});
    await page.context().setOffline(true);
    await page.reload({ waitUntil:'domcontentloaded' });
    await page.getByText('Offline settings',{exact:true}).click();
    await page.getByText('Ready to scan offline').waitFor();
    for (const offline of [true, false]) {
      await page.context().setOffline(offline);
      await page.reload({ waitUntil:'domcontentloaded' });
      const scanner = page.locator('#scan');
      await scanner.locator('input[type=file]').setInputFiles(require('node:path').join(__dirname,'fixtures/potato-diamant.jpg'));
      await scanner.getByRole('button',{name:'Check photo',exact:true}).click();
      const result = scanner.locator('.tuber-result');
      await result.getByText(/Potato detected|could not run/).first().waitFor({timeout:60000});
      assert.match(await result.innerText(), /Potato detected/);
      await result.getByText('About this result').click();
      assert.match(await result.innerText(), /does not confirm a disease/i);
      const paths = await page.evaluate(async () => (await (await caches.open('ml-assets-v2')).keys()).map(r=>new URL(r.url).pathname));
      const packed = await page.evaluate(() => typeof DecompressionStream === 'function');
      for (const name of ['potato_object_clip','potato_presence','potato_variety','alusathi_tuber_binary']) {
        const suffix = packed && name === 'potato_object_clip' ? '.onnx.packed' : '.onnx';
        assert(paths.includes('/models/' + name + suffix), name);
      }
    }
    console.log('PASS: verified four cached models and actual offline screening after reload');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
