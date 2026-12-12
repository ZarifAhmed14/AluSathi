const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:5189';
const lot='11111111-1111-4111-8111-111111111111',lead='22222222-2222-4222-8222-222222222222',conv='33333333-3333-4333-8333-333333333333';
(async()=>{const browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL || undefined});try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const page=await browser.newPage({viewport});let draft={id:'draft-1',conversation_id:conv,body:'প্রথম খসড়া',version:1,created_at:'2026-12-11T12:00:00Z'},approved=false;
 await page.route('**/api/auth/session',route=>route.fulfill({json:{user:{id:lot},access_token:'fixture'}}));
 await page.route('**/api/agent03/**',async route=>{const path=new URL(route.request().url()).pathname.split('/').pop();const request=route.request();if(path==='admin')return route.fulfill({json:{lots:[{id:lot,variety:'ডায়মন্ড',quantity_kg:500,district:'Dhaka'}],leads:[{id:lead,lot_id:lot,business_name:'Fixture buyer',source_url:'https://example.test',contact:'buyer@example.test',channel:'email',evidence:'আলুর সরবরাহকারী',checked_at:'2026-12-11T12:00:00Z',opted_out:false}],conversations:[{id:conv,lot_id:lot,lead_id:lead}],drafts:[draft],approvals:approved?[{draft_id:draft.id,approved_at:'2026-12-11T12:00:00Z'}]:[],messages:[{id:'reply',conversation_id:conv,direction:'inbound',body:'500 kg, BDT 25/kg',received_at:'2026-12-11T12:00:00Z'}],offers:[],attempts:[],providerConfigured:false}});if(path==='interpret')return route.fulfill({json:{quantityKg:500,pricePerKg:25,suggestedReply:'What day works for pickup?'}});if(path==='draft'){const value=request.postDataJSON();draft={...draft,id:'draft-'+(draft.version+1),body:value.body,version:draft.version+1};approved=false;}if(path==='approve')approved=true;return route.fulfill({json:{ok:true}})});
 await page.goto(`${base}/admin/agents`,{waitUntil:"domcontentloaded",timeout:90000});await page.getByText('যোগাযোগের মাধ্যম যুক্ত নেই', {exact:false}).first().waitFor();await page.locator('select').nth(1).selectOption(lead);
 await page.getByText('প্রথম খসড়া').waitFor();assert.equal(await page.getByRole('button',{name:'পাঠান',exact:true}).isDisabled(),true);
 await page.locator('textarea').last().fill('পরিবর্তিত খসড়া');await page.getByRole('button',{name:'পরিবর্তন রাখুন'}).click();await page.getByText('সংস্করণ 2').waitFor();
 await page.getByLabel('যোগাযোগের অনুমতির প্রমাণ').fill('প্রকাশ্য সম্মত যোগাযোগ');await page.getByRole('checkbox').check();await page.getByRole('button',{name:'অনুমোদন করুন'}).click();await page.getByText('এই সংস্করণ অনুমোদিত').waitFor();
 await page.getByRole('button',{name:'প্রস্তাব পর্যালোচনা'}).click();
 const reply=page.getByLabel('পরের প্রশ্ন');
 assert.equal(await reply.inputValue(),'What day works for pickup?');
 await reply.fill('Can you pick up on Friday?');
 await page.getByRole('button',{name:'অনুমোদনের জন্য খসড়া রাখুন'}).click();
 await page.getByText('অনুমোদনের অপেক্ষায় · সংস্করণ 3').waitFor();
 assert.equal(draft.body,'Can you pick up on Friday?');
 assert.equal(approved,false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'no horizontal overflow');await page.close();}
 console.log('Agent 03 dashboard: desktop and mobile fixture checks passed');}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
