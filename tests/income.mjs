import assert from "node:assert/strict";
import { sale, allocate, storage, reconcile, difference, compare, sum } from "../src/lib/income.mjs";
const check = assert.equal;
const a = sale(1000, 23, [1000], 16000);
assert.deepEqual(a, { gross: 23000, cost: 1000, net: 22000, unit: 22, profit: 6000, floor: 17, perKg: 6 });
check(sale(1000, 16, [1000], 16000).profit, -1000);
check(sale(1000, 23, [1000]).profit, null);
check(sale(1, 1, [""]).net, null);
check(sale(1, 1, [0]).net, 1);
check(sale("১.০০৫", "১", [0]).gross, 1.01);
check(sale(3, 100, [10], 90, 10).floor, 37.04);
check(sale(3, 100, [10], 90, 10).net, 260);
for (const x of [null, undefined, "", -1, "1.001", NaN, Infinity, "1e2"]) check(sale(10, 22, [x]).net, null);
check(sale(0, 22, [0]), null);
check(sum([0.1, 0.2]), 0.3);
const rows = [
  { id: "x", kg: 1000 },
  { id: "y", kg: 9000 },
];
check(allocate(160000, 10000, rows.slice(0, 1)).left, 144000);
check(allocate(160000, 10000, [...rows, ...rows]).shares.x, 16000);
check(allocate(150000, 10000, rows).shares.y, 135000);
check(allocate(160000, 9999, rows), null);
const now = sale(1000, 20, [500]);
const later = storage(now.net, 1000, 23, 5, [1500, 500]);
assert.deepEqual(later, { kg: 950, gross: 21850, net: 19850, delta: 350, floor: 22.64 });
check(storage(now.net, 1000, 22, 5, [1500, 500]).delta < 0, true);
check(storage(now.net, 1000, 23, 10, [1500, 500]).delta < 0, true);
check(storage(now.net, 1000, "", 5, [1500, 500]), null);
const order = {
  kg: 580,
  payable: 12760,
  paid: 10000,
  refunded: 0,
  corrected: 0,
  balance: 2760,
  pending: 2760,
};
assert.deepEqual(reconcile(order, 400, 400), { net: 12360, cash: 9600, balance: 2760 });
check(reconcile({ ...order, refunded: 100 }, 400, 400).cash, 9500);
check(difference(22000, 20000).percent, 10);
check(difference(22000, null), null);
for (let i = 1; i <= 500; i++) {
  const value = sale(i, 22, [i]);
  assert.ok(
    value.net <= value.gross && sale(i, 22, [i + 1]).net <= value.net && sale(i, 23, [i]).gross >= value.gross
  );
  const pool = allocate(
    i / 100,
    3,
    ["a", "b", "c"].map((id) => ({ id, kg: 1 }))
  );
  check(sum(Object.values(pool.shares)), i / 100);
}

const bid = (id, kg, price, cost, changes = {}) => ({
  id,
  run: "lot",
  location: "Rangpur",
  variety: "Diamant",
  available: 1000,
  limit: kg,
  state: "ready",
  start: "2027-01-01",
  end: "2027-01-03",
  expires: "2027-01-02T00:00:00Z",
  pickup: id + " slot",
  terms: {
    quantity: kg,
    price,
    fee: cost,
    loading: 0,
    other: 0,
    transport: cost ? "farmer" : "buyer",
    quality: "clean",
    method: "cash",
    timing: "pickup",
    date: "2027-01-02",
    gross: kg * price,
    net: kg * price - cost,
    ...changes,
  },
});
const time = Date.parse("2027-01-01T00:00:00Z");
const local = bid("Local", 1000, 20, 0),
  dhaka = bid("Dhaka", 1000, 24, 5000),
  raj = bid("Raj", 1000, 23, 1000);
const partial = bid("A", 600, 24, 1200),
  whole = bid("B", 1000, 21, 0),
  rest = bid("C", 400, 22, 400);
const laterBid = bid("Deferred", 1000, 21, 0, { timing: "7days" });
const cases = [
  ["A", [local, dhaka, raj], "Dhaka", "Raj", 22000, null, 3000],
  ["B", [partial, whole, rest], "A", "B", 21000, 21600, null],
  ["partial only", [partial, whole], "A", "B", 21000, null, null],
  ["same winner", [local, whole], "B", "B", 21000, null, 0],
  ["payment delay", [local, laterBid], "Deferred", "Deferred", 21000, null, 0],
  ["missing freight", [local, bid("Unknown", 1000, 27, null)], "Unknown", null, null, null, null],
  ["tie", [whole, laterBid], "B", "B", 21000, null, 0],
  ["storage charge", [local, bid("Store", 1000, 22, 2500)], "Store", "Local", 20000, null, 500],
  [
    "rejected stock",
    [
      { ...whole, available: 600 },
      { ...partial, available: 600 },
    ],
    "A",
    "A",
    13200,
    null,
    0,
  ],
  [
    "different grade",
    [local, bid("Premium", 1000, 25, 0, { quality: "premium" })],
    "Premium",
    null,
    null,
    null,
    null,
  ],
];
for (const [name, bids, advertised, winner, value, bundle, gain] of cases) {
  const { rows, best, pair } = compare(bids, time);
  const top = bids
    .filter((b) => b.available >= b.terms.quantity)
    .sort((x, y) => y.terms.price - x.terms.price)[0];
  check(top.id, advertised);
  check(best?.id ?? null, winner);
  check(best?.terms.net ?? null, value);
  check(pair?.net ?? null, bundle);
  const delta = best?.terms.quantity === top.terms.quantity ? difference(value, top.terms.net).delta : null;
  check(delta, gain);
  console.log(name, top.id, best?.id ?? "clarify", value, bundle, delta);
  assert.deepEqual(compare(bids, time).rows, rows);
}
check(compare([local, laterBid], time, "pickup").best.id, "Local");
check(compare([local], Date.parse(local.expires)).best, null);
check(compare([partial, { ...rest, limit: 399 }], time).pair, null);
check(compare([partial, { ...rest, pickup: partial.pickup }], time).pair, null);
check(compare([partial, rest], time).pair.net - 21000, 600);
check(compare([local, dhaka, raj], time).best.terms.net - local.terms.net, 2000);
check(
  compare(
    [partial, rest].map((d) => ({ ...d, available: 999 })),
    time
  ).pair,
  null
);
check(compare([{ ...partial, end: "2026-12-30" }], time).best, null);

check(compare([partial, rest], time, "net", { minKg: 500 }).pair, null);
check(compare([partial, rest], time, "net", { partial: false }).best, null);
check(compare([bid("Shared", 1000, 22, 250, { transport: "shared" })], time).best.terms.net, 21750);
check(compare([bid("Shared", 1000, 22, null, { transport: "shared" })], time).best, null);

check(compare([partial, partial, rest], time).rows.length, 2);
check(compare([local, whole], time, "buyer").best.id, "B");
check(compare([partial, whole], time, "full").best.id, "B");
check(
  allocate(1, 1, [
    { id: "x", kg: 1 },
    { id: "x", kg: 2 },
  ]),
  null
);
check(reconcile({ ...order, corrected: 500 }, null, null).cash, null);
check(reconcile({ ...order, corrected: 500 }, 400, 400).cash, 9100);
check(sale(1000, 23, [1000], 16000).profit, 6000);

const longList=[whole,partial,...Array.from({length:12},(_,i)=>bid("small-"+i,700,16,0)),rest];
assert.equal(compare(longList,time).pair.net,21600,"Find complementary offers beyond the first twelve");

const {splitComparison,comparisonBasis}=await import("../src/lib/income.mjs");
const pair=compare([partial,rest,whole],time).pair;
assert.equal(splitComparison(pair,whole).extra,600);
assert.deepEqual(splitComparison(pair,partial),{quantity:1000,left:400,extra:null});
assert.equal(splitComparison(pair,{...whole,terms:{...whole.terms,timing:"7days"}}).extra,null);
const basis=(change={},cost=100)=>comparisonBasis("lot",whole.terms,{approved_pickup:"2027-01-02T15:00",variety:"Diamant",kg:1000,...change},cost);
for(const change of [{proposed:"later"},{proposed:null,version:7},{paid:1500}]) assert.equal(basis(change),basis());
for(const change of [{approved_pickup:"2027-01-03T15:00"},{settled_price:19},{kg:950},{corrected:20},{method:"bank"},{variety:"other"}])assert.notEqual(basis(change),basis());
assert.notEqual(basis({},101),basis());
