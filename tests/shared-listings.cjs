const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4192';
(async () => {
  const browser = await chromium.launch();
  try {
    const farmer = await browser.newContext({serviceWorkers:'block'});
    await farmer.addInitScript(() => {
      localStorage.setItem('alusathi-lang','en'); sessionStorage.setItem('alusathi-demo','true'); sessionStorage.setItem('alusathi-role','farmer');
      localStorage.setItem('alusathi-farmer-profile-v1',JSON.stringify({name:'Integration farmer',district:'Bogura',phone:'01712345678',contactSharingEnabled:false}));
    });
    const page = await farmer.newPage();
    await page.goto(base+'/farmer#market'); await page.locator('.fm-form').waitFor();
    await page.locator('.fm-form select[name=variety]').selectOption('Diamant'); await page.locator('[name=quantityKg]').fill('319'); await page.locator('[name=askingPriceKg]').fill('23');
    await page.locator('.fm-upload input[type=file]').setInputFiles(require('node:path').resolve('public/marketplace/listing-photos/potato-01.webp')); await page.locator('.fm-photo-strip img').waitFor();
    let lostReply = false;
    await page.route('**/api/public-listings/*',async route => {
      if (route.request().method() === 'PUT' && !lostReply) {
        lostReply = true; const result = await route.fetch(); assert.equal(result.status(),200); await route.abort('failed');
      } else await route.continue();
    });
    await page.getByRole('button',{name:'List for sale',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'has not reached buyers'}).waitFor();
    const id = await page.evaluate(()=>JSON.parse(localStorage.getItem('alusathi-marketplace-pilot-v1')).listings.find(l=>l.quantityKg===319).id);
    await page.reload(); await page.locator('.fm-form').waitFor();
    await page.getByRole('button',{name:'List for sale',exact:true}).click(); await page.locator('.fm-success').waitFor();
    const response = await farmer.request.get(base+'/api/public-listings/'+id);
    assert.equal(response.status(),200); const publicLot = await response.json();
    assert.equal(publicLot.phone,''); assert.equal(publicLot.whatsapp,''); assert.equal(publicLot.owner_hash,undefined);
    const all = await (await farmer.request.get(base+'/api/public-listings')).json();
    assert.equal(all.filter(l=>l.id===id).length,1,'Lost response retry must not duplicate');
    assert.equal(await page.evaluate(id=>JSON.parse(localStorage.getItem('alusathi-marketplace-pilot-v1')).listings.filter(l=>l.id===id).length,id),1);
    const cookies=await farmer.cookies(base+'/api/public-listings');
    const owner=cookies.find(c=>c.name==='alusathi_market_owner'); assert(owner.httpOnly); assert.equal(owner.sameSite,'Strict');
    const buyer=await browser.newContext({serviceWorkers:'block'}); await buyer.addInitScript(()=>localStorage.setItem('alusathi-lang','en')); const buyerPage=await buyer.newPage();
    await buyerPage.goto(base+'/marketplace/buyer.html?lot='+id+'&preview=public#buyer-detail');
    await buyerPage.locator('img[src='+JSON.stringify(publicLot.photo)+']').first().waitFor(); await buyerPage.waitForFunction(src=>Array.from(document.images).some(image=>image.getAttribute('src')===src && image.naturalWidth>0),publicLot.photo);
    assert((await buyerPage.locator('body').innerText()).includes('Integration farmer'));
    const photo=await buyer.request.get(base+publicLot.photo); assert.equal(photo.status(),200); assert.equal(photo.headers()['content-type'],'image/jpeg');
    assert.equal(await buyerPage.evaluate(id=>JSON.parse(localStorage.getItem('alusathi-marketplace-pilot-v1')||'{}').listings?.some(l=>l.id===id)||false,id),false,'Other farmers listings must not become owned local records');
    const headers={'Origin':base,'X-AluSathi-Request':'1','Content-Type':'application/json'};
    const outsider=await buyer.request.put(base+'/api/public-listings/'+id,{headers,data:{...publicLot,photos:[{src:'/marketplace/listing-photos/potato-01.webp'}]}});
    assert.equal(outsider.status(),404);
    assert.equal((await buyer.request.delete(base+'/api/public-listings/'+id,{headers})).status(),404);
    assert.equal((await farmer.request.put(base+'/api/public-listings/'+id,{headers:{...headers,Origin:'https://evil.invalid'},data:{}})).status(),403);
    assert.equal((await farmer.request.put(base+'/api/public-listings/'+id,{headers,data:{...publicLot,photos:[{src:'javascript:alert(1)'}]}})).status(),400);
    await farmer.request.delete(base+'/api/public-listings/'+id,{headers});
    await buyerPage.reload(); assert.equal((await buyer.request.get(base+'/api/public-listings/'+id)).status(),404);
    await buyer.close(); await farmer.close();
    console.log('PASS: separate browser visibility and photos, lost-reply retry/reload, one row per ID, protected ownership, contact privacy, invalid uploads and cross-origin rejection.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
