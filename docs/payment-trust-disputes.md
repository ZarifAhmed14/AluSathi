# AluSathi · external payments and dispute evidence

**Local synthetic testing only.** No transfer, provider verification, identity check or commercial transaction took place. No migration went to a hosted database. Worktree `D:/Projects/AluSathi-discovery`, branch `codex/rejudge-discovery`, HEAD `e26831527b942a19feb955f44a98b8367cec81ce`, including the earlier uncommitted improvements. The pre-Task 4 tree was `a9c99f5a2fd70d92af8b7b50bec7191d4e3315f9`.

## Walkthrough

Open [the isolated sign-in page](http://127.0.0.1:5189/__test) in separate browser profiles. Each button creates a local session for one synthetic user. The route exists only in the test server. The application route is [/transactions](http://127.0.0.1:5189/transactions). Entry points are Farmer → My listings, Buyer → Profile and Admin → Disputes and payments. Switch languages with EN or বাংলা. Use Refresh between roles, or allow 15 seconds with the tab visible and no draft edits.

1. Farmer → নতুন চুক্তি → publish a 1,000 kg agreement lot. Buyer opens that lot, offers 600 kg at ৳22/kg for pickup today. Farmer accepts. The existing agreement RPC reserves 600 kg and creates the purchase. Agreed value is ৳13,200.
2. Buyer reports 600 kg delivered with 20 kg rejected. Farmer verifies and confirms weight. 580 kg is payable at ৳22, giving ৳12,760.
3. Buyer records an external ৳10,000 payment. Farmer sees a receipt alert in the transaction list. Outstanding stays ৳12,760 until the farmer chooses টাকা পেয়েছি. Now ৳2,760 remains.
4. Buyer → সমস্যা জানান → damage, 20 kg, description. Attach a synthetic image. Farmer responds that those 20 kg were already excluded. Admin filters cases under review, opens evidence, proposes **580 kg total accepted** with a reason. Both accept. Outstanding stays ৳2,760.
5. Buyer reports ৳2,760, farmer confirms. Print the record, complete and review each other. A stranger sees no purchase. The separate database scenario begins at 600 accepted, then adjusts to 580 and reconciles a ৳440 overpayment by a farmer-reported, buyer-confirmed refund.

[Farmer alert, 360px](../../AluSathi-payment-evidence/farmer-pending-360.png) · [Admin review](../../AluSathi-payment-evidence/admin-review-desktop.png) · [Buyer resolution, 390px](../../AluSathi-payment-evidence/buyer-resolution-390.png) · [Printed Bangla record](../../AluSathi-payment-evidence/receipt.pdf). These links target local sibling evidence. Recreate them with the browser script.

## Authority and limits

No separate Task 3 implementation was present. The old browser deals and sample trust displays are local. Public listings, agent proposals and buyer requests lack a shared authenticated purchase identity. The October marketplace schema already defined lots, offers, purchases, collections, payments, disagreements and history. The November security migration disabled legacy payment and collection functions. They remain disabled. Agent consent, conversations and public listings never create binding orders. Use the authenticated agreement flow above. Inventory is **not synchronized** with guest or discovery listings.

`supabase/migrations/20261227000200_settlement.sql` extends those records, adds reviews and private evidence, and snapshots new agreement terms. Authenticated PostgREST calls use the existing account token. The purchase row lock, version check and actor/request UUID with matching payload make retries safe. A second confirmation cannot update a confirmed report. One outstanding report per purchase. Original receipts remain intact. The database uses decimal kg and taka, rounds once to paisa, and derives each view from confirmed records.

- Payable = confirmed received minus rejected kg, or the agreed absolute replacement weight, times the effective price. Original quantity and price stay visible.
- Net = confirmed receipts less confirmed refunds and jointly reversed mistaken receipts. Positive shortfall is outstanding. Excess is refund due. Unconfirmed reports do not move either. Due on the agreed pickup date or seven days later in Dhaka time. Overdue and open disputes are independent.
- Collection confirmation, zero outstanding and credit, no pending report and no active case are required to finish. Reopening a case suspends completion and reputation eligibility. One 1–5 rating per reviewer per completed positive-weight purchase. Mean and count exclude flagged or hidden reviews. No history gives no score. Ratings measure reported experience only.

|Actor|Allowed actions|
|---|---|
|Authenticated account|Browse published agreement lots and aggregate trust. Publish own lot or offer on another account’s lot.|
|Buyer|Report actual delivery and payment, confirm or dispute a refund, rate quality and delivery.|
|Farmer|Accept the offer, confirm or return delivery, confirm or dispute payment, report a refund, rate payment and pickup.|
|Both participants|View their own record, print, open cases, attach evidence, respond as counterparty, accept or decline proposals, flag abuse, complete when eligible.|
|Nonparticipant admin|Read purchases with cases or flagged reviews. Propose reasoned settlements and moderate flags. Cannot confirm money or settle unilaterally.|
|Unrelated or anonymous|No private records or evidence. No administrative action.|

Cases start awaiting response. A reply moves to review. The 72-hour deadline surfaces overdue cases for escalation without a finding of fault. Rejection escalates. A reporter can withdraw before proposal. Both parties must agree on the same proposal. Later payment confirmations or other resolutions invalidate stale proposals. Correct a whole mistaken payment by agreement, then report the correct amount. The history records actor, target, timestamp, prior and resulting state, values and relevant reasons. No AI receives evidence or decides disputes. The manual view separates recorded figures, claims, responses and proposals.

Images are limited to JPEG, PNG or WebP up to 5 MiB at selection. The browser sends only normalized 320 × 240 RGB pixels. PostgreSQL validates exactly 230,400 bytes with no filename or public URL. Three per party per case. An owner can remove their images after resolution or withdrawal. Audit events remain. References store a masked suffix and duplicate fingerprint. Never enter PINs, OTPs or unredacted private data.

## Reproduction

Use Node 24, installed repository dependencies and Playwright Chromium. In PowerShell at the worktree root use a **new** sibling test directory for initial setup only. The existing local instance is already running. No project dependency or production secret is needed.

```powershell
$e = (New-Item -ItemType Directory ../AluSathi-payment-evidence).FullName
npm install --prefix $e --ignore-scripts @embedded-postgres/windows-x64@17.9.0-beta.16 pg@8.23.1
$bin = "$e/node_modules/@embedded-postgres/windows-x64/native/bin"
[guid]::NewGuid().ToString('N') | Set-Content "$e/pw" -Encoding ascii
& "$bin/initdb.exe" -D "$e/db" -U settlement --pwfile="$e/pw" --auth=scram-sha-256 -E UTF8 --locale=C
& "$bin/pg_ctl.exe" -D "$e/db" -l "$e/server.log" -o "-h 127.0.0.1 -p 55549 -c log_min_error_statement=panic -c log_min_messages=panic" start
node tests/settlement.mjs
node tests/settlement-server.mjs
# Second terminal at the worktree root
node tests/settlement-browser.mjs
npm run check
npm audit --omit=dev
```

Each server start and database test creates a new local test database. The harness maps isolated identities to PostgreSQL authenticated sessions with synthetic auth.uid and auth.jwt claims. It runs the two marketplace migrations and Task 4 migration plus marketplace-auth.sql with psql variable substitution. The browser drives the actual React forms through a local RPC adapter. This does not exercise a hosted Supabase gateway or real JWT issuance.

## Recorded results

|Checks|Outcome|
|---|---|
|T01–T12|PASS. Cash, partial and split payments, mobile and bank, discrepancy, outstanding, overdue, replay, two simultaneous confirmations on separate PostgreSQL connections, invalid values, rejected kg.|
|T13–T24|PASS. Weight, damage, missing payment, image isolation, reply, admin review, agreement, rejection, expiry, duplicate adjustment guard and refunds. Also tested withdrawal, cancelled orders, stale price proposals and receipt reversal.|
|T25–T28|PASS. Reviews, duplicates, neutral history, moderation, unrelated and self-interested admin denial.|
|T29–T35|PASS. Reload, printed amounts, provider-free workflow, lost-response retry after commit, 360/390 px and desktop, Bangla and English.|
|T36|PASS for the available offer, counter, reservation, agreement and collection path. Separate Task 3 baseline unavailable.|
|Regression|PASS typecheck, lint, build, 74 Python tests, mobile competition journeys, scanner, offline reload, buyer/farmer profiles, Khata, account recovery and offline sync under matching origin, discovery, offer handling and controlled Today AI. Production dependency audit reported zero known vulnerabilities.|
|Season calendar|FAIL in tests/today-farming-plan.cjs line 40 on both baseline and updated tree. Nov 6 to Nov 11 inclusive yields day 6, assertion expects 8. Earlier stage and navigation checks passed. Later assertions in that script did not run.|

Logs and screenshots are in the sibling evidence directory. The standalone Vite preview had no /public-listings upstream on port 8765. Live-sharing tests used the isolated development server. The initial cross-origin mock account sync run failed. Both account tests passed with same-origin configuration as used by CI.

## Remaining FarmMarket gaps

The full migration chain, hosted sessions and role provisioning require staging validation. Historical rows without a deadline or variety need a source-backed migration. The agreement lot must be explicitly created, and logistics covers pickup and reported delivery only. No carrier tracking, payment gateway, independent receipt verification, automatic identity checking or fraud investigation. No external alerts, production retention schedule, high-volume pagination or commercial usage evidence. Images may lose fine text. Cases require a human administrator. The local observations support workflow validity, not a competition score or operational readiness.
