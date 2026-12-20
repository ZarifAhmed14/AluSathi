import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
Object.assign(process.env,{ALUSATHI_SITE_ORIGIN:'https://site.example',ALUSATHI_AGENT_STORE_SECRET:'test',VITE_SUPABASE_URL:'https://db.example'});
const {runPending}=await import('../server/agent-cloud.mjs');
const id=randomUUID(), old=globalThis.fetch;
let saved, responsibility=' paid by farmer';
try{
 globalThis.fetch=async(url,{body})=>{
  assert.equal(url,'https://db.example/rest/v1/rpc/alusathi_agent_store');
  const {op,args}=JSON.parse(body);
  if(op==='pending')return Response.json(id);
  if(op==='claim')return Response.json({lot:{quantityKg:100},terms:{minimumNetPrice:20,paymentDays:0},state:{stage:'conversation',reply:'I can buy 80 kg at 25 taka per kg. Pickup on 2026-12-26, total transport cost 100 taka'+responsibility+', payment on collection.'}});
  if(op==='update'){saved=args.state;return Response.json(200)}
  throw Error('Unexpected operation '+op);
 };
 await runPending();
 assert.equal(saved.stage,'followup');assert.equal(saved.offer.gross,2000);assert.equal(saved.offer.net,1900);assert.equal(saved.offer.cost,100);
 for (const [suffix,cost,net] of [[' paid by buyer',0,2000],['',null,null],[' shared',null,null]]) {
   responsibility=suffix;
   await runPending();
   assert.equal(saved.offer.cost,cost);
   assert.equal(saved.offer.net,net);
 }
 console.log('PASS explicit offer terms and costs without provider calls');
}finally{globalThis.fetch=old}
