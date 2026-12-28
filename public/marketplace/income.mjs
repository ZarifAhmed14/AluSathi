// Boundary values are taka/kg. Products, sums and ratios use integer paisa and grams.
function units(input, digits = 2) {
  if (!["number", "string"].includes(typeof input)) return null;
  const s = String(input)
    .trim()
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  if (!/^\d{1,12}(\.\d{1,3})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  return fraction.length > digits ? null : BigInt(whole + fraction.padEnd(digits, "0"));
}
const grams = (x) => units(x, 3);
const amount = (x) => Number(x) / 100;
const round = (x, y) => (x < 0n ? -round(-x, y) : (2n * x + y) / (2n * y));
const ceil = (x, y) => (x <= 0n ? 0n : (x + y - 1n) / y);
function total(values) {
  if (!values?.length) return null;
  let result = 0n;
  for (const value of values) {
    const n = units(value);
    if (n === null) return null;
    result += n;
  }
  return result < 100000000000000n ? result : null;
}
export function decimal(value) {
  const x = units(value);
  return x === null ? null : amount(x);
}
export function sum(values) {
  const result = total(values);
  return result === null ? null : amount(result);
}
export function sale(kg, price, costs, production = null, commission = 0) {
  const q = grams(kg),
    p = units(price),
    rate = units(commission),
    fixed = total(costs),
    crop = units(production);
  if (!q || p === null) return null;
  const gross = round(q * p, 1000n);
  if (gross >= 100000000000000n) return null;
  if (fixed === null || rate === null || rate >= 10000n)
    return {
      gross: amount(gross),
      cost: null,
      net: null,
      unit: null,
      profit: null,
      floor: null,
      perKg: null,
    };
  const cost = fixed + round(gross * rate, 10000n),
    net = gross - cost;
  const unit = (x) => amount(round(x * 1000n, q));
  return {
    gross: amount(gross),
    cost: amount(cost),
    net: amount(net),
    unit: unit(net),
    profit: crop === null ? null : amount(net - crop),
    perKg: crop === null ? null : unit(net - crop),
    floor: crop === null ? null : amount(ceil((crop + fixed) * 10000000n, q * (10000n - rate))),
  };
}

// Round cumulative shares once, so the last sale receives exactly the residual.
export function allocate(cost, harvest, rows) {
  const pool = units(cost),
    capacity = grams(harvest);
  if (pool === null || !capacity) return null;
  const shares = Object.create(null),
    seen = new Map();
  let used = 0n,
    assigned = 0n;
  for (const { id, kg } of rows) {
    const q = grams(kg);
    if (!id || q === null || (seen.has(id) && seen.get(id) !== q)) return null;
    if (seen.has(id)) continue;
    seen.set(id, q);
    used += q;
    if (used > capacity) return null;
    const next = round(pool * used, capacity);
    shares[id] = amount(next - assigned);
    assigned = next;
  }
  return { shares, left: amount(pool - assigned), remaining: Number(capacity - used) / 1000 };
}
const signed = (x) => (typeof x === "number" && x < 0 ? (units(-x) === null ? null : -units(-x)) : units(x));
export function difference(value, baseline) {
  const a = signed(value),
    b = signed(baseline);
  if (a === null || b === null) return null;
  return { delta: amount(a - b), percent: b > 0n ? amount(round((a - b) * 10000n, b)) : null };
}
export function storage(now, kg, price, loss, costs) {
  const start = signed(now),
    q = grams(kg),
    rate = units(loss),
    cost = total(costs);
  if (start === null || !q || rate === null || rate >= 10000n || cost === null) return null;
  const left = (q * (10000n - rate)) / 10000n,
    weight = Number(left) / 1000;
  const future = sale(weight, price, costs);
  if (!future) return null;
  return {
    kg: weight,
    gross: future.gross,
    net: future.net,
    delta: difference(future.net, now).delta,
    floor: amount(ceil((start + cost) * 1000n, left)),
  };
}

export function acceptedWeight(kg, percent) {
  const weight = grams(kg),
    rate = units(percent);
  if (!weight || rate === null || rate > 10000n) return null;
  return Number((weight * rate) / 10000000n);
}
export function monthlyCost(kg, months, fee) {
  const q = grams(kg),
    duration = units(months),
    price = units(fee);
  if (!q || !duration || price === null) return null;
  return amount(round(q * duration * price, 100000n));
}
