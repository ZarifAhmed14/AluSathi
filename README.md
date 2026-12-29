# AluSathi — আলুসাথী

**Which buyer leaves the farmer with the most money, and how much has actually arrived?** AluSathi is a Bangla-first marketplace and decision-support platform for potato farmers in Bangladesh. Farmers list a harvest once, reach beyond familiar buyers, compare offers after selling costs and track collection and payment against the same lot.

[Live application](https://alusathi-fieldwatch.vercel.app/) · [Buyer marketplace](https://alusathi-fieldwatch.vercel.app/marketplace/buyer.html) · [Evidence centre](#inspect-the-evidence) · [Interactive walkthrough](#follow-one-sale) · [Architecture](#architecture) · [Documentation](#documentation)

The browser application includes seasonal guidance, photo screening and a farm notebook. Matching and language assistance help organise a sale. Farmers decide which offers to accept. Buyers and farmers arrange transport and exchange money directly.

**Evidence status.** This branch includes a working prototype and reproducible local tests. An earlier hosted exercise used synthetic accounts. Farmer income gains, recurring demand and willingness to pay remain unverified. [Inspect the test record](#verification-record).

## What a higher price can hide

During a heavy harvest, growers face a choice between selling into seasonal oversupply and paying to store potatoes that may lose weight or quality. On 6 May 2025, [The Daily Star](https://www.thedailystar.net/business/news/potato-farmers-hit-hard-price-drop-amid-record-output-3888531) reported a Thakurgaon farmer's production cost of ৳18/kg and selling price of ৳8–10/kg. That is one account. [National production estimates vary by source and date](docs/business/market-research.md). Neither figure establishes a current offer.

A phone quote may omit grade, rejected weight, who pays the truck or when payment falls due. A distant buyer can offer more per kilogram and still leave less cash. A local trader may also provide [credit or collection](docs/business/competitors.md). A useful comparison has to keep those differences visible, even when the farmer has intermittent internet access.

### Three offers for 1,000 kg

**Synthetic example, in BDT.** All buyers accept the full weight. Net proceeds here deduct farmer-paid selling expenses. Production costs enter the separate profit calculation.

| Buyer | Price/kg | Gross | Selling expenses | Net proceeds |
|---|---:|---:|---:|---:|
| Local | 20 | 20,000 | 0 | 20,000 |
| Dhaka | 24 | 24,000 | 5,000 | 19,000 |
| Rajshahi | 23 | 23,000 | 1,000 | **22,000** |

Dhaka offers the highest price and produces the lowest net. Rajshahi leaves **৳2,000 more than local and ৳3,000 more than Dhaka**. Set Dhaka's cost to zero and it wins. Clear the cost instead and the comparison withholds a winner. These are calculated differences, not measured farmer outcomes.

[Calculation method](docs/farmer-income-intelligence.md) · [Shared arithmetic](public/marketplace/income.mjs) · [Financial tests](tests/income.mjs) · [Interactive checks](tests/evidence.mjs)

<details>
<summary>See the comparison in Bangla</summary>

![Local evidence centre showing seller costs and net proceeds for three synthetic offers](docs/assets/readme/proceeds.png)

</details>

## Follow one sale

Open **/demo** after [starting the local preview](#getting-started). The eleven-step walkthrough runs in the browser with synthetic records. It sends no messages, reserves no stock and transfers no money. Reset or replay it without an account.

![Farmer listing screen in Bangla with the option to enter details from a description](docs/assets/readme/listing.png)

1. **বাজারে দিন — publish.** The farmer checks variety, weight, price, district and available date. Private selling limits stay separate. Material changes start a fresh run against the original lot.
2. **Discover and negotiate.** Compare active buyer requests first. A sourced business lead still needs confirmation. Eligible buyers can respond, clarify terms or counter. The farmer compares complete offers, including compatible partial bids.
3. **Approve and collect.** Approval reserves the agreed quantity. The parties arrange a carrier and record who pays. They inspect the delivery, separate rejected stock and confirm accepted weight.
4. **Reconcile.** The buyer reports payment. The farmer checks the actual receipt. An unresolved difference can enter review. Completion requires confirmed collection, settled balances and no pending payment report or active case.

~~~mermaid
sequenceDiagram
    actor F as Farmer
    participant A as Agents 01 to 03
    actor B as Buyer
    participant L as Transaction ledger
    F->>A: Publish lot and authorise matching
    A->>B: Invite eligible opted-in buyer
    B-->>A: Offer and clarify costs
    A-->>F: Compare expected proceeds
    F->>L: Approve current terms and reserve stock
    B->>L: Record collection and inspection
    F->>L: Confirm quantities
    B->>L: Report external payment
    F->>L: Confirm amount received
    alt Open balance or dispute
        L-->>F: Show outstanding amount for review
    else All checks satisfied
        L-->>B: Completed sale
    end
~~~

**Worked settlement.** Of 600 kg collected at ৳22/kg, 20 kg are rejected. The 580 accepted kilograms make ৳12,760 payable. After ৳400 freight, expected proceeds are ৳12,360. If the farmer confirms only ৳10,000, realised cash is ৳9,600 and ৳2,760 remains outstanding. Rejected potatoes require separate inspection before returning to available stock.

![Synthetic walkthrough showing a disputed receipt, outstanding balance and realised cash in Bangla](docs/assets/readme/receipt.png)

[Coordination rules](docs/agent03-coordination.md) · [Receipts and disputes](docs/payment-trust-disputes.md) · [Database controls](supabase/migrations/20261227000200_settlement.sql)

## Product capabilities

“Browser” means the interface or calculation runs locally. “Connected” requires the relevant service and permissions. Neither label guarantees current hosted availability.

| Capability | User benefit | Implementation and evidence |
|---|---|---|
| Farmer entry and listing | Start as a guest, prepare a lot and publish when connected | [Browser and shared storage](docs/BUYER-FINDING-GUIDE.md) |
| Buyer discovery | Find compatible demand across districts | [Rule-based matching](server/buyer-match.mjs) |
| Bangla and English replies | Identify terms and questions still open | [Parser and optional language help](server/buyer-reply.mjs) |
| Buyer catalogue | Filter, compare and estimate landed cost and resale profit | [Browser comparison](tests/buyer-comparison.cjs) |
| Negotiation | Keep revisions, expiry and decisions together | [Connected coordination](tests/coordination.mjs) |
| Partial inventory | Reserve agreed kg and track rejected stock separately | [Connected settlement](tests/settlement.mjs) |
| Net income | Compare full lots, split offers and storage losses | [Browser engine](src/lib/income.mjs) |
| Transport | Estimate capacity, loading and shared freight before agreeing | [Calculations and limits](tests/logistics.mjs) |
| Price references | Compare like grades, dates, units and locations | [Manual quotes and intermittent retail sources](docs/market-logistics.md) |
| Payment | Distinguish reported money from confirmed cash | [Connected receipt flow](tests/settlement-browser.mjs) |
| Disputes | Record evidence, responses and proposed resolution | [Participant and reviewer boundaries](docs/payment-trust-disputes.md) |
| খাতা — notebook | Allocate cultivation expenses by harvest weight | [Local financial records](tests/income-browser.mjs) |
| Offline recovery | Reopen prepared tools, recover records and retry eligible sync | [Device storage](src/mobile/store.ts) |
| Photo screening | Inspect tubers and leaves for visible concerns | [Browser screening checks](tests/scanner-reliability.cjs) |
| Seasonal guidance | Follow a 90-day calendar with planting as day one | [Farmer journey](tests/farmer-home-v2.cjs) |
| Operations | Inspect attempts, approvals and failures under restricted access | [Admin checks](tests/admin-api.mjs) |

A retail listing is weak evidence of what a farmer can receive. Keep retail, wholesale and farmgate observations separate. Local comparison quotes expire after 24 hours. Missing or stale data should prompt a fresh quote. There is no verified continuous government farmgate feed.

## AI and decision boundaries

| Component | Input, tools and output | Authority and failure handling |
|---|---|---|
| Agent 01 · listing | Reuses profile, form and optional description to assemble checked lot facts | Farmer verifies and publishes. Missing information stays open. A local draft alone reaches no buyers. |
| Agent 02 · discovery | Ranks compatible requests using rules. When none match, configured Tavily search and Groq ranking can return sourced leads. | A lead grants no contact permission. Missing services or exhausted budgets can defer work. Review sources before outreach. |
| Agent 03 · coordination | Bridges farmer and buyer through invitations, structured bids, clarification, counters and payment follow-up. Optional language assistance selects a predefined question. | Check mandate, opt-in, stock and current revision. Buyer reviews terms. Farmer approves. Retry eligible failures and escalate ambiguous replies. |

[Worker implementation](server/agent-cloud.mjs) · [Buyer matching tests](tests/discovery.mjs) · [Outreach safeguards](tests/agent-outreach.mjs)

**Example reply**

> ৮০ কেজি নেব, কেজি ২৫ টাকা। ২৬ ডিসেম্বর ২০২৬ সংগ্রহের সময় টাকা দেব। ভাড়া ১০০ টাকা কৃষক দেবেন।
>
> I can buy 80 kg at 25 taka per kg. Pickup on 2026-12-26, total transport cost 100 taka paid by farmer, payment on collection.

The [English fixture](tests/agent-explicit-offer.mjs) yields 80 kg × ৳25, seller freight ৳100, expected net ৳1,900. Payment is due at collection. Grade is unspecified. Remove the freight payer and net becomes unknown. Ask who pays and which grade is acceptable. The Bangla translation illustrates intent. It does not establish bilingual extraction accuracy.

**Photo and daily guidance.** ONNX Runtime Web supports local potato and leaf screening. Similar varieties, mixed scenes and poor lighting can produce mistakes. The [offline variety model](src/lib/variety-offline-model.ts) compares Asterix, Diamant and Lal Pakri and may return no match. The [scanner](src/components/TuberScan.tsx) also handles a Hagrai hint. Visible damage does not establish a disease diagnosis, food safety or chemical dose. Optional online review can help with uncertain images. [Daily task assistance](api/today-ai.mjs) can rank suggestions within application constraints. Local screening and rule-based guidance remain useful without provider access.

## Architecture

~~~mermaid
flowchart TD
    subgraph Device
        UI[React and TypeScript] --> M[Buyer marketplace]
        UI --> D[Notebook and IndexedDB]
        UI --> I[Cached ONNX inference]
        UI --> F[Financial engine]
        M --> F
    end
    subgraph Services
        API[Server APIs] --> W[Agent worker]
        W --> H[Run history and review]
        S[Scheduler] --> W
        API --> DB[(Supabase PostgreSQL)]
        W --> DB
        AU[Supabase Auth] --> DB
    end
    M --> API
    UI --> API
    D -->|Owner sync| DB
    UI --> AU
    W -->|Optional| P[Tavily and Groq]
    W -->|Approved email| E[Resend]
    API --> R[Retail sources]
    API --> P
~~~

The [React routes](src/App.tsx) share a language preference and open a separate [buyer interface](public/marketplace/buyer.html). Browser persistence reduces dependence on connectivity. Financial arithmetic stays deterministic so a reviewer can repeat a recommendation without a model key. Server checks protect shared inventory from stale clients. Internal matching avoids paid inference for ordinary requests.

[Device runtime](src/mobile/runtime.ts) · [Server functions](api/) · [Scheduled recovery](api/agent-tick.mjs) · [Deployment routes](vercel.json)

## Security and privacy

- Account identity, participant permissions, row-level policies and restricted reviewer actions separate private records. Version checks, row locks and request identifiers guard duplicate confirmations. A payment report is a claim until confirmed.
- Keep secrets server-side. Treat retrieved text as untrusted. Validate model responses against permitted outputs. Budgets, caching and rate controls limit repeated calls. Instance-local limits cannot guarantee a fleet-wide cap.
- Use authorised images only. A configured scanner may automatically send a resized copy through the server to Groq after a capability check. Cancelling cannot recall an upload. Training reuse requires consent.
- An external business listing does not grant permission to message it. Check consent, recipient and approved draft before sending. Operators can review run events. No automated bank verification, escrow or guaranteed dispute recovery.
- Guest data can be visible to other device users. Back up before clearing storage. Verify sync under the same account. A hosted restore, comprehensive retention policy and independent security certification remain unverified.

[Governance and recovery](docs/governance.md) · [Photo review tests](tests/groq-review.mjs) · [Account recovery](tests/account-recovery.cjs)

## Commercial viability

Essential farmer access is free in the proposed model so growers can participate before a buyer is found. The commercial hypothesis is that repeat buyers would pay for more efficient sourcing and institutions for procurement visibility. Monthly prices under consideration are **৳1,500 per ordinary buyer** and **৳15,000 per institution**. Logistics referrals, transaction fees and premium services contribute zero in the base case.

**R1 — hypothetical revenue model.** The product is at prototype and research preparation stage. There is no verified customer discovery, paid pilot, recurring adoption or validated willingness to pay in this evidence package.

| Hypothetical base case, BDT | Revenue | Operating expenditure | Operating profit |
|---|---:|---:|---:|
| Year 1 · 2027 | 717,978.45 | 3,180,906.66 | −2,462,928.21 |
| Year 3 · 2029 | 4,096,230.65 | 3,797,371.71 | 298,858.93 |
| Year 5 · 2031 | 10,242,934.50 | 5,181,173.03 | 5,061,761.47 |

The [assumptions](docs/business/assumptions.json) start with 35 ordinary and four institutional leads per month, converting at 12% and 8%. Acquisition costs accrue at intake. A six-month institutional delay moves the first profitable year from 2029 to 2030. Institutions account for 49.11% of Year 5 base revenue. With zero institutional conversion, Year 5 profit falls to **৳46,309.09**. Halve ordinary buyer conversion as well and the model loses **৳2,513,116.99** that year.

**Affordability matters.** At 1.5 purchases a month averaging ৳25,000, a ৳1,500 fee requires 4% procurement savings to cover itself. One purchase requires 6%, five require 1.2% and ten require 0.6%. These thresholds precede training costs. No savings have been measured.

Gross merchandise value counts the value of orders. The farmer's proceeds deduct selling costs. Platform revenue counts earned subscriptions and eligible fees. Cash counts what has actually been collected. Even at USD 2 of revenue per transaction, USD 100 million annually would take 50 million transactions. Current demand and operating evidence cannot support that scale.

<details>
<summary>Five-year financial dashboard · synthetic assumptions</summary>

![Base-case operating losses and projected surplus with revenue concentration and acquisition assumptions](docs/assets/readme/forecast.png)

</details>

[Commercial evidence](docs/business/README.md) · [Five-year projections and stresses](docs/business/financial-projections.md) · [Unit economics](docs/business/unit-economics.md) · [Competitor alternatives](docs/business/competitors.md)

## Getting started

Use **Node.js 24** with npm. The development server uses built-in SQLite. From PowerShell, start a guest session without provider credentials.

~~~powershell
git clone --branch codex/rejudge-discovery https://github.com/ZarifAhmed14/AluSathi.git
cd AluSathi
npm ci
npm run dev -- --host 127.0.0.1 --port 4176 --strictPort
~~~

Open http://127.0.0.1:4176/ and choose the farmer or buyer entry. Try /farmer and /marketplace/buyer.html. A browser save stays local unless the relevant shared service accepts it. Development SQLite stores shared lots and jobs on that server. Static preview alone cannot substitute for durable APIs.

### Inspect the evidence

Stop the development server, then build and preview the branch.

~~~powershell
npm run check
npm run preview -- --host 127.0.0.1 --port 4175 --strictPort
~~~

Open http://127.0.0.1:4175/evidence or follow **প্রকল্পের তথ্য ও প্রমাণ** in the footer. No login is needed. Change a transport cost, then open /demo and advance to the disputed receipt. Compare scenarios at /business. Other public routes are /architecture, /ai, /evaluation, /impact, /security, /data and /documentation. These paths describe this checkout. The live links above may serve another revision.

The PWA caches selected assets. Keep the [model files](public/models/) available. The whole-potato detector alone is about 89 MB uncompressed. Use **Photos → Offline settings** on Wi-Fi to prepare scanning, wait for readiness, then test an offline reload. Older browsers may transfer over 100 MB including runtime. Search, account sync and remote verification require connectivity.

<details>
<summary>Optional accounts, providers, database and native builds</summary>

Use [.env.example](.env.example) as a reference. Create an untracked .env.local only when needed. Restart after changes. Never expose a private key through a VITE_ variable.

| Configuration | Purpose |
|---|---|
| VITE_ENABLE_ACCOUNTS, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_SUPABASE_PROJECT_ID | Browser account settings and public project identity |
| SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, ALUSATHI_SITE_ORIGIN | Server project and application origin |
| ALUSATHI_LISTINGS_DB | Local listing database location |
| ALUSATHI_AGENT_STORE_SECRET, ALUSATHI_SCHEDULER_SECRET | Protected agent storage and authenticated scheduled calls |
| TAVILY_API_KEY, ALUSATHI_AGENT_GROQ_KEY | Hosted external search, ranking and language help |
| GROQ_API_KEY, GROQ_FREE_CONFIRMED, OPENROUTER_API_KEY | Optional Groq review after checking account terms, OpenRouter fallback for task ranking only |
| RESEND_API_KEY, ALUSATHI_RESEND_FROM | Approved email delivery with an authorised sender and separately configured replies |
| ALUSATHI_WORKER_URL, ALUSATHI_WORKER_TOKEN, ALUSATHI_AGENT_URL, BRAVE_SEARCH_API_KEY | Alternative service path. Leave unset for the integrated hosted worker. |

Start with an isolated Supabase project. Check [schema prerequisites](supabase/) and apply missing [migrations](supabase/migrations/) in timestamp order. Verify role policies with separate synthetic accounts. Follow [hosted setup](docs/hosted-services.md) for the private store configuration and authenticated tick. The [coordination schedule](supabase/coordination_schedule.sql) upgrades an existing job. Confirm the job and secret exist before scheduling. Test pending work and retry separately from HTML routing.

The optional FastAPI service uses Python 3.11. In a second PowerShell terminal at the project root run the following.

~~~powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
npm run api
~~~

If proxied requests fail on port 8765, check that service and its own environment. A web build does not install Python services. Compare /build-info.json with the intended build when investigating deployment drift.

Capacitor shares the web application. Use npm run android:build with Android tooling or npm run mobile:sync:ios and npm run ios:open on macOS with Xcode. [Mobile setup, signing and testing](docs/MOBILE.md) are separate from browser verification.

</details>

## Verification record

Local checks below refer to **993b29f**, 29 December 2026. Browser tests used Playwright Chromium. A separate [hosted exercise on cec5fcc](docs/agent03-coordination.md) on 28 December verified a scheduled tick and a synthetic 600 kg reservation leaving 400 kg across browsers. No money changed hands. The public homepage and buyer page rendered during this review. Their backends were not retested live.

| Question | Evidence | Boundary |
|---|---|---|
| Does the financial model reconcile? | [Commercial suite](tests/commercial.mjs) passed 180 modelled months and generation checks. [Income tests](tests/income.mjs) passed. | Synthetic inputs |
| Does the mobile journey work? | [Full sequence](tests/mobile-competition-flows.cjs) passed all 12 photo, notebook and buyer cases at 360 and 390 px across both languages. [Scanner suite](tests/scanner-reliability.cjs) passed 19 cases. | Selected responses simulated. The standalone buyer check below failed. |
| Can a buyer be matched safely? | [Discovery](tests/discovery.mjs), [worker](tests/hosted-worker.mjs) and [outreach](tests/agent-outreach.mjs) checks passed. | No real solicitation or live ranking benchmark |
| Can inventory or payments be counted twice? | [Settlement suite](tests/settlement.mjs) covers conflicting confirmations and rejections. | Earlier isolated database evidence, no new hosted run |
| Can records recover? | [Storage tests](tests/mobile-store.mjs) and [offline scan after reload](tests/offline-pack.cjs) passed. | Prepared Chromium cache only |
| Are access and AI responses constrained? | [Admin checks](tests/admin-api.mjs) and [mocked review](tests/groq-review.mjs) passed. | No penetration test or field accuracy estimate |
| Is evidence usable on small screens? | [Evidence checks](tests/evidence.mjs) passed in Bangla and English at 320, 360, 390, 768 and 1440 px with keyboard interaction and overflow checks. | No accessibility certification or physical phone speed measurement |
| Are outcomes independently validated? | [Field protocol #21](https://github.com/ZarifAhmed14/AluSathi/pull/21) and [AI evaluation #22](https://github.com/ZarifAhmed14/AluSathi/pull/22) remain draft proposals. | No approved field or holdout results |

<details>
<summary>Reproduce checks from the repository root</summary>

Node-only suites after npm ci. The check script runs TypeScript, ESLint and the production build.

~~~powershell
npm run check
node tests/income.mjs
node tests/marketplace-money.mjs
node tests/logistics.mjs
node tests/discovery.mjs
node tests/agent-explicit-offer.mjs
node tests/hosted-worker.mjs
node tests/agent-outreach.mjs
node tests/groq-review.mjs
node tests/admin-api.mjs
node tests/mobile-store.mjs
node tests/commercial.mjs
node scripts/evidence.mjs --check
~~~

With production preview on 4175, run in another terminal.

~~~powershell
npx playwright install chromium
node tests/evidence.mjs
node tests/offline-pack.cjs
$env:BASE_URL = "http://127.0.0.1:4175"
node tests/mobile-competition-flows.cjs
Remove-Item Env:BASE_URL
~~~

Run the full mobile sequence. Setting FLOWS to buyer alone timed out waiting for the farmer home link because that step assumes earlier navigation.

On the development server at 4176 run node tests/scanner-reliability.cjs and node tests/buyer-comparison.cjs. The latter timed out after 30 seconds waiting for the synthetic Test grower card, before its budget assertions. The broader mobile pass does not resolve this missing-price case. For the isolated agent inbox run npx vite --config tests/agent03-test-vite.config.ts on 5189, then node tests/agent03-inbox.cjs separately.

Database tests need the [isolated PostgreSQL fixture](docs/payment-trust-disputes.md), including its sibling dependencies and loopback port 55549. Never use a production database. Free port 5189 first.

~~~powershell
node tests/settlement.mjs
node tests/coordination.mjs
node tests/settlement-server.mjs
~~~

Wait for the test server, run node tests/settlement-browser.mjs in a separate terminal, then restart the fixture before node tests/financial-sync.mjs. See [CI prerequisites](.github/workflows/check.yml) for account-specific builds and [regeneration instructions](docs/evidence.md) before changing assumptions.

</details>

## Documentation

| Area | References |
|---|---|
| User journeys | [Buyer and farmer guide](docs/BUYER-FINDING-GUIDE.md) · [Logistics and market data](docs/market-logistics.md) |
| Operations | [Coordination](docs/agent03-coordination.md) · [Earlier conversation design](docs/agent03-foundation.md) · [Governance](docs/governance.md) |
| Models | [Training](ml/README.md) · [Earlier MobileNet model card](competition/MODEL_CARD.md) · [Historical evaluation](PHASE1_EVALUATION.md) |
| Provenance | [Dataset card](competition/DATASET_CARD.md) · [Tuber sources](docs/POTATO-DATA-SOURCES.md) · [Leaf sources](docs/POTATO-PLANT-DATA-SOURCES-2026-12-06.md) |
| Independent inspection | [Evidence registry](public/evidence.json) · [Public projections](public/evidence-finance.json) · [Calculation source](scripts/commercial.mjs) · [Market source register](docs/business/sources.md) |

## Validation priorities

The [proposed 90-day programme](docs/business/validation-plan.md) starts with grower and buyer interviews. Next, match comparable lots by date, grade and quantity. Record actual freight, rejected weight, confirmed cash, payment delay and unsuccessful matches. Finally, test nonbinding subscription prices and repeat demand. Obtain consent and publish only approved aggregates.

Before expansion, verify scheduler reliability under sustained load, test recovery on shared phones and measure bilingual clarification failures against held-out examples. Compare actual net receipts per accepted kilogram with same-day local alternatives before claiming an income improvement.

## Team and acknowledgements

**Team TriNova** · International AI Builders Congress 2026 · AgriSphere AI · Challenge 4.3 FarmMarket

[Project team](src/pages/AboutPage.tsx) — Mst. Shuraia Parvin, Zarif Ahmed and Mysha Tamanna Siddika.

The [competition materials](competition/README.md) document earlier work. Credit belongs to the dataset authors and model contributors identified in the source records. Retain the [CLIP licence](public/models/CLIP-LICENSE.txt) and [leaf model attribution](public/models/potato_leaf.ATTRIBUTION.md) when working with those assets.
