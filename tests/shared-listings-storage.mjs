import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPublicListings } from '../server/public-listings.mjs';

const file = resolve('.local-data', `storage-test-${randomUUID()}.sqlite`);
const id = randomUUID();
const lot = {id,variety:'Diamant',quantityKg:25,askingPriceKg:22,district:'Gazipur',readyDate:'2026-12-02',photos:[{src:'/marketplace/listing-photos/potato-01.webp'}],contactSharingEnabled:false,phone:'01712345678'};
let server, handler;
async function open() {
  handler=createPublicListings(file);
  server=createServer((request,response)=>void handler(request,response));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return `http://127.0.0.1:${server.address().port}`;
}
async function close() { await new Promise(resolve=>server.close(resolve)); handler.close(); }
try {
  let base=await open();
  const headers={'Origin':base,'Content-Type':'application/json','X-AluSathi-Request':'1'};
  let response=await fetch(base+'/api/public-listings/'+id,{method:'PUT',headers,body:JSON.stringify(lot)});
  assert.equal(response.status,200); const cookie=response.headers.get('set-cookie').split(';')[0];
  await close(); base=await open();
  response=await fetch(base+'/api/public-listings/'+id); assert.equal(response.status,200);
  const original=await response.json(); assert.equal(original.quantityKg,25); assert(original.createdAt);
  response=await fetch(base+'/api/public-listings/'+id,{method:'PUT',headers:{...headers,Origin:base,Cookie:cookie},body:JSON.stringify({...lot,quantityKg:30,contactSharingEnabled:true})});
  assert.equal(response.status,200);
  const saved=await (await fetch(base+'/api/public-listings/'+id)).json();
  assert.equal(saved.createdAt,original.createdAt); assert.equal(saved.districtBn,'গাজীপুর'); assert.equal(saved.quantityKg,30); assert.equal(saved.phone,'01712345678');
  response=await fetch(base+'/api/public-listings/'+id,{method:'PUT',headers:{...headers,Origin:base,Cookie:cookie},body:JSON.stringify({...lot,quantityKg:0})}); assert.equal(response.status,400);
  const rows=await (await fetch(base+'/api/public-listings')).json(); assert.equal(rows.length,1);
  console.log('PASS: database restart preserves listings and ownership; owner updates one row; contact opt-in and validation work.');
} finally {
  if(server?.listening) await close();
  for(const suffix of ['', '-wal', '-shm']) try { unlinkSync(file+suffix); } catch(error) { if(error.code!=='ENOENT') throw error; }
}
