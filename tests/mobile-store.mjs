import assert from "node:assert/strict";
import { DeviceStore, parseBackup, savedKey } from "../src/mobile/store.ts";

const key = "alusathi-buyer-notebook-v1";
function fixture() {
  const disk = new Map(), values = new Map(); let fail = false;
  const mirror = { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k), key: i => [...values.keys()][i], get length() { return values.size; } };
  const driver = { load: async w => [...(disk.get(w)?.values() || [])].map(r=>({...r})), save: async (w,rows) => { if(fail) throw Error("disk_full"); const records = disk.get(w) || new Map(); rows.forEach(row=>records.set(row.key,{...row})); disk.set(w,records); } };
  return { disk, values, mirror, driver, fail: value => { fail=value; } };
}
const f = fixture(), store = new DeviceStore("guest", f.driver, f.mirror);
await store.open(); f.mirror.setItem(key,"first"); store.write(key,"first"); await store.flush();
f.values.clear(); const reopened = new DeviceStore("guest", f.driver, f.mirror); await reopened.open();
assert.equal(f.mirror.getItem(key),"first", "restore durable copy after browser storage is cleared");
f.mirror.setItem(key,"stale browser copy"); await reopened.open(); assert.equal(f.mirror.getItem(key),"first");
f.fail(true); reopened.write(key,"offline edit"); await assert.rejects(reopened.flush());
assert.equal(reopened.pending.size,1); assert.equal(reopened.error,true);
f.fail(false); await reopened.flush(); assert.equal(reopened.pending.size,0);
const cloudRows = new Map();
const cloud = { list: async()=>[...cloudRows.values()], put: async(k,value,expected)=> {
  const old=cloudRows.get(k); if(old && old.value!==value && old.version!==expected)return {...old,conflict:true};
  const row={record_key:k,value,version:(old?.version||0)+1};cloudRows.set(k,row);return {...row,conflict:false};
} };
await reopened.sync(cloud,true); assert.equal(reopened.records.get(key).dirty,false);
cloudRows.set(key,{record_key:key,value:"second phone",version:2}); reopened.write(key,"this phone");
await reopened.sync(cloud,true); assert.equal(reopened.conflicts.size,1); assert.equal(reopened.records.get(key).value,"this phone");
await reopened.keepLocal(key,cloud); assert.equal(cloudRows.get(key).value,"this phone"); assert.equal(reopened.conflicts.size,0);
const separate = new DeviceStore("11111111-1111-1111-1111-111111111111",f.driver,fixture().mirror); await separate.open();
assert.equal(separate.records.size,0,"account workspaces do not share records");
assert.throws(()=>parseBackup(JSON.stringify({version:1,records:[{key:"alusathi-auth-token",value:"secret"}]})));
assert.throws(()=>parseBackup(JSON.stringify({version:1,records:[{key,value:"a"},{key,value:"b"}]})));
assert.equal(savedKey("alusathi-mobile-workspace"),false);
await reopened.import(parseBackup(JSON.stringify({version:1,records:[{key,value:"restored"}]}))); assert.equal(f.mirror.getItem(key),"restored");
// An edit during upload must stay dirty and be uploaded on the next retry.
const delayedCloud={...cloud, put:async(k,value,expected)=>{reopened.write(k,"newer edit");return cloud.put(k,value,expected);}};
await reopened.sync(delayedCloud,false); assert.equal(reopened.records.get(key).value,"newer edit"); assert.equal(reopened.records.get(key).dirty,true);
await reopened.sync(cloud,false); assert.equal(cloudRows.get(key).value,"newer edit");
console.log("Mobile storage: recovery, failed-save retry, account separation, backup validation and sync conflict tests passed.");

// Separate disks, same authenticated workspace and a synthetic cloud.
const owner="11111111-1111-1111-1111-111111111111";
const secondDevice=fixture();
const receiver=new DeviceStore(owner,secondDevice.driver,secondDevice.mirror);
await receiver.open();
cloudRows.clear();
for(const k of ["alusathi-evidence-v2:"+owner+":22222222-2222-2222-2222-222222222222:3","alusathi-income-v1-"+owner,"alusathi-transport-account-v2:"+owner]){
  assert.ok(savedKey(k));
  separate.write(k,JSON.stringify([{fare:"1000",scope:owner}]));
  await separate.flush();
  await separate.sync(cloud,false);
  await receiver.sync(cloud,true);
  assert.equal(secondDevice.mirror.getItem(k),JSON.stringify([{fare:"1000",scope:owner}]));
}
console.log("PASS financial keys across two isolated stores");

const recovery = fixture(), restored = new DeviceStore(owner,recovery.driver,recovery.mirror);
const ledger = "alusathi-income-v1-"+owner;
const source = new DeviceStore(owner,fixture().driver,fixture().mirror);
await source.open();
source.write(ledger,JSON.stringify({sale:{values:{cost:"500"},ids:[]},pool:{values:{cost:"700"},ids:[]}}));
source.write("alusathi-transport-account-v2:"+owner,JSON.stringify([{fare:"350"}]));
const book = "alusathi-farm-ledger-v1-"+owner;
source.write(book,JSON.stringify([500,700].map(amount=>({
  type:"expense",id:String(amount),date:"2026-12-01",note:"",category:"seed",amount
}))));
const raw = source.backup();
await restored.open();
const start = performance.now();
await restored.import(parseBackup(raw,owner));
assert.equal(restored.records.size,3);
assert.equal(JSON.parse(recovery.mirror.getItem(book)).reduce((n,x)=>n+x.amount,0),1200);
assert.equal(Object.values(JSON.parse(recovery.mirror.getItem(ledger))).reduce((n,x)=>n+Number(x.values.cost),0),1200);
assert.equal(JSON.parse(recovery.mirror.getItem("alusathi-transport-account-v2:"+owner))[0].fare,"350");
console.log("Restored 3 keys, 1200 expenses and separate 350 fare in ms",performance.now()-start);
assert.throws(()=>parseBackup(raw,"guest"));
assert.throws(()=>parseBackup(raw.slice(0,-4),owner));
assert.throws(()=>parseBackup(raw.replace("500","900"),owner));
await assert.rejects(separate.import([{key:ledger,value:"broken"}]));
await assert.rejects(store.import([{key:ledger,value:"{}"}]));
await assert.rejects(store.import([{key:book,value:"[]"}]));
await assert.rejects(restored.import([{key:book,value:'[{"amount":-2}]'}]));
