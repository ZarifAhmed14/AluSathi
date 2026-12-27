import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, query, rpc, setup, users } from "./settlement-db.mjs";
const book = (role) => rpc(role, "market_book");
const trade = (role, p_action, p_data) =>
  rpc(role, "market_trade", { p_action, p_key: randomUUID(), p_data });
const act = (role, p, p_action, p_data = {}, p_key = randomUUID()) =>
  rpc(role, "market_action", { p_action, p_key, p_data, p_id: p.id, p_version: p.version });
const read = async (p, role = "buyer") => (await book(role)).orders.find((x) => x.id === p.id);
const step = async (role, p, action, data, key) => {
  await act(role, p, action, data, key);
  return read(p);
};
const pass = (label) => console.log("PASS", label);
const reason = "ওজন আবার দেখুন";
try {
  await setup();
  const date = (await book("farmer")).today;
  const payment = (amount, method = "cash") => ({ amount, method, date });
  async function purchase(rejected = 20, owner = "farmer") {
    const lot = await trade(owner, "list", { variety: "Diamant", district: "Rangpur", quantity: 1000 });
    const id = await trade("buyer", "offer", {
      lot,
      price: 22,
      quantity: 600,
      date,
      method: "cash",
      timing: "pickup",
    });
    await assert.rejects(trade("other", "accept", { id, version: 1 }));
    await trade(owner, "accept", { id, version: 1 });
    let p = (await book(owner)).orders.find((x) => x.offer_id === id);
    assert.equal(p.agreed_quantity_kg * p.price_kg, 13200);
    assert.equal((await book("buyer")).lots.find((x) => x.id === lot).available, 400);
    await assert.rejects(act("buyer", p, "pay", payment(1)));
    p = await step("buyer", p, "collect", { quantity: 600, rejected, date });
    await assert.rejects(act("buyer", p, "receive", { target: p.delivery.id }));
    return step(owner, p, "receive", { target: p.delivery.id });
  }
  let p = await purchase();
  assert.equal(p.payable, 12760);
  assert.deepEqual(p.buyer, { completed: 0, reviews: 0, average: null });
  pass("T12 T27 T36 agreement, reservation, confirmed delivery, neutral rating");
  await assert.rejects(act("farmer", p, "pay", payment(1)));
  for (const amount of [0, -1, 0.001, 12761, "NaN", "Infinity", "bad", null])
    await assert.rejects(act("buyer", p, "pay", payment(amount)));
  pass("T11 invalid money");
  const key = randomUUID(),
    initial = p;
  p = await step("buyer", p, "pay", { ...payment(10000), balance: 1 }, key);
  assert.equal(p.balance, 12760);
  await act("buyer", initial, "pay", { ...payment(10000), balance: 1 }, key);
  await assert.rejects(act("buyer", p, "pay", payment(1), key));
  await assert.rejects(act("buyer", p, "pay", payment(1)));
  assert.equal((await read(p)).reports.length, 1);
  const confirm = { target: p.reports[0].id };
  await assert.rejects(act("buyer", p, "confirm", confirm));
  const results = await Promise.allSettled([
    act("farmer", p, "confirm", confirm),
    act("farmer", p, "confirm", confirm),
  ]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  p = await read(p);
  assert.equal(p.balance, 2760);
  await assert.rejects(act("farmer", p, "confirm", confirm));
  await assert.rejects(act("buyer", initial, "pay", payment(1)));
  await assert.rejects(act("buyer", p, "complete"));
  pass("T02 T07 T09 T10 two independent PostgreSQL connections, one confirmation");
  const pay = async (order, amount, method = "cash") => {
    const reported = await step("buyer", order, "pay", payment(amount, method));
    return step("farmer", reported, "confirm", { target: reported.reports.at(-1).id });
  };
  p = await pay(p, 2760);
  assert.equal(p.balance, 0);
  assert.equal(p.reports.length, 2);
  assert.equal(p.events.filter((x) => x.event_type === "confirm").length, 2);
  assert.deepEqual((await read(p, "farmer")).events, p.events);
  p = await step("farmer", p, "complete");
  assert.equal(p.stage, "completed");
  pass("T03 T29 T30 both payments preserved");
  p = await step("buyer", p, "review", { rating: 5, reason });
  await assert.rejects(act("buyer", p, "review", { rating: 4 }));
  await assert.rejects(act("other", p, "review", { rating: 2 }));
  await assert.rejects(act("farmer", p, "review", { rating: 6 }));
  assert.equal(p.seller.average, 5);
  const target = p.reviews[0].id;
  p = await step("farmer", p, "flag", { target, reason });
  assert.equal(p.seller.reviews, 0);
  await assert.rejects(act("admin", p, "moderate", { target, decision: "hidden" }));
  p = await step("admin", p, "moderate", { target, decision: "hidden", reason });
  assert.equal(p.seller.reviews, 0);
  pass("T25 T26 reviews, flags and moderation");
  let cash = await purchase(0);
  cash = await pay(cash, 13200);
  assert.equal(cash.net, 13200);
  pass("T01 full cash");
  let d = await step("buyer", cash, "open", { category: "damage", reason, quantity: 20 });
  const damage = { target: d.cases[0].id };
  await assert.rejects(act("buyer", d, "open", { category: "damage", reason }));
  await assert.rejects(act("buyer", d, "complete"));
  await assert.rejects(act("buyer", d, "review", { rating: 4 }));
  await assert.rejects(act("other", d, "attach", { ...damage, pixels: "A".repeat(307200) }));
  await assert.rejects(act("buyer", d, "attach", { ...damage, pixels: "<script>" }));
  d = await step("buyer", d, "attach", { ...damage, pixels: "A".repeat(307200) });
  const photo = d.cases[0].photos[0].id;
  const getPhoto = (role) => rpc(role, "market_photo", { p_photo: photo });
  assert.equal(await getPhoto("other"), null);
  for (const role of ["farmer", "buyer", "admin"])
    assert.equal(Buffer.from(await getPhoto(role), "base64").length, 230400);
  assert.equal((await book("other")).orders.length, 0);
  for (const sql of [
    "select * from market_evidence",
    "update market_disagreements set state='resolved'",
    "delete from market_history",
    "update market_payment_reports set amount=1",
    "update market_purchases set stage='completed'",
  ])
    await assert.rejects(query("buyer", sql), { code: "42501" });
  assert.equal(await query("other", "select count(*)::int as value from market_purchases"), 0);
  pass("T14 T16 T17 photo privacy and direct write controls");
  await assert.rejects(act("buyer", d, "reply", { ...damage, reason }));
  d = await step("farmer", d, "reply", { ...damage, reason });
  const proposal = { ...damage, quantity: 580, reason };
  await assert.rejects(act("other", d, "propose", { ...proposal, role: "admin" }));
  await assert.rejects(act("admin", d, "propose", { ...damage, quantity: 580 }));
  d = await step("admin", d, "propose", proposal);
  d = await step("farmer", d, "decline", { ...damage, reason });
  assert.equal(d.cases[0].state, "escalated");
  d = await step("admin", d, "propose", proposal);
  d = await step("buyer", d, "agree", damage);
  await assert.rejects(act("buyer", d, "agree", damage));
  assert.equal(d.payable, 13200);
  d = await step("farmer", d, "agree", damage);
  assert.equal(d.payable, 12760);
  assert.equal(d.paid, 13200);
  assert.equal(d.credit, 440);
  await assert.rejects(act("buyer", d, "agree", damage));
  await assert.rejects(act("buyer", d, "complete"));
  await assert.rejects(act("farmer", d, "refund", payment(441)));
  d = await step("farmer", d, "refund", payment(440));
  assert.equal(d.credit, 440);
  d = await step("buyer", d, "confirm", { target: d.reports.at(-1).id });
  assert.equal(d.credit, 0);
  assert.equal(d.paid, 13200);
  d = await step("buyer", d, "erase", { ...damage, photo });
  assert.equal(await getPhoto("admin"), null);
  pass("T18 T19 T20 T21 T23 T24 double approval, escalation, refund and deletion");
  let x = await purchase();
  await db.query("update market_purchases set due_on=current_date-1 where id=$1", [x.id]);
  assert.equal((await read(x)).overdue, true);
  x = await step("buyer", x, "pay", { ...payment(500, "bKash"), reference: "TEST11111234" });
  assert.equal(x.reports[0].suffix, "1234");
  assert.ok(!JSON.stringify(x).includes("TEST1111"));
  x = await step("farmer", x, "discrepancy", { target: x.reports[0].id, reason });
  assert.equal(x.net, 0);
  assert.equal(x.disputed, true);
  x = await pay(x, 500, "bank");
  assert.equal(x.balance, 12260);
  x = await step("buyer", x, "open", { category: "weight", reason, quantity: 20 });
  x = await step("farmer", x, "open", { category: "missing", reason, amount: 12260 });
  const overdue = x.cases[0].id;
  await db.query("update market_disagreements set deadline=now()-interval '1 hour' where id=$1", [overdue]);
  assert.equal((await read(x, "admin")).cases[0].expired, true);
  x = await step("buyer", x, "escalate", { target: overdue, reason });
  assert.equal(x.cases[0].state, "escalated");
  let y = await purchase();
  y = await pay(y, 300, "Rocket");
  const correction = y.reports[0].id;
  y = await step("buyer", y, "open", { category: "confirmation", reason });
  const adjust = { target: y.cases[0].id, reason };
  y = await step("farmer", y, "reply", adjust);
  y = await step("admin", y, "propose", { ...adjust, correction });
  y = await step("buyer", y, "agree", adjust);
  assert.equal(y.net, 300);
  y = await step("farmer", y, "agree", adjust);
  assert.equal(y.net, 0);
  assert.equal(y.paid, 300);
  assert.equal(y.balance, 12760);
  y = await step("buyer", y, "open", { category: "price", reason });
  const change = { target: y.cases[0].id, reason };
  y = await step("farmer", y, "reply", change);
  y = await step("admin", y, "propose", { ...change, price: 21.5 });
  y = await pay(y, 200);
  await assert.rejects(act("buyer", y, "agree", change));
  y = await step("admin", y, "propose", { ...change, price: 21.5 });
  y = await step("farmer", y, "agree", change);
  y = await step("buyer", y, "agree", change);
  assert.equal(y.agreed_value, 13200);
  assert.equal(y.balance, 12270);
  pass("T23 immutable receipt reversal, stale proposal and adjusted price");
  const cancel = await purchase();
  await db.query("update market_purchases set stage='cancelled' where id=$1", [cancel.id]);
  await assert.rejects(act("buyer", cancel, "review", { rating: 5 }));
  await assert.rejects(act("buyer", cancel, "pay", payment(5)));
  const refTest = await purchase();
  const refData = { ...payment(1, "Nagad"), reference: "TEST000000" };
  const first = await step("buyer", refTest, "pay", refData);
  const received = await step("farmer", first, "confirm", { target: first.reports[0].id });
  await assert.rejects(act("buyer", received, "pay", refData), { code: "23505" });
  const otherCase = await step("buyer", received, "open", { category: "other", reason });
  const withdrawn = await step("buyer", otherCase, "withdraw_case", {
    target: otherCase.cases[0].id,
    reason,
  });
  assert.equal(withdrawn.disputed, false);
  pass("Cancellation, duplicate external reference and withdrawal");
  const rejected = await step("farmer", await purchase(600), "complete");
  assert.equal(rejected.payable, 0);
  await rpc("farmer", "market_restock", {
    p_id: rejected.id, p_version: rejected.version, p_key: randomUUID(),
    p_data: { quantity: 0, inspected: true },
  });
  assert.equal((await read(rejected)).restocked_kg, 0);
  assert.equal((await book("buyer")).lots.find(x => x.id === rejected.lot_id).available, 400);
  pass("Full rejection, no payable amount and no unsafe stock released");
  const own = await purchase(0, "admin");
  const opened = await step("buyer", own, "open", { reason, category: "weight" });
  const ownCase = { target: opened.cases[0].id, reason };
  const replied = await step("admin", opened, "reply", ownCase);
  await assert.rejects(act("admin", replied, "propose", ownCase));
  pass("T04 T05 T06 T08 T13 T15 T22 T28 deadline, dispute, self-adjudication blocked");
} finally {
  await db.end();
}
