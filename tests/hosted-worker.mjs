import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorker } from '../server/hosted-worker.mjs';
import { forward } from '../server/hosted-gateway.mjs';
import agent from '../api/agent03.mjs';

const site='https://app.test';
const env={ALUSATHI_WORKER_TOKEN:randomUUID(), ALUSATHI_SITE_ORIGIN:site,
  ALUSATHI_LISTINGS_DB:join(mkdtempSync(join(tmpdir(),'alu-worker-')),'test.sqlite'),
  ALUSATHI_WORKER_URL:'https://worker.test',SUPABASE_URL:'https://auth.test',
  SUPABASE_PUBLISHABLE_KEY:'fixture',ALUSATHI_AGENT_URL:'https://agent.test'};
let worker,base;
async function start(){
  worker=createWorker(env);
  await new Promise(resolve=>worker.server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+worker.server.address().port;
}
const auth='Bearer '+randomUUID();
async function transport(url,opts) {
  if(url==='https://auth.test/auth/v1/user')
    return Response.json({id:'user',app_metadata:{role:opts.headers.Authorization===auth?'admin':'farmer'}});
  if(url==='https://agent.test/agent03/offers'){
    assert.deepEqual(opts.headers,{authorization:auth});
    return Response.json([]);
  }
  assert.equal(new URL(url).origin,env.ALUSATHI_WORKER_URL);
  return fetch(url.replace(env.ALUSATHI_WORKER_URL,base),opts);
}
const id=randomUUID(),path='/api/public-listings/'+id;
const lot={id,variety:'Diamant',quantityKg:1000,askingPriceKg:22,district:'Gazipur',readyDate:'2026-12-22',
  photos:[{src:'/marketplace/listing-photos/potato-01.webp'}],contactSharingEnabled:false,
  phone:'01712345678',agentPreferences:{minimumNetPrice:18,paymentTiming:'on_collection'}};
async function call(url,method='GET',headers={},body){
  const res={headers:{},setHeader(k,v){this.headers[k]=v},end(data){this.data=JSON.parse(String(data||'null'))}};
  const req={url,method,headers:{origin:site,'content-type':'application/json','x-alusathi-request':'1',...headers},body};
  if(url.startsWith('/api/agent03'))await agent(req,res,env,transport);
  else await forward(req,res,url.includes('public-listings')?'lots':url.startsWith('/api/buyer-requests')?'buyer-requests':'agents',env,transport);
  return res;
}
await start();
try{
  assert.equal((await fetch(base+'/api/local-agents')).status,403);
  assert.equal((await call(path,'PUT',{origin:'https://other.test'},lot)).statusCode,403);
  const created=await call(path,'PUT',{},lot);
  assert.equal(created.statusCode,200);
  assert.match(created.headers['Set-Cookie'],/; Secure/);
  const cookie=created.headers['Set-Cookie'].split(';')[0];
  assert.equal((await call(path,'PUT',{cookie},lot)).statusCode,200);
  assert.equal((await call(path,'DELETE')).statusCode,404);
  const requestsPath='/api/buyer-requests';
  const requestId=randomUUID();
  const requestUrl=requestsPath+'?id='+requestId;
  const future=new Date(Date.now()+3*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Dhaka'});
  const request={ district:'Rangpur', variety:'Diamant', quantity:450, readyDate:future, budget:0, contact:{ name:'Test buyer',phone:'00000000000' } };
  assert.equal((await call(requestUrl,'PUT',{},request)).statusCode,400);
  const publish = headers => call(requestUrl,'PUT',headers,{...request,shareContact:true});
  assert.equal((await publish({})).statusCode,403);
  const session = async () => (await call(requestsPath+'?mine')).headers['Set-Cookie'].split(';')[0];
  const ownerHeaders = {cookie:await session()};
  const published=await publish(ownerHeaders);
  assert.equal(published.statusCode,200);
  assert.match(published.headers['Set-Cookie'],/HttpOnly; SameSite=Strict; Path=\/api\/buyer-requests.*; Secure/);
  const buyerCookie=published.headers['Set-Cookie'].split(';')[0];
  await worker.close();
  await start();
  const hostedRequests=(await call(requestsPath)).data;
  assert.equal(hostedRequests.length,1);
  assert.equal(hostedRequests[0].id,requestId);
  assert.equal(hostedRequests[0].contact.phone,request.contact.phone);
  assert.equal(hostedRequests[0].owner,undefined);
  const other = {cookie:await session()};
  assert.deepEqual((await call(requestsPath+'?mine','GET',other)).data,[]);
  assert.deepEqual((await call(requestsPath+'?mine','GET',ownerHeaders)).data,hostedRequests);
  assert.equal((await publish(other)).statusCode,404);
  assert.equal((await call(requestUrl,'DELETE',other)).statusCode,404);
  assert.equal((await call(requestUrl,'DELETE')).statusCode,404);
  assert.equal((await call(requestUrl,'DELETE',{cookie:buyerCookie})).statusCode,200);
  assert.deepEqual((await call(requestsPath)).data,[]);
  const response=await call('/api/public-listings');
  assert.equal(response.data.length,1);
  assert.equal((await call('/api/public-listings?lot='+id)).data.id,id);
  assert.equal((await call('/api/public-listings?lot='+id+'&photo=0')).statusCode,302);
  assert.equal(response.data[0].phone,'');
  assert.equal(response.data[0].agentPreferences,undefined);
  assert.equal((await call('/api/local-agents')).statusCode,401);
  assert.equal((await call('/api/local-agents','GET',{authorization:'Bearer '+randomUUID()})).statusCode,403);
  const runs=(await call('/api/local-agents','GET',{authorization:auth})).data.runs;
  assert.equal(runs.length,1);
  assert.equal(runs[0].lot_id,id);
  const action=body=>call('/api/local-agents','POST',{authorization:auth},body);
  const startTest=await action({action:'local_test',lotId:id,requestId:randomUUID()});
  assert.equal(startTest.statusCode,200);
  const {runId}=startTest.data;
  async function waitForRun(predicate){
    for(let attempt=0;attempt<60;attempt++){
      const snapshot=await call('/api/local-agents','GET',{authorization:auth});
      const run=snapshot.data.runs.find(r=>r.id===runId);
      if(run && predicate(run))return run;
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    assert.fail('Internal mailbox job did not advance');
  }
  await waitForRun(run=>run.status==='needs_approval');
  assert.equal((await action({action:'send_local',runId})).statusCode,400);
  assert.equal((await action({action:'send_local',runId,consent:true})).statusCode,200);
  assert.equal((await action({action:'send_local',runId,consent:true})).statusCode,400);
  assert.equal((await action({action:'reply',runId,text:'600 kg at 21 taka'})).statusCode,200);
  const reviewed=await waitForRun(run=>run.stage==='followup');
  assert.equal(reviewed.offer.gross,12600);
  assert.equal(reviewed.offer.net,null);
  assert.equal((await call('/api/agent03/offers','GET',{authorization:auth,cookie})).statusCode,200);
  assert.equal((await call('/api/agent03/approve','POST',{authorization:auth,origin:'https://other.test'})).statusCode,403);
  assert.equal((await call('/api/agent03/unknown','GET',{authorization:auth})).statusCode,404);
  assert.equal((await call(path,'DELETE',{cookie})).statusCode,200);
  console.log('PASS: hosted gateway, listing ownership, private fields, restart, one job, approval, mailbox reply, offer, admin checks and scoped Agent 03 forwarding');
}finally{await worker.close()}
