import assert from 'node:assert/strict';
import { refreshShowcaseLots, completeDemoListing, catalogueListings } from '../public/marketplace/market.mjs';
for (const sample of [false, undefined]) {
  const lot = {sample, farmerName:'Farzana Begum', district:'Rangpur', upazila:'Pirganj', variety:'Potatoes'};
  const before = structuredClone(lot);
  assert.deepEqual(refreshShowcaseLots([lot]).map(completeDemoListing), [before]);
}
const missing = completeDemoListing({sample:true,id: 'missing', condition: '', notes: '', packaging: ''});
assert.equal(missing.condition, 'harvested');
for (const field of ['notes','notesBn','packaging','packagingBn']) assert.ok(missing[field]);
const original = {id:'existing', condition:'cold-storage',notes:'Keep my notes',notesBn:'আমার তথ্য',packaging:'Crates',packagingBn:'ঝুড়ি'};
assert.deepEqual(completeDemoListing(original),original);
assert.equal(completeDemoListing({sample:true,notes:'User text'}).notesBn,'User text');
assert.equal(completeDemoListing({sample:true,packagingBn:'নিজের বস্তা'}).packaging,'নিজের বস্তা');
assert.deepEqual(completeDemoListing(missing),missing);
assert.ok(catalogueListings().every(lot=>lot.condition&&lot.notes&&lot.notesBn&&lot.packaging&&lot.packagingBn));
console.log('Demo details: missing fields filled, entered details preserved, migration stable, all sample lots complete.');
