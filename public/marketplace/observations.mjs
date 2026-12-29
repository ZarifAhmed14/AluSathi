import { normalizeRate } from "./income.mjs";

const digits = (x) =>
  String(x)
    .trim()
    .replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
const categories = new Set([
  "farmgate",
  "wholesale",
  "retail",
  "buyer_offer",
  "completed_transaction",
  "estimate",
  "illustrative",
]);
export function observation(row, now = Date.now()) {
  if (
    !row ||
    !categories.has(row.category) ||
    typeof row.sourceName !== "string" ||
    !row.sourceName.trim() ||
    !row.id ||
    row.crop !== "potato"
  )
    return null;
  const kg = digits(row.conversionKg);
  if (
    !["kg", "pack", "sack", "maund", "g"].includes(row.originalUnit) ||
    (row.originalUnit === "kg"
      ? Number(kg) !== 1
      : typeof row.basis !== "string" || !row.basis.trim())
  )
    return null;
  const min = normalizeRate(row.originalMinPrice, kg),
    max = normalizeRate(row.originalMaxPrice, kg);
  if (
    !min ||
    !max ||
    Number(digits(row.originalMinPrice)) > Number(digits(row.originalMaxPrice))
  )
    return null;
  for (const date of [row.observedAt, row.publishedAt, row.retrievedAt]) {
    if (
      date != null &&
      (!Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString() !== date ||
        Date.parse(date) > now)
    )
      return null;
  }
  const age = now - Date.parse(row.observedAt);
  const freshnessStatus = ["estimate", "illustrative"].includes(row.category)
    ? "estimated"
    : !row.observedAt
    ? "unknown"
    : age > 604800000
    ? "historical"
    : row.failed || age > (row.category === "retail" ? 600000 : 86400000)
    ? "stale"
    : "recent";
  return { ...row, minPricePerKg: min, maxPricePerKg: max, freshnessStatus };
}

export function observationKey(r) {
  return JSON.stringify(
    [
      r.sourceName,
      r.marketName,
      r.district,
      r.crop,
      r.variety,
      r.grade,
      r.category,
      r.quantityKg,
      r.conditions,
      r.observedAt,
      r.minPricePerKg,
      r.maxPricePerKg,
    ].map((x) =>
      String(x).normalize().trim().replace(/\s+/g, " ").toLowerCase()
    )
  );
}

export function evidence(rows, terms, now = Date.now()) {
  const matches = new Map();
  for (const raw of rows) {
    const r = observation(raw, now);
    if (
      !r ||
      r.freshnessStatus !== "recent" ||
      !["farmgate", "wholesale"].includes(r.category) ||
      ![
        "category",
        "crop",
        "district",
        "marketName",
        "variety",
        "grade",
        "quantityKg",
        "conditions",
      ].every((k) => terms[k] && terms[k] === r[k])
    )
      continue;
    matches.set(observationKey(r), r);
  }
  const items = [...matches.values()];
  const conflict =
    items.length > 1 &&
    Math.max(...items.map((r) => r.minPricePerKg)) >
      Math.min(...items.map((r) => r.maxPricePerKg));
  return { items, conflict };
}
