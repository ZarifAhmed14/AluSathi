// This script only submits the three documented repository fixtures when explicitly requested.
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { loadEnv } from 'vite';
import handler from '../api/today-ai.mjs';

const env=loadEnv('development',process.cwd(),'GROQ_');
const live=process.argv.includes('--live');
if (live && (env.GROQ_FREE_CONFIRMED!=='true'||!env.GROQ_API_KEY)) {
  console.error('Skipped. Groq is not configured. No photo was sent.');
  process.exit(2);
}
const cases=[['not-potato-apple.jpg','other'],['potato-diamant.jpg','potato'],['leaf-field-potato.jpg','leaf']];
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
try{
  const page=await browser.newPage();
  for(const [file,expected] of cases){
    const bytes=await readFile(new URL('./fixtures/'+file,import.meta.url));
    const data=await page.evaluate(async base64=>{
      const image=new Image();
      image.src='data:image/jpeg;base64,'+base64;
      await image.decode();
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,640/Math.max(image.width,image.height));
      canvas.width=Math.round(image.width*scale);
      canvas.height=Math.round(image.height*scale);
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/jpeg',0.75);
    },bytes.toString('base64'));
    if(!live){console.log('Dry run',file,expected,data.length);continue;}
    let result;
    const start=performance.now();
    await handler({method:'POST',headers:{'x-photo-review':'1','content-type':'application/json'},body:{review:'photo',data}},
      {setHeader(){},end(value){result=JSON.parse(value)}},env);
    console.log({file,expected,actual:result.choice,reason:result.reason,elapsedMs:Math.round(performance.now()-start)});
    if(result.mode!=='ai'||result.choice!==expected)process.exitCode=1;
    if(result.mode!=='ai')break;
  }
} finally {await browser.close()}
