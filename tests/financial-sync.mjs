import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch();
async function open(role, width) {
  const p = await browser.newPage({viewport:{width,height:800}});
  await p.goto("http://127.0.0.1:5189/__test");
  await p.getByText(role,{exact:true}).click();
  await p.locator(".tx-tools").waitFor();
  await p.evaluate(async () => {
    const rt = await import("/src/mobile/runtime.ts");
    await rt.ready;
    await rt.syncRecords(true);
    window.sync = () => rt.syncRecords(true);
    window.flush = () => rt.flushDeviceStorage();
  });
  return p;
}
try {
  const a = await open("farmer",320);
  const b = await open("farmer",390);
  const buyer = await open("buyer",360);
  const uid = await a.evaluate(async () => (await import("/src/mobile/runtime.ts")).recordOwnerId(true));
  assert.ok(uid);
  const key = "alusathi-income-v1-"+uid;
  const read = p => p.evaluate(k=>localStorage.getItem(k),key);
  const sync = p => p.evaluate(()=>window.sync());
  const write = (p,cost) => p.evaluate(async ([k,c])=>{
    localStorage.setItem(k,JSON.stringify({lot:{ids:["expense"],values:{cost:c},signature:"test",at:new Date().toISOString()}}));
    await window.flush();
  },[key,cost]);
  const transport = "alusathi-transport-account-v2:"+uid;
  await a.route("**/rest/v1/rpc/mobile_record_put", r=>r.abort());
  await a.evaluate(k=>localStorage.setItem(k,JSON.stringify([{fare:"350"}])),transport);
  await assert.rejects(sync(a));
  await a.unroute("**/rest/v1/rpc/mobile_record_put");
  await sync(a);
  await sync(b);
  assert.equal(await b.evaluate(k=>JSON.parse(localStorage.getItem(k))[0].fare,transport),"350");
  await a.evaluate(k=>localStorage.removeItem(k),transport);
  await sync(a);
  await sync(b);
  assert.equal(await b.evaluate(k=>localStorage.getItem(k),transport),null);
  await a.context().setOffline(true);
  await write(a,"500");
  const first = await read(a);
  await a.context().setOffline(false);
  await sync(a);
  await sync(b);
  assert.equal(await read(b),first);
  await sync(buyer);
  assert.equal(await read(buyer),null);
  await b.context().setOffline(true);
  await write(b,"700");
  await write(a,"600");
  await sync(a);
  await b.context().setOffline(false);
  await sync(b);
  assert.equal(JSON.parse(await read(b)).lot.values.cost,"700");
  await sync(a);
  assert.equal(JSON.parse(await read(a)).lot.values.cost,"600");
  await a.reload();
  await a.locator(".tx-tools").waitFor();
  assert.equal(JSON.parse(await read(a)).lot.values.cost,"600");
  await a.goto("http://127.0.0.1:5189/__test");
  await a.getByText("buyer",{exact:true}).click();
  await a.locator(".tx-tools").waitFor();
  assert.equal(await read(a),null);
  console.log("PASS linked expenses, offline writes, second device, separate buyer, conflict and reload");
} finally { await browser.close(); }
