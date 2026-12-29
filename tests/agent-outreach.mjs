import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
Object.assign(process.env,{ALUSATHI_SITE_ORIGIN:'https://site.example',ALUSATHI_AGENT_STORE_SECRET:'test',VITE_SUPABASE_URL:'https://db.example',RESEND_API_KEY:'test',ALUSATHI_RESEND_FROM:'sender@example.invalid',ALUSATHI_SCHEDULER_SECRET:'test-secret'});
const {handleHosted}=await import('../server/agent-cloud.mjs');
const tick=(await import('../api/agent-tick.mjs')).default;
const id=randomUUID();
let state={status:'needs_approval',stage:'outreach',draft:'Potato availability enquiry'}, calls=0;
const old=globalThis.fetch;
try {
 globalThis.fetch=async(url,{body,headers})=>{
  const data=JSON.parse(body);
  if(url==='https://api.resend.com/emails'){
   calls++;assert.equal(headers['Idempotency-Key'],'alusathi/'+id);
   assert.equal(data.to[0],'buyer@example.invalid');return Response.json({id:'test-message'});
  }
  if(data.op==='read')return Response.json({state:structuredClone(state)});
  if(data.op==='update'){
   if(state.status!==data.args.expected)return Response.json(409);
   state=data.args.state;return Response.json(200);
  }
  if(data.op==='pending')return Response.json(null);
  throw Error('Unexpected operation');
 };
 const send=consent=>handleHosted('/api/local-agents',{method:'POST',defer:()=>{},body:JSON.stringify({runId:id,action:'send_email',email:'buyer@example.invalid',consent})});
 assert.equal((await send(false)).status,409);
 const results=await Promise.all([send(true),send(true)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(calls,1);
 assert.equal(state.status,'waiting_reply');
 assert.equal((await handleHosted('/api/local-agents',{method:'POST',body:JSON.stringify({runId:id,action:'reply',text:'600 kg at 21 taka'})})).status,409);
 assert.equal(state.status,'waiting_reply');
 const res={setHeader(){},status(n){this.code=n;return this},json(){return this}};
 await tick({method:'POST',headers:{}},res);assert.equal(res.code,401);
 await tick({method:'POST',headers:{authorization:'Bearer test-secret'}},res);assert.equal(res.code,200);
 console.log('PASS email approval, concurrent duplicate prevention, scheduler authentication');
}finally{globalThis.fetch=old}
