import assert from "node:assert/strict";
import { calculateBudget } from "../public/marketplace/buyer-budget.mjs";
import { storageBreakEven, estimateOffer, initialData } from "../public/marketplace/market.mjs";
import { offerSummary } from "../public/marketplace/lot-tools.mjs";

// Use the agreed/accepted quantity, as entered in the current buyer calculator.
const values = {budget:"50000", quantity:"950", price:"25", transport:"1000", labour:"0", loading:"0", toll:"0", phone:"0", other:"0"};
const result = calculateBudget(values);
assert.equal(result.potatoes, 23750);
assert.equal(result.total, 24750);
assert.equal(result.unitCost, 26.05);
assert.equal(calculateBudget({...values, transport:""}).total, null);
assert.equal(calculateBudget({...values, transport:null}).total, null);
assert.equal(calculateBudget({...values, transport:"0"}).total, 23750);
assert.equal(result.profit, null);
// Frozen arithmetic for the audit fixture: 475 accepted kg × 25, less 3,500 in fixed costs.
const partial = initialData().offers[1];
assert.deepEqual(estimateOffer(partial, 500), {
  offeredKg: 500, acceptedKg: 475, rejectedKg: 25, gross: 11875, costs: 3500, net: 8375,
});
assert.match(offerSummary(partial, 500, "en"), /you may receive 8,375 taka/);
// Fixed trip costs should not scale when the quantity changes.
assert.deepEqual(estimateOffer(partial, 200), {
  offeredKg: 200, acceptedKg: 190, rejectedKg: 10, gross: 4750, costs: 3500, net: 1250,
});
console.log("marketplace money rules passed");

assert.equal(estimateOffer({...partial,fee:""},500).net,null);
assert.equal(storageBreakEven({quantityKg:1000,priceKg:19.5,months:1,feeKgMonth:1.5,oneTimeCost:500,lossPercent:5}).futurePriceKg,22.64);
