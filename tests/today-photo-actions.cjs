const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BASE_URL || 'http://127.0.0.1:4176';
(async () => {
 const browser = await chromium.launch();
 fs.mkdirSync('test-results/today-photo-actions', {recursive:true});
 try {
  for (const lang of ['bn','en']) for (const width of [1440,390]) {
   const page = await browser.newPage({viewport:{width,height:1000},timezoneId:'Asia/Dhaka',serviceWorkers:'block'});
   await page.clock.setFixedTime(new Date('2026-11-19T10:00:00+06:00'));
   await page.addInitScript(lang => {
    localStorage.setItem('alusathi-lang',lang);
    sessionStorage.setItem('alusathi-demo','true');sessionStorage.setItem('alusathi-role','farmer');
    localStorage.setItem('alusathi-field-actions-v1', JSON.stringify([{id:'photo-test',date:'2026-11-19',district:'Rangpur',kind:'observation',category:'photo',text:'Photo',advice:'observe',title:'Do not repeat this diagnosis',body:'Do not repeat this finding'}]));
   },lang);
   await page.route('**/api.open-meteo.com/**', route=>route.fulfill({json:{current:{temperature_2m:22,relative_humidity_2m:92,precipitation:0,weather_code:45},daily:{time:['2026-11-19','2026-11-20','2026-11-21'],temperature_2m_max:[25,25,25],temperature_2m_min:[18,18,18],precipitation_sum:[2,2,0],wind_gusts_10m_max:[5,5,5],weather_code:[45,45,0]},hourly:{time:[],temperature_2m:[],relative_humidity_2m:[]}}}));
   await page.goto(base+'/farmer',{waitUntil:'domcontentloaded'});
   const card=page.locator('.today-ai-insight');
   await card.locator('[data-photo-action=open_drains]').waitFor();
   assert.equal(await card.locator('[data-photo-action=separate_spotted]').count(),1);
   assert.ok(!(await card.innerText()).includes('Do not repeat'));
   await card.getByText(lang==='bn'?'অন্য আলুতে পচন ছড়ানো ঠেকান':'Prevent rot from spreading to other potatoes',{exact:true}).waitFor();
   const why=card.locator('.today-photo-actions details').first();await why.locator('summary').click();assert(await why.locator('p').isVisible());
   const follow=card.locator('.photo-follow-up');await follow.locator('summary').click();await follow.getByRole('button',{name:lang==='bn'?'এরপর কী দেখব?':'What should I check next?'}).click();assert(await follow.locator('[aria-live=polite]').innerText());
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await card.screenshot({path:`test-results/today-photo-actions/${lang}-${width}.png`});
   await page.evaluate(()=>{let rows=JSON.parse(localStorage.getItem('alusathi-field-actions-v1'));rows[0].date='2026-11-10';localStorage.setItem('alusathi-field-actions-v1',JSON.stringify(rows));window.dispatchEvent(new Event('alusathi-field-actions-changed'));});
   await card.getByText(lang==='bn'?'ছবিটি ৯ দিন আগের':'Photo taken 9 days ago',{exact:true}).waitFor();
   await card.getByRole('link',{name:lang==='bn'?'নতুন ছবি তুলুন':'Take a new photo'}).click();await page.locator('.potato-scan').waitFor();
   await page.goto(base+'/farmer',{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{localStorage.setItem('alusathi-field-actions-v1','[]');window.dispatchEvent(new Event('alusathi-field-actions-changed'));});
   await page.locator('.today-photo-empty').waitFor();assert.equal(await page.locator('.today-ai-insight').count(),0);
   console.log(lang,width,'actions, reasons, questions, stale/no photo and route passed');await page.close();
  }
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
