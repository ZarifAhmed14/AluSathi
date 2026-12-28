import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { agentSetup, db, query, rpc, users, worker } from "./settlement-db.mjs";
import { rankRequests, today } from "../server/buyer-match.mjs";
const id = () => crypto.randomUUID(),
  date = today(),
  tomorrow = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
const prefs = {
  version: 1,
  minimum: 17,
  minKg: 300,
  partial: true,
  maxCosts: 5000,
  transport: "buyer",
  timing: "pickup",
};
const lot = {
  id: id(),
  quantityKg: 1000,
  district: "Bogura",
  variety: "Diamant",
  askingPriceKg: 22,
  readyDate: date,
  updatedAt: date,
};
const put = (rules = prefs) =>
  worker("put", {
    id: lot.id,
    lot,
    photos: [],
    client: "local",
    account: users.farmer,
    owner: "isolated",
    terms: rules ? { coordination: rules } : {},
  });
const coord = (role, p_action, p_data, p_key = id()) =>
  rpc(role, "market_coordinate", { p_key, p_action, p_data });
const info = (role) => rpc(role, "market_coordination");
const request = (role, quantity = 600) =>
  coord(role, "request", {
    consent: true,
    name: role,
    quantity,
    district: "Bogura",
    variety: "Diamant",
    date: tomorrow,
  });
async function discover() {
  const run = await worker("pending");
  const { state } = await worker("claim", { id: run });
  state.stage = "outreach";
  state.status = "needs_approval";
  state.leads = rankRequests(lot, await worker("sources", { ready: date }));
  assert.equal(
    await worker("update", { id: run, state, events: [], attempt: state.attempts, expected: "running" }),
    200
  );
  return run;
}
const find = async (role, run) => (await info(role)).dialogs.find((x) => x.run === run);
const action = (role, op, d, extra = {}, key) =>
  coord(role, op, { id: d.id, revision: d.revision, ...extra }, key);
const reply = (role, d, terms, confirm = true, key) => action(role, "reply", d, { terms, confirm }, key);
const terms = {
  quantity: "600",
  price: "22",
  fee: "0",
  other: "0",
  loading: "0",
  transport: "buyer",
  method: "cash",
  timing: "pickup",
  date: tomorrow,
  time: "15:00",
  quality: "standard",
};
const order = async (d) => (await rpc("buyer", "market_book")).orders.find((p) => p.id === d.purchase);
async function act(role, d, p_action, p_data) {
  const p = await order(d);
  await rpc(role, "market_action", { p_action, p_id: p.id, p_version: p.version, p_key: id(), p_data });
  return order(d);
}
try {
  await agentSetup();
  // Stand-ins only in the isolated fixture. Never load a real secret or send HTTP.
  await db.query(`
    create schema cron;
    create schema net;
    create schema vault;
    create table cron.job(jobid bigint, active boolean, schedule text, command text);
    insert into cron.job values (3,true,'','https://alusathi-fieldwatch.vercel.app/api/agent-tick');
    create table vault.decrypted_secrets(name text, decrypted_secret text);
    create function cron.alter_job(bigint, schedule text, command text) returns void language sql as $$
      update cron.job set schedule=$2, command=$3 where jobid=$1
    $$;
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int)
      returns boolean language sql as $$
        select $1='https://alusathi-fieldwatch.vercel.app/api/agent-tick' and
          $2->>'Authorization'='Bearer fixture' and $3='{}' and $4=50000
      $$;
  `);
  const schedule = readFileSync("supabase/coordination_schedule.sql", "utf8");
  await assert.rejects(db.query(schedule), /Missing scheduler credential/);
  await db.query("insert into vault.decrypted_secrets values ('alusathi_scheduler_secret','fixture')");
  await db.query(schedule);
  const job = (await db.query("select schedule,command from cron.job")).rows[0];
  assert.equal(job.schedule, "*/5 * * * *");
  assert.ok(!job.command.includes("fixture"));
  const tick = async () => (await db.query(job.command)).rows.map(r => r.http_post);
  await assert.rejects(query("buyer", "select alusathi_private.agent_tick_due()"), {code:"42501"});
  assert.deepEqual(await tick(), []);
  await assert.rejects(query("other", "select * from alusathi_private.mandates"), { code: "42501" });
  await request("buyer");
  await assert.rejects(coord("other", "request", { consent: false }));
  await put(null);
  assert.deepEqual(await tick(), [true]);
  await discover();
  assert.equal((await info("buyer")).dialogs.length, 0);
  await put();
  const run = await discover();
  const d = await find("buyer", run);
  assert.ok(d);
  assert.equal((await worker("snapshot")).runs.find((x) => x.id === run).status, "internal");
  assert.equal(d.state, "invite");
  assert.ok(!JSON.stringify(await info("buyer")).includes("minimum"));
  assert.equal((await info("other")).dialogs.length, 0);
  await assert.rejects(action("other", "approve", d));
  await assert.rejects(action("buyer", "approve", d));
  const k = id();
  await reply("buyer", d, { price: "20" }, false, k);
  await reply("buyer", d, { price: "20" }, false, k);
  assert.equal((await find("buyer", run)).rounds, 1);
  await reply("buyer", await find("buyer", run), { ...terms, other: "" });
  assert.equal((await find("farmer", run)).state, "clarify");
  await reply("buyer", await find("buyer", run), { other: "0" });
  const ready = await find("farmer", run);
  assert.equal(ready.terms.net, 13200);
  const key = id();
  await Promise.all([
    action("farmer", "approve", ready, {}, key),
    action("farmer", "approve", ready, {}, key),
  ]);
  await assert.rejects(action("farmer", "approve", ready));
  assert.equal((await worker("get", { id: lot.id })).quantityKg, 400);
  const stock = async () => (await rpc("farmer", "market_my_listings")).find(row=>row.id===lot.id);
  assert.equal((await stock()).quantityKg,400);
  assert.equal((await stock()).locked,true);
  assert.equal(JSON.stringify(await stock()).includes("minimum"),false);
  assert.deepEqual(await rpc("other","market_my_listings"),[]);
  assert.deepEqual(await rpc("buyer","market_my_listings"),[]);
  const deal = await find("buyer", run);
  assert.equal((await order(deal)).agreed_value, 13200);
  const income=(await rpc("farmer","market_book")).orders.find(x=>x.id===deal.purchase);
  assert.equal(income.dialog_id,deal.id);
  assert.equal(Number(income.estimate.gross),13200);
  assert.equal((await order(deal)).estimate,null);
  assert.ok(!(await rpc("other","market_book")).orders.some(x=>x.id===deal.purchase));
  console.log(
    "PASS scoped consent, negotiation, missing costs, confidential minimum, concurrent duplicate approval"
  );
  await action("buyer", "propose_time", deal, { date: tomorrow, time: "16:00" });
  await action("farmer", "agree_time", await find("farmer", run));
  assert.ok((await find("buyer", run)).pickup.includes("16:00"));
  await db.query("update alusathi_private.dialogs set pickup=now()-interval '1 day' where id=$1", [deal.id]);
  await tick();
  await tick();
  assert.equal((await find("buyer", run)).history.filter((h) => h.kind === "missed").length, 1);
  await action("buyer", "dispatch", await find("buyer", run));
  await assert.rejects(action("buyer", "cancel", await find("buyer", run)));
  let p = await act("buyer", deal, "collect", { quantity: 550, rejected: 10, date });
  p = await act("farmer", deal, "receive", { target: p.delivery.id });
  assert.equal(p.balance, 11880);
  assert.equal((await worker("list"))[0].quantityKg, 450);
  p = await act("buyer", deal, "pay", { amount: 10000, date, method: "cash" });
  await assert.rejects(act("buyer", deal, "confirm", { target: p.reports[0].id }));
  p = await act("farmer", deal, "confirm", { target: p.reports[0].id });
  assert.equal(p.balance, 1880);
  p = await act("farmer", deal, "open", { reason: "damage", category: "damage" });
  p = await act("buyer", deal, "pay", { amount: 1880, date, method: "cash" });
  p = await act("farmer", deal, "confirm", { target: p.reports[1].id });
  assert.ok(p.disputed && p.stage !== "completed");
  console.log(
    "PASS rescheduling, missed pickup, partial collection, paid balance, dispute blocks completion"
  );
  const restore=(role,order,quantity,key=id(),inspected=true)=>rpc(role,"market_restock",{
    p_id:order.id,p_version:order.version,p_key:key,p_data:{quantity,inspected}
  });
  await assert.rejects(restore("farmer",p,10));
  assert.equal((await stock()).quantityKg,450);
  p=await act("farmer",deal,"withdraw_case",{target:p.cases[0].id,reason:"Checked returned goods"});
  await assert.rejects(restore("farmer",p,10));
  p=await act("farmer",deal,"complete",{});
  for (const role of ["buyer","other","admin"]) await assert.rejects(restore(role,p,6));
  for (const value of [-1,11,0.0001,"NaN",null,""]) await assert.rejects(restore("farmer",p,value));
  await assert.rejects(restore("farmer",p,6,id(),false));
  const recovery=id();
  const twice=await Promise.all([restore("farmer",p,6,recovery),restore("farmer",p,6,recovery)]);
  assert.equal(twice[0],twice[1]);
  await assert.rejects(restore("farmer",p,8,recovery));
  p=await order(deal);
  assert.equal(p.restocked_kg,6);
  assert.equal(p.payable,11880);
  assert.equal(p.balance,0);
  assert.equal(p.events.filter(e=>e.event_type==="restock").length,1);
  assert.equal((await stock()).quantityKg,456);
  assert.equal((await worker("get",{id:lot.id})).quantityKg,456);
  assert.equal((await info("farmer")).sales[0].available,456);
  await assert.rejects(restore("farmer",p,4));
  await assert.rejects(db.query("update public.market_purchases set settled_kg=545 where id=$1", [p.id]),
    /stock already released/);
  assert.equal((await stock()).quantityKg,456);
  console.log("PASS scoped listings and inspected returns, 450 + 6 available, 4 withheld, no duplicate or payment change");
  const originalRequest = (await info("buyer")).requests[0];
  await coord("buyer", "optout", { id: originalRequest.id });
  for (const role of ["buyer", "other", "third"]) await request(role, 1000);
  lot.id = id();
  await put({ ...prefs, transport: "any" });
  const ranked = await discover();
  for (const [role, price, fee] of [
    ["buyer", "24", "5000"],
    ["other", "22", "0"],
    ["third", "23", "2000"],
  ]) {
    const d = await find(role, ranked);
    assert.ok(d);
    await reply(role, d, {
      ...terms,
      price,
      quantity: "1000",
      transport: fee === "0" ? "buyer" : "farmer",
      fee,
    });
  }
  const rankedOffers = (await info("farmer")).dialogs.filter((d) => d.run === ranked);
  assert.deepEqual(
    rankedOffers.map((d) => d.terms.net),
    [22000, 21000, 19000]
  );
  assert.equal(rankedOffers[0].name, "other");
  const results = await Promise.allSettled(rankedOffers.map((d) => action("farmer", "approve", d)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const approved = (await info("farmer")).dialogs.find((d) => d.run === ranked && d.purchase);
  await action(approved.name, "cancel", approved);
  assert.equal((await worker("get", { id: lot.id })).quantityKg, 1000);
  await assert.rejects(action(approved.name, "cancel", approved));
  console.log("PASS A10 A15 A17 22000 > 21000 > 19000, one winner, cancellation releases stock once");
  lot.id = id();
  await put();
  const old = await discover();
  const before = await find("buyer", old);
  await reply("buyer", before, terms);
  const stale = await find("buyer", old);
  lot.askingPriceKg = 23;
  await put();
  await assert.rejects(action("farmer", "approve", stale));
  assert.notEqual(await worker("pending"), old);
  await discover();
  lot.id = id();
  lot.askingPriceKg = 22;
  await put();
  const lease = await worker("pending");
  await worker("claim", { id: lease });
  await db.query(
    "update alusathi_private.agent_lots set updated=now()-interval '3 minutes' where run_id=$1",
    [lease]
  );
  const recovered = await discover();
  assert.equal(lease, recovered);
  const language = { id: (await find("buyer", recovered)).id, revision: 1, account: users.buyer };
  assert.equal(await worker("language", { ...language, account: users.other }), false);
  assert.equal(await worker("language", language), true);
  assert.equal(await worker("language", language), false);
  await reply("buyer", await find("buyer", recovered), { ...terms, quantity: "1200" });
  assert.equal((await find("buyer", recovered)).state, "quantity");
  await reply("buyer", await find("buyer", recovered), terms);
  const first = await find("farmer", recovered);
  await action("farmer", "better", first);
  await assert.rejects(action("farmer", "approve", first));
  for (let i = 0; i < 3; i++) await reply("buyer", await find("buyer", recovered), { price: "20" });
  assert.equal((await find("buyer", recovered)).state, "limit");
  const other = await find("other", recovered);
  await coord("farmer", "revoke", { id: recovered });
  await assert.rejects(reply("other", other, terms));
  assert.equal(await find("other", recovered), undefined);
  console.log(
    "PASS A02 A09 A14 A23 A24 stale terms, expired lease recovery, one language budget, negotiation limits, revoke"
  );
  lot.id = id();
  await put();
  const partial = await discover();
  await reply("buyer", await find("buyer", partial), terms);
  await action("farmer", "approve", await find("buyer", partial));
  const split = await find("buyer", partial);
  p = await act("buyer", split, "collect", { quantity: 600, rejected: 0, date });
  p = await act("farmer", split, "receive", { target: p.delivery.id });
  p = await act("buyer", split, "pay", { amount: 13200, date, method: "cash" });
  p = await act("farmer", split, "partial_receipt", { amount: 10000, target: p.reports[0].id });
  assert.equal(p.balance, 3200);
  assert.equal(p.net, 10000);
  assert.ok(p.disputed);
  await assert.rejects(act("farmer", split, "complete", {}));
  console.log("PASS A20 A21 A22 disputed partial receipt 13200 - 10000 = 3200");
  lot.id = id();
  await put();
  const external = await worker("pending");
  const { state } = await worker("claim", { id: external });
  state.stage = "outreach";
  state.status = "needs_approval";
  state.leads = [{ category: "lead", requestId: originalRequest.id }];
  await worker("update", { id: external, expected: "running", attempt: state.attempts, state, events: [] });
  assert.equal(await find("buyer", external), undefined);
  await assert.rejects(coord("farmer", "approve", { id: external, revision: 1 }));
  await assert.rejects(worker("invite", { id: external, matches: [] }, "wrong"));
  await db.query("update alusathi_private.mandates set checked=now()-interval '31 minutes' where run=$1", [
    external,
  ]);
  assert.deepEqual(await tick(), [true]);
  const queued = await worker("pending");
  assert.equal(queued.id, external);
  const matches = rankRequests(queued.lot, await worker("sources", { run: queued.id }));
  assert.equal(matches.length, 3);
  await worker("invite", { id: queued.id, matches });
  await worker("invite", { id: queued.id, matches });
  assert.deepEqual(await worker("sources", { run: external }), []);
  const late = await find("buyer", external);
  assert.equal(late.history.filter((h) => h.kind === "invite").length, 1);
  await db.query("update alusathi_private.dialogs set expires=now()-interval '1 minute' where id=$1", [
    late.id,
  ]);
  await assert.rejects(reply("buyer", late, terms));
  await tick();
  assert.equal((await find("buyer", external)).state, "expired");
  console.log("PASS A14 A24 A25 deferred match, deduplication and expiration");
  console.log("PASS A07 A27 A28 external leads never bind, unauthorized worker blocked");
} finally {
  await db.end();
}
