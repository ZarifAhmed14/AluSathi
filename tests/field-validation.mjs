import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = file => readFileSync("docs/field-validation/" + file, "utf8");
function headers(name) {
  const lines = read("templates/" + name + ".csv").trim().split(/\r?\n/);
  assert.equal(lines.length, 1, "Private observations must never enter Git");
  const fields = lines[0].split(",");
  assert.equal(new Set(fields).size, fields.length);
  return fields;
}
const people = headers("people");
for (const key of ["join_ok","notes_ok","judges_ok","public_ok","withdrawn"])
  assert.ok(people.includes(key));
for (const name of ["sessions", "events"]) headers(name);
const tasks = headers("tasks");
assert.deepEqual(tasks.slice(13,15), ["prompts","help"]);
assert.equal(tasks[28], "unsafe_confirmation");
const pairs = headers("pairs");
assert.deepEqual(pairs.slice(11,21), ["delivered_kg","rejected_kg","price_kg","freight","loading","fees","other","refund","confirmed","paid_cost"]);
assert.deepEqual(pairs.slice(27), ["price_reduction","deduction"]);
const analysis = read("analysis.md");
for (const term of ["ISNUMBER(N2:N500)", "AE2-SUM(AB2:AC2)", "AF2-SUM(O2:R2)", "payable−(confirmed−refund)", "confirmed−refund−paid_cost"])
  assert.ok(analysis.includes(term));
for (const [reduction,deduction,refund,due,cash] of [[0,0,0,2760,9600],[200,50,200,2710,9400]]) {
  const payable = (600-20)*22-reduction-deduction;
  assert.equal(payable-(10000-refund), due);
  assert.equal(10000-refund-400,cash);
}
