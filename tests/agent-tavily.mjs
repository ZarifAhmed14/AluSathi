import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.env.TAVILY_API_KEY='test';
process.env.ALUSATHI_AGENT_GROQ_KEY='test';
process.env.ALUSATHI_AGENT_STORE_SECRET='test';
process.env.ALUSATHI_SITE_ORIGIN='https://site.example';
process.env.VITE_SUPABASE_URL='https://db.example';
const {handleHosted}=await import('../server/agent-cloud.mjs');
const id=randomUUID();
const lot={id,quantityKg:500,askingPriceKg:22,readyDate:'2099-12-20',variety:'Diamant',district:'Rangpur',photos:[{src:'/marketplace/listing-photos/potato-01.webp'}]};
const original=globalThis.fetch;
try {
  globalThis.fetch=async (_,options)=>{
    assert.equal(JSON.parse(options.body).op,'snapshot','Monitoring must only read the snapshot');
    return Response.json({runs:[],events:[]});
  };
  assert.equal((await handleHosted('/api/local-agents',{method:'GET'})).status,200);
  for (const mode of ['internal','web','empty','invalid','limit','outage','timeout']) {
    const {handleHosted}=await import('../server/agent-cloud.mjs?case='+mode);
    let calls=0, modelCalls=0, saved, query;
    globalThis.fetch=async(url,{body})=>{
      const data=JSON.parse(body);
      if(url==='https://api.tavily.com/search'){
        calls++;
        query=data;
        if(mode==='timeout') throw new DOMException('Timeout','TimeoutError');
        if(mode==='outage') return new Response(null,{status:429});
        const row={title:'Buyer',content:'Potato procurement in Bangladesh',url:'https://buyer.example/need'};
        return Response.json({results:[{...row,url:'javascript:alert(1)'},{...row,url:'https://127.0.0.1/'},row,row]});
      }
      if(url.startsWith('https://api.groq.com/')){modelCalls++;return Response.json({choices:[{message:{content:JSON.stringify({indices:mode==='invalid'?[1]:mode==='empty'?[]:[0]})}}]});}
      if(data.op==='update') saved=data.args.state;
      return Response.json(({put:200,pending:id,claim:{lot,state:{stage:'discovery',leads:[]}},sources:mode==='internal'?[{id,district:'Rangpur',quantity:500,readyDate:lot.readyDate}]:[],budget:mode!=='limit',update:200})[data.op]);
    };
    let background;
    const res=await handleHosted('/api/public-listings/'+id,{method:'PUT',defer:job=>{background=job},headers:{'x-client-id':'test'},body:JSON.stringify(lot)});
    assert.equal(res.status,200);
    assert.equal(saved,undefined);
    assert.ok(background);
    await background;
    assert.equal(calls,['internal','limit'].includes(mode)?0:1);
    if(query){
      assert.equal(query.search_depth,'basic');
      assert.match(query.query,/Rangpur/);
      assert.doesNotMatch(query.query,/Diamant|500|22/);
    }
    assert.equal(saved.status,['web','internal'].includes(mode)?'needs_approval':mode==='empty'?'blocked':'failed');
    assert.equal(modelCalls,['web','empty','invalid'].includes(mode)?1:0);
    if(mode==='internal'){assert.equal(modelCalls,0);assert.equal(saved.leads[0].requestId,id);assert.match(saved.leads[0].url,new RegExp(id));}
    if(mode==='web') assert.equal(saved.leads[0].url,'https://buyer.example/need');
    if(!['web','internal'].includes(mode)) assert.equal(saved.leads.length,0);
    console.log('PASS',mode);
  }
} finally {globalThis.fetch=original;}
