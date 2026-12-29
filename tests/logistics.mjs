import assert from "node:assert/strict";
import { transportCost } from "../public/marketplace/transport.mjs";
import {
  tripProjection,
  sharedFare,
  quote,
  compare,
  reconcile,
  sum,
} from "../src/lib/income.mjs";
const check = assert.equal;
const base = {
  quantityKg: 1000,
  priceKg: 23,
  acceptedPercent: 100,
  payer: "farmer",
  fare: 6000,
  partnerKg: 2000,
  handling: 0,
  other: 0,
  buyerOther: 0,
};
const trip = (changes) => transportCost({ ...base, ...changes });
check(trip({}).freight, 2000);
check(trip({}).savings, 4000);
const loads = ["z", "a", "b"].map((id) => ({
  id,
  quantityKg: 1,
  from: "A",
  to: "B",
  pickup: "tomorrow",
  route: "north",
}));
assert.deepEqual(
  Object.values(sharedFare(100, 3, loads).shares),
  [33.33, 33.34, 33.33]
);
for (const change of [
  { id: "a" },
  { quantityKg: 0 },
  { to: "X" },
  { pickup: "later" },
  { route: "south" },
])
  check(
    sharedFare(100, 3, [{ ...loads[0], ...change }, ...loads.slice(1)]),
    null
  );
check(sharedFare(100, 2, loads), null);
const buyer = { payer: "buyer", partnerKg: 0, fare: 3000 };
check(trip(buyer).buyerDelivered, 26000);
check(trip({ ...buyer, fare: "" }).net, 23000);
check(trip({ ...buyer, fare: null }).buyerDelivered, null);
check(trip({ ...buyer, buyerOther: null }).buyerDelivered, null);
const reject = trip({
  partnerKg: 0,
  fare: 2000,
  handling: 500,
  priceKg: 24,
  acceptedPercent: 95,
});
assert.deepEqual(
  [reject.gross, reject.net, reject.unit, reject.rejectedKg],
  [22800, 20300, 21.37, 50]
);
check(tripProjection({ ...base, fare: null }).net, null);
for (const c of [
  { fare: "" },
  { fare: -1 },
  { fare: true },
  { fare: Infinity },
  { other: NaN },
  { quantityKg: "1.0001" },
  { priceKg: "1e2" },
  { capacityKg: 0 },
  { capacityKg: "bad" },
  { acceptedPercent: 101 },
  { payer: "unknown" },
])
  check(trip(c), null);
check(trip({ quantityKg: "১০০০" }).freight, 2000);
check(trip({ quantityKg: 1, acceptedPercent: 1, partnerKg: 0 }).net, -6000);
const plan = { partnerKg: 0, priceKg: 25, fare: 3000 };
check(trip(plan).profit, null);
check(trip({ ...plan, production: 15000 }).profit, 7000);
check(trip(plan).net, 22000);
const terms = {
  quantity: 1000,
  price: 23,
  fee: 1000,
  loading: 0,
  other: 0,
  transport: "shared",
};
check(quote(terms).net, 22000);
const incompatible = {
  ...terms,
  transport: "buyer",
  method: "cash",
  timing: "pickup",
  quality: "dry",
  date: "2027-01-02",
  gross: 23000,
  net: 22000,
};
check(
  compare(
    [
      {
        state: "ready",
        id: "a",
        start: "2027-01-01",
        end: "2027-01-03",
        expires: "2027-01-03",
        limit: 1000,
        available: 1000,
        terms: incompatible,
      },
    ],
    Date.parse("2027-01-01")
  ).best,
  null
);
const p = {
  payable: 22800,
  balance: 7800,
  paid: 15000,
  refunded: 0,
  corrected: 0,
};
assert.deepEqual(reconcile(p, 2500, 2500), {
  net: 20300,
  cash: 12500,
  balance: 7800,
});
check(reconcile(p, 1000, 1000).net, 21800);
check(reconcile(p, sum([1000, 1000]), 2000).net, 20800);
console.log(
  "PASS freight, accepted quantity, costs, capacity, conflicting payer, settlement"
);
