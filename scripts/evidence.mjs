import { readFileSync, writeFileSync } from "node:fs";
import { report, config } from "./commercial.mjs";
const { scenarios, downside, affordability, feasibility, sensitivity } =
  report();
const fields =
  "year revenue costs profit newPaid funding runway margin contributionMargin cac payback ltv gmv institutionRevenue orders".split(
    " "
  );
const cases = Object.entries(scenarios).map(
  ([name, { tam, sam, som, years }]) => ({
    name,
    tam,
    sam,
    som,
    inputs: config.scenarios[name],
    years: years.map((row) =>
      Object.fromEntries(fields.map((k) => [k, row[k]]))
    ),
  })
);
const { buyerPrice, institutionPrice, orderBDT, ordersPerBuyer } = config;
const output =
  JSON.stringify({
    assumptions: config,
    cases,
    downside,
    affordability,
    feasibility,
    sensitivity,
    buyerPrice,
    institutionPrice,
    orderBDT,
    ordersPerBuyer,
  }) + "\n";
const path = new URL("../public/evidence-finance.json", import.meta.url);
if (process.argv.includes("--check")) {
  if (readFileSync(path, "utf8").trim() !== output.trim())
    throw Error("Regenerate with node scripts/evidence.mjs");
} else writeFileSync(path, output);
