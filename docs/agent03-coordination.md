# Agent 03 and the farmer sale

Local verification on the discovery worktree, based on e268315 with the earlier discovery and settlement work present. See [payment and dispute controls](payment-trust-disputes.md) for the original manual flow and isolated PostgreSQL setup. This change connects the flows for people who opt in. No production environment was used.

## Responsibilities and handoffs

| Owner | Input and responsibility | Output and authority |
|---|---|---|
| Farmer and Agent 01 | Reuse the listing form, profile, optional description and photo. Verify variety, district, amount, price, dates and authorization. | Original public lot ID, separately stored private preferences and a new run ID on a material edit. Only the farmer can publish. |
| Agent 02 | Rank eligible in-app requests by compatibility and relevance. Keep the existing request and web discovery fallback. | Up to three ranked candidates per pass. A request is evidence of demand. A web lead cannot confirm a purchase. |
| Agent 03 | Check seller mandate, buyer opt-in and inventory. Invite, clarify, counter, compare, and coordinate collection and payment follow-up. | Private, versioned inbox events. Optional online language help selects a predefined question. Only structured terms reviewed by the buyer can become an offer. |
| Buyer | Confirm price, quantity, pickup, quality, costs and payment terms. Report dispatch, collection and payments. | A revocable bid before approval. A payment report still needs confirmation. |
| Farmer | Approve a current bid or ask for more or decline. Verify actual collection and money separately. | Approval creates the agreement. A disputed receipt stays open. |
| Ledger and human reviewers | Check actors and versions, reserve stock, compute balances, store evidence and enforce dispute controls. | Automatic completion only on full confirmed settlement without a blocking dispute. Humans resolve disputes and authorize corrective actions. |

~~~mermaid
flowchart TD
  F[Farmer publishes with optional consent] --> A1[01 · original lot and private mandate]
  A1 --> Q[Existing durable queue and run ID]
  Q --> A2[02 · ranked opportunities]
  A2 -->|Unverified or external| X[Existing operator review and channel checks]
  A2 -->|Authenticated opt-in| A3[03 · listing-specific conversation]
  B[Buyer request and reviewed terms] <--> A3
  A3 -->|Incomplete or outside limits| B
  A3 -->|Confirmed and within limits| D[Farmer decision]
  D -->|Counter| A3
  D -->|Approve| L[Locked market offer, agreement and stock]
  L --> C[Pickup instructions, deadline and buyer report]
  C --> R[Farmer verifies quantity]
  R --> P[Buyer reports payment]
  P --> V[Farmer verifies receipt]
  V -->|Balance zero and clear| Z[Completed receipt]
  V -->|Short or disputed| H[Balance and human review]
  C -->|Missed| S[New pickup proposed, farmer decides]
  S --> C
  T[Authenticated scheduler] --> Q
  T --> A3
  T --> C
~~~

The worker uses agent_lots, run identity, state, attempts, events and timestamps. A mandate binds its run to the seller, lot, policy version and end date. Each dialogue has one buyer, request, revision, terms, counter count and expiry. The event log records actor, request key, input fingerprint, outcome and time. The admin area links to the permitted coordination audit, filtered by run. The existing worker monitor retains failures, attempts and approval states. The coordination view omits free text, contact identity, private minimum and quality notes. Standard participant and case views have separate access rules.

## Authorization and recovery

- No consent by default. Seller authorization is per listing version. The buyer separately publishes an in-app request from Transactions. A phone number, a lead or public listing alone grants no in-app authority. Guest and manual paths remain available. The standalone SQLite listing service cannot persist this authorization and rejects it.
- Without overrides, require full quantity, buyer pickup, payment at pickup and zero farmer-paid charges. A private minimum may be prefilled from a saved profile or left unset. The advertised ask is always the lowest gross unit price. Check the separate private net floor only if set. Partial lots, minimum quantity, cost cap, flexible freight and seven-day payment are optional. No unknown cost is counted as zero.
- A structured reply retains previously supplied fields. Replacing a value resets confirmation. The optional description suggests a quantity and price. Ambiguous alternatives require manual entry. The reviewed fields govern the quote. It is not a general-purpose natural-language contract reader.
- One conversation per buyer and run. Up to three counter rounds, at most twelve buyer log entries before further bids are blocked, up to ten recent conversations per recipient per day, one unanswered follow-up after 24 hours. Quotes expire at the earlier applicable deadline, including the pickup time. Invitations last at most 72 hours. A mandate ends on the chosen day or by default 14 days after availability. Revocation blocks new negotiations and preserves agreed sales.
- A stale claim can be reclaimed after two minutes, with three attempts per stage. Pending work takes precedence. When idle, recheck a listing after 30 minutes if new demand has appeared. A database transaction rechecks authorization, current revision, item availability and expiry. Duplicate keys with changed inputs are rejected. A lock protects simultaneous approvals. The hidden accounting row uses the original public listing ID. It is opened only inside the accepting transaction to call the existing market_respond_offer service.
- Compare net proceeds per kg first. For ties, prefer payment at pickup, earlier pickup, then completed buyer history. The gross ledger records the sale. Estimated proceeds subtract seller freight, handling and agreed other costs. They exclude production costs. These estimates are not profit. Unconfirmed offers stay separate. Changing agreed price or quantity requires renewed human agreement through the applicable correction or cancellation path.
- Buyer cancellation before dispatch or collection releases stock once. A new pickup time requires the farmer's agreement. Missing units return to availability on confirmed short collection. Rejected units are excluded from payable quantity. After settlement and dispute resolution, the seller can inspect returns and confirm once how many saleable kg to restore in Transactions. Zero keeps all aside. Later corrections cannot resell released stock. A partial receipt preserves the original report as disputed, records the actual amount and opens a case. Evidence, adjustments, corrections and refunds use existing human controls.
- Signed-in My Listings and Profile use market_my_listings() for remaining kg. A second browser can see the listing and its first photo. Edit authority stays with the publishing browser. Guest lots stay on-device. A failed refresh shows a retry and retains any previous snapshot.
- The foreground view polls every eight seconds while visible. The worker persists follow-ups, pickup reminders, missed pickups and payment deadlines independently of the farmer's browser when scheduled. The maintenance pass removes unbound conversations 30 days after expiry. Transaction records are retained. Deployment needs a reviewed retention policy for mandates, audit data and records.

## Walkthrough on this PC

Use a fresh instance of the local fixture for an automated replay. Each server launch creates new accounts. In separate browser profiles open http://127.0.0.1:5189/__test and select a role. The fixture substitutes signed test identities and a local database bridge for Supabase Auth and PostgREST. PostgreSQL executes the migrations and RPCs under test roles. The browser uses the real React views. The listing handler, worker and database decisions run locally. Do not enable this fixture on a public interface.

1. Buyer, 390 px. In /transactions expand **ক্রেতা হিসেবে চাহিদা দিন**. Enter রহিম ট্রেডার্স, Bogura, Diamant, 600 kg and tomorrow. Opt in and publish.
2. Farmer, 360 px. Open /farmer#market. Fill the listing from “Bogura 1 tonne Diamant at 22 taka per kg”, select availability today and a provided lot photo. Authorize in-app coordination and enable partial sales in **বিক্রির সীমা ও পেমেন্ট**. Publish. No manual worker start is needed.
3. Buyer. Open the invitation in Transactions. “500 ba 600 kg 20 taka/kg” should clear the ambiguous quantity. “৬০০ keji 20 taka/kg” fills 600 and 20. Submit. Agent 03 asks for the advertised 22. Change to 22 and select buyer transport. Submit with missing fields to see the clarification.
4. Set tomorrow, 15:00 Dhaka time, cash at collection, clean and dry quality, and explicitly enter zero for all three farmer expenses. Review the fields, tick agreement and send. The seller sees **আমার বিক্রি** on the sell page or expands the single sales row on Today. Approve **রাজি আছি** once. The original public stock becomes 400 kg and the agreement value is ৳13,200.
5. Buyer. Refresh Transactions if needed and select the order. Report 600 kg collected, zero rejected. Farmer confirms **হ্যাঁ, সঠিক**. Buyer reports ৳13,200. Farmer confirms **টাকা পেয়েছি** only after receipt. A completed receipt appears automatically. Both the ledger and public lot retain their original identities. The test simulates the two factual reports immediately without waiting for the actual pickup date.
6. Admin, 1280 px. Open the coordination log on Transactions or follow the run link from monitoring. Inspect approval, pickup, reporting, confirmation and completion events. In the second browser scenario the farmer leaves the page. Three independently signed-in buyers bid on a new full lot. On return the farmer compares all offers, requests an improvement, then revokes negotiations. No second agreement is created.

## Measured effort

Playwright captured clicks, changes and submits. Count a control activation or text/select edit once, excluding duplicate submit and checkbox-change events, login, navigation and scrolling. The baseline is the existing manual Transactions flow after a public listing would already exist. The public listing itself was not timed or counted in the baseline.

| Farmer task | Manual | Coordinated |
|---|---:|---:|
| Open new agreement, enter variety, district and kg, save | 5 | 0 |
| Accept, confirm collection, confirm receipt | 3 | 3 |
| Complete manually | 1 | 0 |
| Explicit refreshes used in this run | 3 | 0 |
| Post-listing actions excluding refreshes | 9 | 3 |

The new listing itself used nine actions including description, availability, photo, opt-in and partial sale settings. The new full farmer path took 12 actions in this example. Three responsibilities do not mean three clicks for the whole journey. See before.log, before.mjs and run4.log in the sibling evidence folder.

## Test evidence

| Cases | Verified scope |
|---|---|
| A01–A04 | Browser publication, worker handoff, matched invitation, counter and clarification. PostgreSQL rejects a superseded listing version. |
| A05–A06 | Browser Bangla, English, Banglish, mixed digits and ambiguous quantity. Limited to tested expressions. |
| A07–A09 | No authorization, private table denial, incorrect worker secret, unrelated user, hidden minimum, bounded counters and improved-price reset. |
| A10–A11 | Browser and SQL rank B first. For 1,000 kg, A is 24,000 − 5,000 = 19,000, B is 22,000 − 0 = 22,000, C is 23,000 − 2,000 = 21,000. A blank cost remains incomplete. |
| A12–A16 | Browser approval and pickup terms, PostgreSQL concurrent repeated approval and competing bids. Exactly one winner for a full lot. Stale approvals and expired quotes fail. |
| A17–A19 | PostgreSQL cancellation releases once, rescheduling requires acceptance, late pickup recorded once. Of 600 reserved, 550 received and 10 rejected gives 540 payable, ৳11,880 due and 450 available. Restoring six inspected kg yields 456 available, four held and the same amount due. |
| A20–A22 | Reporting cannot confirm receipt. A ৳10,000 partial receipt against ৳13,200 leaves ৳3,200 and a dispute. Open disputes block automatic completion. |
| A23–A25 | Browser revocation and buyer request withdrawal. SQL revoked reply blocked, interrupted claim recovered, new demand rechecked, duplicate events suppressed. |
| A26–A28 | Forced language outage followed by successful manual bid, mocked provider and authentication checks, scoped inbox, admin privacy and unverified external lead refusal. |
| A29–A30 | Mobile coordinated journey and separate manual settlement, dispute, upload and review journey. Prior discovery and agent UI regressions exercised. Coverage is split between browser, database and provider fixtures. |

### Reproduction

Run from the discovery worktree. Follow the PostgreSQL setup in payment-trust-disputes.md, including the sibling AluSathi-payment-evidence directory and local port 55549. Use a new empty sibling AluSathi-coordination-evidence directory for screenshots if needed. PostgreSQL test databases have random names. Stop and restart only the fixture between the two browser runs to get a clean ledger.

~~~powershell
npm run check
node tests/coordination.mjs
node tests/coordination-language.mjs
node tests/settlement.mjs
node tests/settlement-server.mjs
# Separate terminal, after __test becomes ready
node tests/coordination-browser.mjs
# Restart the fixture before the manual regression
node tests/settlement-browser.mjs
~~~

The additional regression scripts are listed with exit codes in final-node.txt, final-ui.txt, final-dev.txt and final-production.txt. Use node tests/<filename> for each. The fixture UI uses port 5189. Set BASE_URL to the isolated development origin on 4193 for final-dev and the production preview on 4175 for final-production. Python unittest discovery used the compatible local httpx environment. The scanner suite passed in isolation after a timeout during concurrent browser runs. A separate historical season assertion in today-farming-plan.cjs expects day 8 instead of day 6 and was not changed or counted as a pass here.

### Hosting and boundaries

- Read-only hosted inspection found the existing five-minute worker job but no market_book, market_coordination, market_my_listings or market_restock functions. Cron SQL success alone does not establish HTTP delivery. No production migration, payment, external message or hardware test in this verification. The browser test used Chromium. The build also emits existing Vite configuration and chunk-size warnings.
- Before staging, verify the full migration chain, RLS, real session expiry, administrator claims, owner cookies and account deletion. This checkout extends the unpublished settlement migration for partial receipts. If that migration has already been applied elsewhere, prepare a forward migration for that function before installing coordination. Never replay the whole settlement migration over existing data.
- Apply 20261228000100_farmer_inventory.sql after coordination. After the matching worker is deployed, review and apply supabase/coordination_schedule.sql separately. It requires a single existing active AluSathi job and a nonempty alusathi_scheduler_secret in Vault. Each tick maintains deadlines locally. Only queued, stale or deferred work requests HTTP. The local scheduler test uses PostgreSQL with cron, Vault and HTTP stand-ins. Verify authenticated HTTP responses and resulting changes in staging.
- Configure the existing Supabase project URL, publishable key, account flag, site origin, matching server-only agent store secret and an authenticated scheduler for POST /api/agent-tick. Test scheduling under load. Local fixture ticks every five seconds. A scheduled tick processes one pending job or a deferred match. Publication alone does not provide continuous background operation.
- External discovery and outreach require separately configured search, provider, operator review, recipient authority and delivery checks. No new external channel was enabled. The optional online language button sends only the submitted short description with basic contact masking. One attempt per dialog shares the existing ten-call daily budget. Model output is restricted to a question topic and capped at 64 completion tokens. No actual model token measurement.
- No truck booking, GPS, exact private address exchange, independent transfer verification or automated dispute ruling. Pickup coordination uses listing location and buyer reports. A deal has one collection confirmation, not a series of truckloads. The negotiated charges estimate the seller's outlay and do not authorize deductions from the gross ledger. Review large-scale queue throughput, paging and long-term retention before wider use.
