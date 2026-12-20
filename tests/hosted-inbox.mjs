import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import inbox from '../api/agent03.mjs';
import { forward } from '../server/hosted-gateway.mjs';

const site = 'https://site.example', account = randomUUID(), id = randomUUID();
Object.assign(process.env, { ALUSATHI_SITE_ORIGIN: site, ALUSATHI_AGENT_STORE_SECRET: 'test',
  VITE_SUPABASE_URL: 'https://db.example', VITE_SUPABASE_PUBLISHABLE_KEY: 'test' });
delete process.env.ALUSATHI_AGENT_URL;
delete process.env.ALUSATHI_WORKER_URL;
const original = globalThis.fetch;
const headers = {authorization:'Bearer '+randomUUID(),origin:site,'x-alusathi-request':'1','content-type':'application/json'};
const res = {setHeader(){},end(data){this.data=JSON.parse(String(data))}};
let put;
try {
  globalThis.fetch = async (url, options) => {
    if (url==='https://db.example/auth/v1/user') return Response.json({id:account});
    assert.equal(url,'https://db.example/rest/v1/rpc/alusathi_agent_store');
    const {op,args}=JSON.parse(options.body);
    if(op==='pending') return Response.json(null);
    if(op==='put') {put=args;return Response.json(200)}
    assert.equal(args.account,account);
    if(op==='offers') return Response.json([{offer_id:id,offer:{quantityKg:50,priceKg:20,gross:1000,cost:0,payer:"buyer",transportCost:50,net:1000,paymentDays:0,issues:[]}}]);
    assert.equal(op,'decision');
    assert.equal(args.id,id);
    return Response.json(200);
  };
  const offers={url:'/api/agent03/offers',method:'GET',headers};
  await inbox({...offers,headers:{}},res);
  assert.equal(res.statusCode,401);
  await inbox(offers,res);
  assert.equal(res.statusCode,200);
  assert.equal(res.data[0].terms.pricePerKg,20);
  assert.equal(res.data[0].terms.quantityKg,50);
  assert.equal(res.data[0].terms.net,1000);
  assert.equal(res.data[0].terms.transportCost,50);
  assert.equal(res.data[0].terms.sellingCost,0);
  assert.equal(res.data[0].terms.transportCostResponsibility,'ক্রেতা');
  const decision={url:'/api/agent03/decision',method:'POST',headers,body:{offerId:id,decision:'discuss',account:randomUUID()}};
  await inbox({...decision,headers:{...headers,origin:'https://other.example'}},res);
  assert.equal(res.statusCode,403);
  await inbox(decision,res);
  assert.equal(res.statusCode,200);
  await inbox({...decision,body:{offerId:id,decision:'sell'}},res);
  assert.equal(res.statusCode,400);
  const body={id,quantityKg:100,askingPriceKg:25,variety:'Diamant',district:'Rangpur',readyDate:'2026-12-25',
    photos:[{src:'/marketplace/listing-photos/potato-01.webp'}],account:randomUUID()};
  await forward({method:'PUT',headers,url:'/api/public-listings/'+id,body},res,'lots');
  assert.equal(res.statusCode,200);
  assert.equal(put.account,account);
  assert.equal(put.lot.account,undefined);
  console.log('PASS authenticated publication, offer isolation, terms, origin and decision checks');
} finally {globalThis.fetch=original}
