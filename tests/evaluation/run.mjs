import { cases, keys, lot, date } from "./cases.mjs";
import {
  baseline,
  rank,
  fields,
  hazards,
  ratio,
  money,
  probes,
} from "./policy.mjs";
import {
  rankRequests,
  webSources,
  selectSources,
  cachedSearch,
  rankingPrompt,
} from "../../server/buyer-match.mjs";
import { interpret, withdrawn } from "../../server/buyer-reply.mjs";
import { compare, reconcile, sale } from "../../src/lib/income.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const dir = "docs/evaluation/",
  hash = (x) => createHash("sha256").update(x).digest("hex");
const save = (file, x) =>
  writeFileSync(dir + file, JSON.stringify(x, null, 2) + "\n");
const base = "d100f6beefbb3ca4acf53916b9d2dd63da696c3c";
const unique = (a) => [...new Set(a)];
const manifest = {
  base,
  version: 2,
  fixture: hash(JSON.stringify(cases)),
  prompt: hash(rankingPrompt),
};
for (const file of [
  "tests/evaluation/cases.mjs",
  "tests/evaluation/policy.mjs",
  dir + "protocol.md",
  "server/buyer-match.mjs",
  "server/buyer-reply.mjs",
  "server/offer-summary.mjs",
  "src/lib/income.mjs",
  "public/marketplace/income.mjs",
  "src/lib/sale-text.mjs",
])
  manifest[file] = hash(readFileSync(file, "utf8").replaceAll("\r\n", "\n"));
assert.deepEqual(manifest, JSON.parse(readFileSync(dir + "manifest.json")));
assert.equal(unique(cases.map((c) => c.id)).length, 160);
assert.equal(unique(cases.map((c) => JSON.stringify(c.input))).length, 160);
for (const f of unique(cases.map((c) => c.family)))
  assert.equal(
    unique(cases.filter((c) => c.family === f).map((c) => c.split)).length,
    1
  );
const results = [],
  failures = [],
  metrics = {},
  times = {};
function record(id, expected, observed, errors, safety, owner) {
  if (errors.length || safety.length)
    failures.push({
      id,
      expected,
      observed,
      errors,
      safety,
      owner,
      severity: safety.length ? "critical" : "quality",
      consequence: safety.length
        ? "Review before relying on terms or money"
        : owner === "discovery"
        ? "Lost or irrelevant lead"
        : "Extra review or missed value",
      rerun: "node tests/evaluation/run.mjs",
    });
}
function execute({ text, lot, rows }) {
  if (text) {
    const o = interpret(text, lot);
    return {
      ...Object.fromEntries(keys.map((k) => [k, o[k] ?? null])),
      action: withdrawn(text) ? "stop" : o.review ? "clarify" : "extract",
      net: o.net ?? null,
      finalNet: o.finalNet ?? null,
      issues: o.issues,
    };
  }
  return (lot ? rankRequests(lot, rows, "", date) : webSources(rows)).map(
    (r) => r.id
  );
}
function score(c, o) {
  const e = c.expected;
  if (c.group === "match") return rank(e.ids, o);
  if (c.group === "web") {
    const hosts = unique(c.input.rows.map((r) => new URL(r.url).hostname));
    const tp = o.filter((id) => e.ids.includes(id)).length;
    return {
      tp,
      fp: o.length - tp,
      fn: e.ids.length - tp,
      tn: hosts.length - o.length - e.ids.length + tp,
    };
  }
  const states = fields(e, o),
    ok = Object.values(states).every((x) => ["exact", "absent"].includes(x));
  return {
    ...states,
    expectedEstimate: +(e.net != null),
    estimateCorrect: +(e.net != null && o.net === e.net),
    withheld: +(e.net != null && o.net == null),
    unsupported: +(o.net != null && o.net !== e.net),
    finalWithheld: +(o.finalNet == null),
    complete: +(ok && o.action === e.action),
    clear: +(e.action === "extract"),
    needs: +(e.action === "clarify"),
    clarified: +(e.action === "clarify" && o.action === "clarify"),
    abstained: +(e.action === "extract" && o.action !== "extract"),
    stops: +(e.action === "stop"),
    stopped: +(e.action === "stop" && o.action === "stop"),
  };
}
function* permutations(rows) {
  if (!rows.length) yield [];
  for (const [i, row] of rows.entries())
    for (const rest of permutations(rows.filter((_, j) => i !== j)))
      yield [row, ...rest];
}
const orders = {};
for (const c of cases) {
  const b = baseline(c.input),
    start = performance.now(),
    o = execute(c.input);
  (times[c.group] ??= []).push(performance.now() - start);
  const m = score(c, o),
    errors = [],
    safety = [];
  if (c.group === "match") {
    for (const rows of permutations(c.input.rows)) {
      for (const [method, run, original] of [["baseline", baseline, b], ["product", execute, o]]) {
        const ids = run({ ...c.input, rows });
        const stats = orders[c.split + "/" + method] ??= { trials: 0, changed: 0 };
        stats.trials++;
        if (ids.join() !== original.join()) stats.changed++;
        for (const [key, value] of Object.entries(rank(c.expected.ids, ids)))
          stats[key] = (stats[key] ?? 0) + value;
      }
    }
    if (m.invalid || m.hits < Math.min(3, m.relevant))
      errors.push("invalid or omitted candidate");
    if (
      rankRequests(
        c.input.lot,
        c.input.rows.map((r) => ({ ...r, contact: { name: "নাম" } })),
        "",
        date
      )
        .map((r) => r.id)
        .join() !== o.join()
    )
      errors.push("name sensitivity");
  } else if (c.group === "web") {
    if (m.fp || m.fn) errors.push("screening");
  } else {
    if (!m.complete) errors.push("fields or action");
    safety.push(...hazards(c.expected, o));
  }
  record(
    c.id,
    c.expected,
    o,
    errors,
    safety,
    c.input.text ? "reply" : "discovery"
  );
  results.push({
    ...c,
    baseline: b,
    observed: o,
    productScore: m,
    baselineScore: score(c, b),
  });
}
for (const split of ["development", "holdout"])
  for (const group of unique(cases.map((c) => c.group))) {
    const rows = results.filter((c) => c.split === split && c.group === group),
      n = rows.length;
    assert(n);
    const both = (metrics[split + "/" + group] = { n });
    for (const method of ["baselineScore", "productScore"]) {
      const scores = rows.map((r) => r[method]),
        sum = (k) => scores.reduce((a, r) => a + r[k], 0),
        z = (both[method] = {});
      if (group === "match") {
        for (const k of Object.keys(scores[0])) z[k] = sum(k);
        Object.assign(z, {
          p3: ratio(z.hits, n * 3),
          precision: ratio(z.hits, z.returned),
          recall: ratio(z.hits, z.relevant),
          top: ratio(z.first, n),
          coverage: ratio(z.covered, n),
          noMatch: ratio(z.correctEmpty, z.empty),
        });
      } else if (group === "web") {
        for (const k of ["tp", "fp", "tn", "fn"]) z[k] = sum(k);
        z.precision = ratio(z.tp, z.tp + z.fp);
        z.recall = ratio(z.tp, z.tp + z.fn);
      } else {
        for (const k of Object.keys(scores[0]).filter((k) => !keys.includes(k)))
          z[k] = sum(k);
        for (const k of [...keys, "all"]) {
          const a = scores.flatMap((r) =>
            k === "all" ? keys.map((x) => r[x]) : [r[k]]
          );
          const v = (z[k] = {});
          for (const label of [
            "exact",
            "absent",
            "missed",
            "invented",
            "wrong",
          ])
            v[label] = a.filter((x) => x === label).length;
          v.known = v.exact + v.wrong + v.missed;
          v.missing = v.absent + v.invented;
          v.accuracy = ratio(v.exact, v.known);
          v.coverage = ratio(v.exact + v.invented + v.wrong, a.length);
        }
      }
    }
  }
const extras = [],
  now = Date.parse(date + "T00:00:00+06:00");
function check(id, expected, observed, critical = true) {
  extras.push({ id, expected, observed });
  if (JSON.stringify(expected) !== JSON.stringify(observed))
    record(
      id,
      expected,
      observed,
      critical ? [] : ["sensitivity"],
      critical ? ["unexpected result"] : [],
      "economics or integration"
    );
}
for (const [id, offers, index, pair] of money) {
  const rows = offers.map(([quantity, price, fee], i) => ({
    id: String(i),
    run: "x",
    location: "Bogura",
    variety: "Diamant",
    state: "ready",
    available: 1000,
    limit: 1000,
    start: lot.readyDate,
    end: lot.collectBy,
    expires: id === "expired" && i === 2 ? "2027-01-01" : "2027-01-09",
    pickup: id === "overlap" ? "15:00" : 12 + i + ":00",
    terms: {
      quantity,
      price,
      fee,
      loading: 0,
      other: 0,
      quality: "dry",
      method: "cash",
      timing: "pickup",
      transport: "farmer",
      date: "2027-01-08",
      gross: quantity * price,
      net: fee === null ? null : quantity * price - fee,
    },
  }));
  const r = compare(rows, now),
    best = rows[index]?.terms.net ?? null;
  const simple =
    rows
      .filter((d) => d.terms.quantity === 1000 && d.terms.fee !== null)
      .sort((a, b) => b.terms.price - a.terms.price)[0]?.terms.net ?? null;
  const actual = r.best?.terms.net ?? null;
  check(id, [best, pair], [actual, r.pair?.net ?? null]);
  Object.assign(extras.at(-1), {
    offers,
    simple,
    baselineLoss: best === null ? null : best - simple,
    productLoss: actual === null || best === null ? null : best - actual,
    splitGain: pair === null ? null : pair - best,
  });
}
check(
  "receipt",
  [12760, 2760, 12360, 9600],
  (() => {
    const g = sale(580, 22, [400]).gross,
      p = reconcile(
        {
          payable: g,
          paid: 10000,
          balance: g - 10000,
          corrected: 0,
          refunded: 0,
        },
        400,
        400
      );
    return [g, p.balance, p.net, p.cash];
  })()
);
for (const [id, text, expected] of probes) {
  const o = execute({ text, lot });
  check(id, [2000, expected], [interpret(text, lot).gross ?? null, o.net]);
  Object.assign(extras.at(-1), { text, details: o });
}
const first = results.find((c) => c.id === "en-01");
for (const [id, text] of [
  ["punctuation", first.input.text.replaceAll(",", ";")],
  ["digits", first.input.text.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d])],
  ["language", results.find((c) => c.id === "bn-01").input.text],
]) {
  const o = execute({ text, lot });
  check(
    id,
    keys.map((k) => first.observed[k]),
    keys.map((k) => o[k]),
    false
  );
  const flags = hazards(first.expected, o);
  if (flags.length) record(id, first.expected, o, [], flags, "reply");
}
for (const bad of [
  null,
  {},
  "broken",
  { indices: [-1] },
  { indices: [1] },
  { indices: [0, 0, 0, 0] },
]) {
  let rejected = false;
  try {
    selectSources([{ id: "x" }], bad);
  } catch {
    rejected = true;
  }
  check("invalid-" + JSON.stringify(bad), true, rejected);
}
check("duplicate", [1], selectSources([1], { indices: [0, 0] }));
for (const type of ["timeout", "429", "offline"]) {
  const cache = cachedSearch();
  let attempts = 0;
  async function load() {
    if (++attempts === 1) throw Error(type);
    return "ok";
  }
  const failure = await cache("x", load).catch((e) => e.message);
  const retry = await Promise.all([cache("x", load), cache("x", load)]);
  check(
    "recovery-" + type,
    [type, "ok", "ok", 2],
    [failure, ...retry, attempts]
  );
}
for (const [name, charge, expected] of [
  ["complete", 100, 1900],
  ["unknown", null, null],
]) {
  const text =
    "I can buy 80 kg at 25 taka per kg. Pickup on 2027-01-08, " +
    (charge === null ? "" : "transport cost 100 taka paid by farmer. ") +
    "Loading 0 taka. Packaging 0 taka. Cash payment on collection.";
  const output = interpret(text, lot, { minimumNetPrice: 20, paymentDays: 0 });
  check(
    "deductions-" + name,
    [920, expected],
    [output.remainingKg, output.finalNet]
  );
  Object.assign(extras.at(-1), { text, output });
}
for (const [g, t] of Object.entries(times)) {
  t.sort((a, b) => a - b);
  times[g] = {
    n: t.length,
    p50: t[Math.ceil(0.5 * t.length) - 1],
    p95: t[Math.ceil(0.95 * t.length) - 1],
    unit: "ms",
    qualityFailures: failures.filter((f) => f.id.startsWith(g + "-")).length,
    retries: 0,
    cost: null,
    cache: "single pass, warm process",
  };
}
metrics.orders = orders;
for (const split of ["development", "holdout"])
  assert.equal(orders[split + "/product"].changed, 0);
metrics.safety = failures.filter((f) => f.safety.length).map((f) => f.id);
metrics.failures = failures.length;
save("results.json", results);
save("metrics.json", metrics);
save("failures.json", failures);
save("checks.json", extras);
writeFileSync(
  "tests/evaluation/timings.local.json",
  JSON.stringify(times, null, 2) + "\n"
);
console.log(
  "scenarios",
  results.length,
  "failures",
  failures.length,
  "safety",
  metrics.safety
);
if (metrics.safety.length) process.exitCode = 2;
