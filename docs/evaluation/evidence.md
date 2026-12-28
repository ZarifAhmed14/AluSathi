# FarmMarket 4.3 • independent engineering checks

Later evaluation only. All rows use 089ddb8f3ad016c5eb65470f965d74df7dfb99a3 on Windows Node 24.18.0. Execution date reported by host 2026-12-28, clock unverified. Scenario date 2027-01-05 Asia/Dhaka. No original judging evidence or competition scores. Reproduce with the [guide](README.md).

|ID / source|Criterion / FDE|Observation / status|Gap|
|---|---|---|---|
|E1 server/buyer-match.mjs rankRequests, match-01…50|Innovation D1 D2 A1 A5|PASS 90 eligible hits from 100 possible relevant requests, three-slot cap|No inventory audit or true demand|
|E2 same file webSources and selectSources, web-06|Validity D3 A3 G3|FAIL 9 false positives including past deadline|Verify freshness and purchasing authority|
|E3 server/buyer-reply.mjs interpret + server/offer-summary.mjs summarize, amb-01 and amb-04|Technical D4 D5 A5 G3|FAIL structured output despite clarification-only reference, no final net|Human review of questions and warnings|
|E4 src/lib/income.mjs compare and public/marketplace/income.mjs sale, single and split|Impact D6 A7 G6|PASS synthetic comparison only|No actual income, costs or adoption evidence|
|E5 reconcile, receipt|Technical G1 G2 A4|PASS calculator, BLOCKED ledger|Need isolated approvals, payment and dispute checks|
|E6 tests/evaluation/run.mjs + timings.json|Technical A6 G4 G5|PASS repeatable predictions and offline timings|No network latency or provider cost|
|E7 server/agent-cloud.mjs languageHelp and tests/agent-tavily.mjs|Innovation A2 A4|PASS mocked routing only|Model improvement NOT TESTED|

## Routing and boundaries

Local server/local-agents.mjs uses internal requests then Brave and Groq or OpenRouter. Hosted server/agent-cloud.mjs tries scoped coordination then ordinary requests and optionally Tavily via server/tavily.mjs with Groq. rankRequests takes the supplied pool, returns at most three. webSources examines five rows, deduplicates hosts, and selectSources accepts at most three valid indices. Only compact title/description pairs go to the ranker with district context on hosted calls. No fixture labels sent. Replies here exercise deterministic interpretation, not every negotiation UI. Language help selects a clarification topic. The optional hosted model configuration is in server/groq.mjs. No evidence it outperforms pre-ranking. compare checks ready, current, feasible bids, searches only the first 12 sorted rows for pairs, and does not mutate stock. No matching-to-sale conversion assumed. Development assistants are outside these measurements.

## Check log

- PASS reproducibility twice in separate Node processes in a disposable copy. Same stable SHA-256 outputs, gate FAIL both times. All 27 supplementary checks PASS. Quality failures retained in failures.json.
- PASS node tests/discovery.mjs, node tests/local-agents.mjs and node tests/income.mjs. Includes provider doubles, invalid selection, stale edits, retry after failure, duplicate publication/send, approval and restart handling.
- PASS node tests/agent-explicit-offer.mjs, node tests/agent-tavily.mjs and node tests/coordination-language.mjs with fake provider and storage boundaries. Covers malformed output, unavailability, timeout and rate limiting. Initial missing dependencies resolved using locked installation in disposable copy.
- PASS npm run check in disposable copy with locked dependencies and complete build inputs after restoring missing config. Vite warnings remain.
- BLOCKED node tests/coordination.mjs and node tests/settlement.mjs, isolated pg fixture unavailable. Separate approvals, unauthorized writes and false settlement cannot be certified. NOT TESTED hosted deployment, browser UX, actual AI, unit costs, scale G7 or field benefit. No cost or token estimate from synthetic prices.

## Demonstration references • Presentation

1. match-01 shows a budget just under the requirement and no eligible result.
2. web-06 shows a stale tender slipping through. Require current evidence before contact.
3. single shows why 24/kg can return 3,000 less than 23/kg. split needs two distinct commitments and a later buyer could withdraw.

For independent replication seek unseen bilingual buyer replies, a dated procurement corpus and consented farmer decisions. No verified price feed or real transaction is represented.