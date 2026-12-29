import assert from 'node:assert/strict';
import {randomUUID,createHmac,randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';

const secret=randomBytes(32), run=randomUUID(), message=randomUUID();
Object.assign(process.env,{ALUSATHI_AGENT_STORE_SECRET:'test',ALUSATHI_REPLY_DOMAIN:'test.resend.app',
 RESEND_WEBHOOK_SECRET:'whsec_'+secret.toString('base64'),RESEND_RECEIVE_KEY:'test',VITE_SUPABASE_URL:'https://db.example'});
const {replyAddress}=await import('../server/agent-email.mjs');
const handler=(await import('../api/agent-email.mjs')).default;
const {runPending}=await import('../server/agent-cloud.mjs');
const data={from:'Buyer <buyer@example.org>',to:[replyAddress(run,'buyer@example.org')],email_id:message};
let state={stage:'conversation',status:'waiting_reply',emailReplyEnabled:true}, reads=0;
const older=randomUUID(), partial=randomUUID(), correction=randomUUID(), stop=randomUUID();
const old=globalThis.fetch;
async function receive(payload,age=0,tamper=false){
 const raw=JSON.stringify({type:'email.received',data:payload});
 const ts=Math.floor(Date.now()/1000)-age;
 const sig=createHmac('sha256',secret).update('msg.'+ts+'.'+raw).digest('base64');
 const req=Readable.from([Buffer.from(raw+(tamper?' ':''))]);
 Object.assign(req,{method:'POST',headers:{'svix-id':'msg','svix-timestamp':String(ts),'svix-signature':'v1,'+sig}});
 return handler(req,{status:n=>({end:()=>n})});
}
try{
 globalThis.fetch=async(url,options)=>{
  if(url.startsWith('https://api.resend.com/emails/receiving/')){
   const id=url.split('/').pop();
   if(id===partial)return Response.json({...data,id,text:'Correction: 28 taka per kg'});
   if(id===stop)return Response.json({...data,id,text:'unsubscribe'});
   if(id===older)return Response.json({...data,id,created_at:'2026-12-20T11:00:00Z',text:'80 kg 12 BDT/kg'});
   if(id===correction)return Response.json({...data,id,created_at:'2026-12-20T12:00:00Z',text:'I can buy 80 kg at 27 taka per kg. Pickup on 2026-12-26, total transport cost 100 taka paid by buyer, payment on collection.'});
   reads++;
   return Response.json({...data,id:message,text:'I can buy 80 kg at 25 taka per kg. Pickup on 2026-12-26, total transport cost 100 taka paid by farmer, payment on collection.\n\nOn Monday, AluSathi wrote:\n> 100 kg'});
  }
  const {op,args}=JSON.parse(options.body);
  if(op==='pending')return Response.json(state.status==='queued'?run:null);
  if(op==='read')return Response.json({state});
  if(op==='claim'){state.status='running';return Response.json({state,lot:{quantityKg:100},terms:{minimumNetPrice:20,paymentDays:0}})}
  if(op==='update' && args.expected===state.status){state=args.state;return Response.json(200)}
  throw Error(op);
 };
 assert.equal(await receive(data,0,true),401);
 assert.equal(await receive(data,3600),401);
 assert.equal(await receive({...data,from:'other@example.org'}),204);
 assert.equal(reads,0);
 assert.equal(await receive(data),204);
 await new Promise(resolve=>setImmediate(resolve));
 if(state.status==='queued')await runPending();
 assert.equal(state.offer.net,1900);
 assert.equal(state.status,'needs_approval');
 assert.equal(await receive(data),204);
 assert.equal(reads,1);
 const revised={...data,email_id:correction};
 state.status='running';
 assert.equal(await receive(revised),503);
 state.status='needs_approval';
 assert.equal(await receive(revised),204);
 await new Promise(resolve=>setImmediate(resolve));
 if(state.status==='queued')await runPending();
 assert.equal(state.offer.net,2160);
 assert.equal(await receive(data),204);
 assert.equal(state.offer.net,2160);
 const current=state.offerId;
 assert.equal(await receive({...data,email_id:older}),204);
 assert.equal(current,state.offerId);
 assert.equal(state.offer.net,2160);
 state.status='completed';
 state.decision='discuss';
 assert.equal(await receive({...data,email_id:partial}),204);
 await new Promise(resolve=>setImmediate(resolve));
 if(state.status==='queued')await runPending();
 assert.equal(state.offer.net,2240);
 assert.equal(state.decision,undefined);
 assert.equal(await receive({...data,email_id:stop}),204);
 assert.equal(state.status,'stopped');
 assert.equal(state.offer,undefined);
 assert.equal(state.decision,undefined);
 console.log('PASS signed reply, sender, stale/tampered events, quoted text, duplicate, farmer review');
}finally{globalThis.fetch=old}
