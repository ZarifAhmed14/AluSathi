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
