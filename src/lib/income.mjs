import { sum, sale, decimal, difference, allocate } from "../../public/marketplace/income.mjs";
export * from "../../public/marketplace/income.mjs";

export function reconcile(p, expense, paidExpense) {
  const deductions = sum([p.refunded, p.corrected, paidExpense]);
  return {
    net: difference(p.payable, expense)?.delta ?? null,
    cash: difference(p.paid, deductions)?.delta ?? null,
    balance: p.balance,
  };
}

export function quote(v) {
  return sale(v.quantity, v.price, [v.fee, v.loading, v.other]);
}
export function compare(dialogs, now = Date.now(), preference = "net", rules = {}) {
  const rows = [];
  const seen = new Set();
  let incomplete = false;
  for (const d of dialogs) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const v = d.terms;
    if (
      Number(v.quantity) < Number(rules.minKg) ||
      (String(rules.partial) === "false" && Number(v.quantity) !== d.available) ||
      d.state !== "ready" ||
      !(Date.parse(d.expires) > now) ||
      !(v.date >= d.start && v.date <= d.end) ||
      !(Number(v.quantity) <= Math.min(d.available, d.limit))
    )
      continue;
    const result = quote(v);
    if (
      !v.quality?.trim() ||
      !v.method ||
      !["pickup", "7days"].includes(v.timing) ||
      !v.transport ||
      !result?.net ||
      result.net <= 0 ||
      decimal(v.net) !== result.net ||
      decimal(v.gross) !== result.gross
    ) {
      incomplete = true;
      continue;
    }
    rows.push(d);
  }
  const same = new Set(
    rows.map((d) => JSON.stringify([d.run, d.location, d.variety, d.terms.quality.trim(), d.available]))
  );
  if (incomplete || same.size !== 1) return { rows, best: null, pair: null };
  const preferred = (d) =>
    Number(
      (preference === "pickup" && d.terms.timing === "pickup") ||
        (preference === "buyer" && d.terms.transport === "buyer") ||
        (preference === "full" && Number(d.terms.quantity) === d.available)
    );
  rows.sort(
    (a, b) =>
      preferred(b) - preferred(a) ||
      Number(b.terms.net) - Number(a.terms.net) ||
      Number(a.terms.timing === "7days") - Number(b.terms.timing === "7days") ||
      a.id.localeCompare(b.id)
  );
  const best = rows[0];
  let pair = null;
  // SQL enforces unique(run,buyer). Distinct pickup slots avoid scheduling simultaneous handoffs.
  for (const [i, a] of rows.slice(0, 12).entries())
    for (const b of rows.slice(i + 1, 12)) {
      if (
        a.id === b.id ||
        a.pickup === b.pickup ||
        allocate(0, a.available, [
          { id: a.id, kg: a.terms.quantity },
          { id: b.id, kg: b.terms.quantity },
        ])?.remaining !== 0
      )
        continue;
      const net = sum([a.terms.net, b.terms.net]);
      if (net !== null && (!pair || net > pair.net)) pair = { a, b, net };
    }
  return { rows, best, pair };
}
