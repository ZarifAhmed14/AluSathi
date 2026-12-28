# AluSathi commercial evidence | FarmMarket 4.3

**Run a buyer pilot. Sustainability is conditional. Revenue evidence is R1.** Test recurring sourcing tools before attempting to collect fees on transactions outside the platform. A positive forecast is not a sale. Farmer access remains free. No charges, outreach or new commercial UI.

1. [Opportunity](market-research.md) · [Alternatives](competitors.md) · [Source register](sources.md)
2. [Business model](business-model.md) · [Validation gates](validation-plan.md) · [Revenue evidence](revenue-reliability.md)
3. [Five-year tables](financial-projections.md) · [Cost and calculation notes](unit-economics.md) · [USD 100M](100m-feasibility.md) · [Readiness](growth-readiness.md)

### Reproduce from repository root with Node 24.13

```sh
node scripts/governance-costs.mjs
node scripts/commercial.mjs
node tests/commercial.mjs
```

No network or packages required. Edit [scenario inputs](assumptions.json) and [shared service defaults](../../scripts/governance-inputs.mjs). The [generator](../../scripts/commercial.mjs) overwrites only the [tables](financial-projections.md), [annual CSV](annual.csv) and [JSON](model.json). Task 11 should read JSON version 1, scenarios[name].months and .years, sensitivity, capacity and feasibility. Null means unavailable, blank in CSV. Use raw values for comparisons. The static commentary describes the checked-in inputs, so revisit after edits. No customer data.

### Regression evidence

[PR 21](https://github.com/ZarifAhmed14/AluSathi/actions/runs/52314168278) failed on notebook entry in farmer-home-v2 and account-offline. [PR 22](https://github.com/ZarifAhmed14/AluSathi/actions/runs/52317987318) passed app but failed farmer-ledger-flow line 20. Task 8 guarded focus. Local Vite also reloaded on discovering scanner dependencies during entry. Commit 41ef4bd pre-optimizes that module in dev, disables initial empty submission and explicitly labels a computed zero. The English test now supplies all costs, yield and a selected expense, checks zero and retains the original text and reload assertions. No cost inferred from blank data.

Local Windows Chromium with CI-style fixtures passed account-offline twice on 5189, farmer-ledger-flow on 4193, farmer-home-v2 and income-browser on preview 4175. Use the corresponding server and BASE_URL commands in [CI](../../.github/workflows/check.yml) sequentially. Concurrent cold Vite launches produced a React hook error locally. No hosted rerun. No assurance of identical Linux timing.
