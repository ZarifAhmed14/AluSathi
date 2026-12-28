import assert from "node:assert/strict";
import handler from "../api/retail-potato-prices.mjs";
import { observation, evidence } from "../public/marketplace/observations.mjs";
import { linkedCost, freightPreview } from "../src/lib/income.mjs";
const now = Date.now(),
  at = new Date(now).toISOString();
const row = {
  sourceName: "Market",
  sourceId: "test",
  id: "a",
  marketName: "Bogura",
  district: "Bogura",
  variety: "Diamant",
  grade: "A",
  crop: "potato",
  category: "farmgate",
  conditions: "pickup",
  quantityKg: 1000,
  originalUnit: "sack",
  basis: "label",
  conversionKg: "৫০",
  originalMinPrice: "১০০০",
  originalMaxPrice: "১১০০",
  observedAt: at,
};
assert.equal(observation(row).minPricePerKg, 20);
for (const change of [
  { originalUnit: "kg" },
  { basis: "" },
  { conversionKg: "-1" },
  { originalMinPrice: "১১২০" },
  { originalMinPrice: "0" },
  { observedAt: "bad" },
])
  assert.equal(observation({ ...row, ...change }), null);
assert.equal(
  observation({ ...row, observedAt: null }).freshnessStatus,
  "unknown"
);
assert.equal(
  observation({
    ...row,
    observedAt: "2023-01-01T00:00:00.000Z",
    retrievedAt: at,
  }).freshnessStatus,
  "historical"
);
const group = evidence(
  [
    row,
    row,
    { ...row, id: "b", originalMinPrice: 500, originalMaxPrice: 700 },
    { ...row, category: "retail" },
    { ...row, grade: "B", id: "x" },
  ],
  row
);
assert.equal(group.items.length, 2);
assert.ok(group.conflict);
const recent = {
  ...row,
  originalUnit: "kg",
  conversionKg: 1,
  originalMinPrice: 20,
  originalMaxPrice: 20,
};
const retail = {
  ...recent,
  category: "retail",
  originalMinPrice: 35,
  originalMaxPrice: 35,
};
assert.deepEqual(
  evidence([recent, retail], recent).items.map((r) => r.minPricePerKg),
  [20]
);
const weekAgo = {
  ...recent,
  retrievedAt: at,
  observedAt: new Date(now - 604800000).toISOString(),
};
assert.equal(evidence([weekAgo], recent, now).items.length, 0);
assert.equal(observation(weekAgo, now).observedAt, weekAgo.observedAt);
const expenses = ["a", "b"].map((id) => ({ id, amount: 1000 }));
assert.equal(linkedCost(["a", "a"], expenses), 1000);
assert.equal(linkedCost(["a", "b"], expenses), 2000);
assert.equal(linkedCost(["a"], expenses.concat(expenses)), null);
const v = {
  transport: "farmer",
  price: 23,
  quantity: 1000,
  date: at.slice(0, 10),
  fee: 1000,
  loading: 0,
  other: 0,
};
const fare = {
  scope: "A",
  capacity: "1000",
  provider: "local",
  destination: "D",
  at,
  until: new Date(now + 86400000).toISOString(),
  fare: 1500,
};
assert.equal(freightPreview(fare, "A", v).net, 21500);
assert.equal(v.fee, 1000);
for (const change of [
  { scope: "B" },
  { until: at },
  { capacity: 999 },
  { capacity: "" },
  { destination: "" },
])
  assert.equal(freightPreview({ ...fare, ...change }, "A", v), null);
const old = globalThis.fetch,
  clock = Date.now;
let requests = 0,
  failed = false;
globalThis.fetch = async (url) => {
  requests++;
  if (failed || url.includes("pathao")) throw new Error("timeout");
  if (url.includes("agora"))
    return new Response("Potato red loose per 500 gm ৳ 16 Add");
  return new Response("unavailable", { status: 503 });
};
async function get() {
  let feed;
  await handler(
    { method: "GET" },
    {
      setHeader() {},
      end(body) {
        feed = JSON.parse(body);
      },
    }
  );
  return feed;
}
try {
  const [a, b] = await Promise.all([get(), get()]);
  assert.deepEqual(a, b);
  assert.equal(requests, 9);
  assert.equal(a.prices["agora-red"], 32);
  assert.equal(a.observations["meena-regular"].freshnessStatus, "unavailable");
  failed = true;
  Date.now = () => now + 90000;
  const c = await get();
  assert.equal(c.prices["agora-red"], null);
  assert.equal(c.observations["agora-red"].observedAt, a.checkedAt);
  assert.equal(c.observations["agora-red"].freshnessStatus, "stale");
} finally {
  globalThis.fetch = old;
  Date.now = clock;
}
console.log(
  "PASS market observations, provider isolation, expiry, scope and unique expenses"
);
