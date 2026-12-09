const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:4194';

(async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js','preview','--outDir','dist-mobile','--host','127.0.0.1','--port','4194','--strictPort'], {stdio:'ignore',windowsHide:true});
  let browser;
  try {
    for (let attempt=0;attempt<50;attempt++) {
      if (await fetch(base).then(r=>r.ok).catch(()=>false)) break;
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    browser=await chromium.launch();
    const context=await browser.newContext({serviceWorkers:'block'});
    await context.addInitScript(()=>{
      if(!localStorage.getItem('alusathi-lang')) localStorage.setItem('alusathi-lang','en');
      sessionStorage.setItem('alusathi-demo','true'); sessionStorage.setItem('alusathi-role','farmer');
    });
    await context.route('https://www.facebook.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>External destination check</h1>'}));
    const page=await context.newPage();
    const errors=[]; page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'/farmer#market'); await page.locator('.fm-form').waitFor();
    await page.locator('[name=quantityKg]').fill('275');
    const groups=page.locator('.external-buyers');
    await groups.locator('summary').click();
    assert.equal(await groups.getByRole('link').count(),6);
    for(const link of await groups.getByRole('link').all()) {
      assert.equal(await link.getAttribute('target'),'_self');
      assert((await link.getAttribute('rel')).includes('noreferrer'));
      assert.equal(new URL(await link.getAttribute('href')).hostname,'www.facebook.com');
    }
    await page.locator('.whatsapp-buyer-groups').waitFor();
    assert.equal(await page.locator('.fm-success').count(),0,'WhatsApp discovery must not require publishing');
    await groups.getByRole('button',{name:'Buying requests',exact:true}).click();
    await groups.getByRole('heading',{name:'No buying requests have been added yet',exact:true}).waitFor();
    await groups.getByRole('button',{name:'View market groups',exact:true}).click();
    assert.equal(await page.locator('[name=quantityKg]').inputValue(),'275');
    await groups.getByRole('link',{name:/Open group/}).first().click();
    await page.waitForURL('https://www.facebook.com/groups/120064833508166/');
    await page.goto(base+'/farmer#market'); await page.locator('.fm-form').waitFor();
    fs.mkdirSync('test-results/mobile-buyer-discovery',{recursive:true});
    for(const language of ['en','bn']) {
      await page.evaluate(language=>localStorage.setItem('alusathi-lang',language),language);
      await page.reload(); await page.locator('.fm-form').waitFor();
      assert((await groups.locator('summary').innerText()).includes(language==='bn'?'আরও ক্রেতা খুঁজুন':'Find more buyers'));
      await groups.locator('summary').click();
      for(const width of [320,390,768]) {
        await page.setViewportSize({width,height:900}); await page.evaluate(()=>document.fonts.ready);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${language}/${width} overflow`);
        assert.equal(await page.locator('.whatsapp-buyer-groups').count(),1);
        if(width===390) await page.screenshot({path:`test-results/mobile-buyer-discovery/${language}.png`,fullPage:true});
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: bundled mobile group discovery before publishing, external destinations, preserved drafts, empty requests, and Bangla/English 320/390/768px layouts.');
  } finally { if(browser) await browser.close();server.kill(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
