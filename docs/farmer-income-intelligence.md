# Farmer income intelligence

Local Task 5 review from e736aa8. All examples and screenshots use synthetic data. No adoption, savings or causal income claim follows from these results.

## Where to look

- In Khata choose Calculate profit, expand selling and farming costs, enter the full usable harvest and select all relevant production rows. Without review the simple illustration subtracts the entire ledger from gross only. It does not establish profit. Saved calculations are snapshots, never expenses.
- In selling preparation enter a quoted rate and expenses, then expand storage. The same scenario is available from the Khata result. No network or model is needed for the arithmetic.
- My sales shows one Agent 03 offer first. Open Why this offer for alternatives, payment timing and preference. Approval, collection and payment confirmation remain separate human actions. No minimum or agreement changes when sorting.
- On the seller’s offer or receipt open Profit and local quote. Match existing expenses or confirm zero. A transaction entered outside Agent 03 may have no original cost quote. A dash or Unknown indicates missing evidence.

## Sources and arithmetic

[Shared arithmetic](../public/marketplace/income.mjs) normalizes Bangla and English decimal inputs. Internally money is integer paisa, quantity is grams and the commission rate uses basis points. The UI exchanges bounded decimal taka values with the existing ledger. Monetary products round half up. Quoted rates use paisa precision. Legacy percentage acceptance rounds down to whole kg. The new storage projection rounds weight down to grams.

- Gross = kg × price. Net = gross − seller transport share − handling − other deductions − percentage fee. Include loading, unloading, bags, brokerage and applicable sale-specific storage or quality deductions once. Do not enter a reduction already reflected in accepted weight or settled price. Unknown costs block net. Enter 0 explicitly for none.
- Effective price = net / accepted kg. Estimated profit = net − allocated production cost. Per-kg amounts are display values. Never multiply a rounded unit return to reconstruct totals.
- Price floor = (allocated cost + fixed selling costs) / (kg × (1 − commission fraction)), rounded upward to paisa. This conservative threshold uses the continuous fee before rounding. It may exceed the smallest feasible rounded charge threshold. Percentage commission is a Khata scenario input. Agent agreements use confirmed absolute deductions.
- Payment authority remains PostgreSQL market_balance. Gross due uses accepted weight and corrected price. Confirmed cash after selling costs subtracts confirmed refunds, reversed receipts and recorded paid sale expenses from confirmed receipts. It excludes production spending. Buyer balance uses the ledger and never deducts independent transport bills. Pending reports are excluded. Unresolved disputes remain provisional.
- The [forward migration](../supabase/migrations/20261228000300_income.sql) preserves market_book access and adds seller-only dialog ID and selected original agreement fields. It never exposes the raw offer or grants new rights. Apply only after a separate release review. Tests used isolated PostgreSQL.

## Cost attribution and evidence

[Receipt panel](../src/components/Income.tsx) stores account-scoped links to Khata row IDs, field, variety/season, crop weight and optional farmer-reported quote in device storage. It does not book a second expense. One pool per lot. Split a shared bill into its documented portions in Khata before assignment. Existing seed, manure/fertiliser, labour, irrigation, transport and other rows are supported alongside pesticide, preparation, harvesting and rent. The farmer must identify the correct set. Metadata alone cannot prove completeness.

For eligible cost C and usable harvest H, the nth share equals rounded C × cumulative accepted kg / H minus the previous cumulative allocation. Replay confirmed receipts by agreement creation time then ID. Repeated IDs count once. Capacity overflow, conflicting weights or deleted expense rows suppress unreliable allocations. A proposed sale previews the next allocation only. Editing a linked expense recalculates the allocation history, so this is not an immutable history of prior estimates. The original commercial quote remains separate. No pooled allocation across different listings or guaranteed merge of simultaneous edits across devices.

The local alternative requires a source, price, all seller costs and farmer attestation of equivalent goods, grade, weight, period, transport-adjusted location and payment. Save time is recorded. A changed lot, quantity, collection date, grade, timing, transport or method invalidates matching. Differences compare net amounts and expenses. Percentage = 100 × difference / positive baseline. Settled differences require completion, equal weight, resolved disputes, zero balance and credit, and complete expenses. Farmer reports are neither independent market references nor proof of impact. An actual payment record reflects participant confirmation, not bank verification.

## Recommendation policy

[Offer comparison](../src/lib/income.mjs) uses buyer-confirmed ready dialogs, active windows, free inventory after reservations, buyer limits and farmer rules. The server enforces these again at approval. Missing costs or incompatible grades prevent a comparative winner. External extracted messages only support a user-entered unit-price illustration. No language model calculates totals or authorizes a sale.

The lead lot is compared separately. Other lots remain accessible. Sort by selected preference, then total net, pickup payment and stable ID. A higher effective rate on fewer kg is shown alongside leftover weight. No assumed sale of the balance or hidden risk discount. Check completed trades and payment terms. Up to 66 pairs among the first 12 eligible dialogs are evaluated, requiring different pickup slots and exact stock coverage. SQL enforces one dialog per buyer per run. Both quoted trips count independently. Shared transport means only each seller's documented share is entered. No automatic route consolidation, split bids, global optimum or guarantee the second offer will remain available. Each deal requires separate approval.

## Fixed synthetic examples

| Case | Calculation and expected result |
|---|---|
| A | 1,000 kg. Local 20,000, Dhaka 24,000 − 5,000 = 19,000, Rajshahi 23,000 − 1,000 = 22,000. C leads by 2,000 (10%) over local and 3,000 over Dhaka. |
| B | 600 × 24 − 1,200 = 13,200 (22/kg), leaving 400. Full bid 21,000 (21/kg). Other 400 × 22 − 400 = 8,400. Pair 21,600, up 600 versus full. |
| C | 160,000 / 10,000 = 16/kg. Allocate 16,000 to 1,000 kg, leaving 144,000. Net 22,000 gives 6,000 profit and 17/kg break-even. |
| D | Now 19,500. Over 30 days at 5% loss, 950 × 23 − 1,500 − 500 = 19,850. Difference +350, minimum 22.64/kg. At 22/kg difference −600. At 10% loss and 23/kg difference −800. Duration describes the period for the farmer’s total costs. No forecast. |
| E | 600 × 22 = 13,200 agreed. 580 accepted gives 12,760 gross. Paid transport 400 leaves 12,360. Confirmed 10,000 leaves 2,760 due and 9,600 cash. |

## Synthetic benchmark

Run `node tests/income.mjs`. All 10 fixtures evaluated. Eight single selections and two abstentions matched expectations. One eligible pair. Zero arithmetic mismatches in asserted cases. The generated loop also checks 500 price, cost and cumulative rounding cases. The sample is intentionally small and nonrepresentative.

| Fixture | Highest posted price | Highest total net | Pair | Like-weight net delta vs posted |
|---|---|---|---|---|
| A | Dhaka | Rajshahi 22,000 | — | +3,000 |
| B | A | B 21,000 | A+C 21,600 | different quantities |
| No second partial | A | B 21,000 | — | different quantities |
| Same choice | B | B 21,000 | — | 0 |
| Deferred 7 days | Deferred | Deferred 21,000 | — | 0 |
| Missing freight | Unknown | Clarify | — | — |
| Tie | B | B 21,000 | — | 0 |
| Storage charge | Store | Local 20,000 | — | +500 |
| Only 600 kg available | A | A 13,200 | — | 0 |
| Premium vs standard | Premium | Clarify | — | — |

## Reproduction and checks

Use local placeholder Vite settings and Node with SQLite support. Install project dependencies and Playwright Chromium. For the existing DB harness use a disposable PostgreSQL instance with role settlement on loopback port 55549. It expects pg installed under ../AluSathi-payment-evidence and its local password file pw. Do not use production credentials.

```powershell
$env:VITE_SUPABASE_URL="http://127.0.0.1:4175"
$env:VITE_SUPABASE_PUBLISHABLE_KEY="placeholder"
$env:VITE_ENABLE_ACCOUNTS="true"
npm run check
foreach ($x in 'income','marketplace-money','buyer-budget','agent-explicit-offer','hosted-worker','hosted-inbox','coordination-language','discovery','local-agents','shared-listings-storage','demo-listing-details','mobile-store','settlement','coordination') { node "tests/$x.mjs" }
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4175 --strictPort
```

Run browser checks in another shell. Create the sibling AluSathi-income-evidence and AluSathi-coordination-evidence directories first.

```powershell
$env:BASE_URL="http://127.0.0.1:4175"
node tests/income-browser.mjs
foreach ($x in 'farmer-home-v2','farm-assistance','farmer-field-first','buyer-comparison','marketplace-lot-tools','mobile-competition-flows') { node "tests/$x.cjs" }
# In a separate terminal start node tests/settlement-server.mjs on 5189.
node tests/agent03-farmer.cjs
node tests/settlement-browser.mjs
# Restart the fixture server for a fresh synthetic database.
node tests/coordination-browser.mjs
```

### Verification record

Implementation commit 7452d16. Use `git diff --name-only e736aa8 7452d16` for the exact file inventory.

| State | Evidence |
|---|---|
| PASS | TypeScript, ESLint and Vite production build. Existing Vite config, SQLite experimental and large chunk warnings remain. Vite dev warns about importing the shared public file. Both servers loaded it. |
| PASS | 14 Node scripts above. T01–35, T37–39 and T44 covered across the arithmetic fixtures, generated cases, explicit reply, coordination and settlement checks. These are overlapping tests, not 45 separate scripts. |
| PASS | T36 seller-only SQL fields, unrelated user exclusion and buyer panel isolation. T40 approval, collection and payment remained three clicks after publication. Two browsers and My Listings agreed on 400 kg. Injected 503s showed retry and recovery. Today heading at 468 CSS px with three offers. |
| PASS | T41–43 and T45. Offline Khata on an already open page, saved estimate after reload and selling preparation at 320/360/390/1280. Seller receipt after reload and expense correction from 16,000 to 15,000 changed profit from 3,080 to 3,660 for 580 kg. Agent review at 390/1280. Buyer comparison at 390/1440. Twelve photo, notebook and buyer journeys at 360/390 across Bangla and English. Broad checks ran during integration. Final targeted reruns covered income, settlement and coordination. |
| PASS | VibeSec scoped manual review and staged diff checks. No new grants, dependencies, embedded credentials or unescaped quote HTML found. Seller-only original inputs are allowlisted. No external AI call needed for calculations. |
| FAIL | `node tests/marketplace-edge-audit.cjs` timed out at line 30 awaiting the disabled legacy Offers menu. Playwright found zero matches with both checkpoint marketplace scripts and current ones. Current lot-tools test explicitly expects disabled actions. The old script remains unchanged. |
| NOT TESTED | End-to-end disabled legacy deal screens, physical phones, hosted migrations, cloud sync of new links, live provider delivery, independent market quotes and real payments. |

### Mobile captures

[Before approval](income/before.png) · [After approval UI changes](income/after.png) · [Comparison](income/comparison.png) · [Settlement](income/receipt.png) · [Storage](income/storage.png)

The before capture comes from the previous coordination run. All captures use local synthetic accounts or guest data.

### Evidence still needed

With farmer consent, retain dated comparable local quotes and counterparty validation, weigh slips, actual charges, rejection records, disputes and settled receipts. Compare like quantities and terms, document unmatched cases and include losses. Validate storage assumptions against actual withdrawals and obtain independent review before reporting any impact. Device-only links can be lost with browser storage. An authenticated session and current transaction history are necessary for live ranking and allocations. The standalone calculator can operate offline once loaded.
