const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async()=>{
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers:'block' });
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:4176')+'/auth',{waitUntil:'domcontentloaded',timeout:60000});
    const result = await page.evaluate(async()=>{
      const { checkPhotoQuality, centreCropPhoto, decodePotatoPhoto, modelCheck, readScanDiagnostics } = await import('/src/lib/photo-check.ts');
      async function photo(width,height,color,type='image/png') {
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,width,height);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,type));return new File([blob],'photo',{type});
      }
      const codes=[];
      for(const file of [await photo(256,256,'black'),await photo(256,256,'white'),await photo(256,256,'gray'),await photo(64,64,'red'),await photo(8100,128,'red'),new File(['<svg/>'],'fake.jpg',{type:'image/jpeg'})]) {
        try {await checkPhotoQuality(file);codes.push('accepted')}catch(e){codes.push(e.code)}
      }
      const good = new File([await(await fetch('/marketplace/listing-photos/potato-01.webp')).blob()],'potato.webp',{type:'image/webp'});
      const quality=await checkPhotoQuality(good);
      const crop=await centreCropPhoto(good), square=await decodePotatoPhoto(crop);const cropSize=[square.width,square.height];square.close();
      const jpeg=await photo(256,128,'red','image/jpeg'), bytes=new Uint8Array(await jpeg.arrayBuffer());
      // EXIF orientation 6 rotates the decoded image by 90 degrees.
      const exif=new Uint8Array([255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0]);
      const oriented=new File([bytes.slice(0,2),exif,bytes.slice(2)],'rotated.jpg',{type:'image/jpeg'});
      const decoded=await decodePotatoPhoto(oriented);const orientedSize=[decoded.width,decoded.height];decoded.close();
      let timeout;try{await modelCheck('condition',new Promise(()=>{}),20)}catch(e){timeout={code:e.code,stage:e.stage}}
      for(let i=0;i<25;i++) await modelCheck('presence',Promise.resolve(.99));
      const diagnostics=readScanDiagnostics();
      return {codes,quality,cropSize,orientedSize,timeout,diagnostics};
    });
    assert.deepEqual(result.codes,['photo_dark','photo_bright','photo_blurry','photo_dimensions','photo_dimensions','photo_decode']);
    assert(result.quality.sharpness>35);assert.equal(result.cropSize[0],result.cropSize[1]);
    assert.deepEqual(result.orientedSize,[128,256]);
    assert.deepEqual(result.timeout,{code:'model_timeout',stage:'condition'});
    assert.equal(result.diagnostics.length,20);
    for(const entry of result.diagnostics){assert(entry.version);assert.equal(entry.score,.99);assert(!JSON.stringify(entry).includes('data:image'))}
    console.log('PASS: photo quality, dimension/content validation, EXIF orientation, explicit square crop, bounded timeout and image-free diagnostics.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
