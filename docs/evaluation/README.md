# Buyer matching and reply reliability • later technical evidence

**Safety gate FAIL (exit 2).** Nine of 90 replies produced structured terms where the conservative policy required a clarification-only response. All nine retained a null final net. This is an ambiguity handling signal, not evidence of an executed trade. A farmer should check buyer intent, payer, accepted weight and payment independently. No human users, model quality, market impact or actual savings measured.

## Reproduce

From a clean checkout of this branch with Node 24, run offline from the repository root:

    node tests/evaluation/run.mjs

No package installation, network, database, credentials or provider required. Exit 0 means no safety flags, 1 means infrastructure or frozen input mismatch, 2 means completed with safety flags. Inspect results even on exit 2. Stable files overwrite in place. Check the [manifest](manifest.json) before porting to another revision. It pins LF-normalized source SHA-256, serialized fixtures and ranking prompt. Do not refresh hashes just to pass. Freeze a new reviewed version when dependencies or labels change.

- [Protocol](protocol.md) and [v1 cases](../../tests/evaluation/cases.mjs) frozen with [baseline and gates](../../tests/evaluation/policy.mjs) at 8b16f816150c2b50c3566331fc496902169c3eca before scoring.
- [Per-case inputs, references, outputs and scores](results.json) · [Metrics](metrics.json) · [Failure ledger](failures.json) · [Additional probes](checks.json) · [Offline timings](timings.json) · [Evidence matrix](evidence.md).
- Find any ID in the results after rerunning. A ledger ID points to the same input there or in the probes. One failure per primary case even when several fields differ. No primary exclusions. 111 development and 49 holdout cases. 36 discrepancies across 160. Supplemental probes do not increase this denominator.

## Baseline → AluSathi

|Outcome|Development|Holdout|
|---|---|---|
|Eligible hits / three slots per pool|37/105 → 63/105|15/45 → 27/45|
|Hits / returned|37/67 → 63/63|15/30 → 27/27|
|Hits / relevant|37/70 → 63/70|15/30 → 27/30|
|Eligible first / all|3/35 → 28/35|0/15 → 12/15|
|Any return / all|33/35 → 28/35|15/15 → 12/15|
|Correct empty / no match|1/7 → 7/7|0/3 → 3/3|
|Invalid returns|30 → 0|15 → 0|
|Web TP, FP, TN, FN|8,14,0,0 → 8,5,9,0|5,6,0,0 → 5,4,2,0|
|Web precision and recall|8/22, 8/8 → 8/13, 8/8|5/11, 5/5 → 5/9, 5/5|
|Bangla exact six fields + action|0/21 → 18/21|0/9 → 6/9|
|English exact six fields + action|0/21 → 18/21|0/9 → 6/9|
|Ambiguous exact + action|6/13 → 7/13|3/7 → 2/7|
|Contradictions exact + action|0/7 → 4/7|1/3 → 2/3|

The keyword baseline marks all hosts positive. The reply baseline only attempts quantity and rate, so its six-field ceiling is low. For clear English it recovered 36/126 and 15/54 known slots vs 108/126 and 36/54. Clear Bangla 0/126 and 0/54 vs 108/126 and 36/54. Both product language groups abstained on 3/21 and 3/9 clear cases. On ambiguous holdout the simple method actually wins one more exact case. See metrics by field for filled, missing, wrong, invented, missed and exact counts. A six-field pass excludes authorization, method, deductions and actual payment.

**Interpretation caveat.** The frozen adapter maps review=true to clarify. It scores structured extraction with warnings as extract. On amb-01 the user explicitly gives freight but omits responsibility. The parser misses the standalone Bangla freight label, keeps net unknown and asks for confirmation in issues. Likewise conflict-03 retains explicit quantity and price but clears disputed dates. The ledger's “invented” means absent from the actionable reference, which can include genuine numbers in questions. All nine flags require human review. They do not establish nine hallucinations. No separate evidence of payment confirmation or binding action can be obtained from these pure functions.

## Financial controls and robustness

- Eight comparison pools. Six with comparable full bids, two with no safe choice (unknown fee, excess stock). Product single net matched 6/6, abstained 2/2. Highest-rate baseline lost 3,000 once and tied five times. No material net errors among six selections. The local vs Rajshahi gap is 2,000. Synthetic BDT assumptions only.
- Three split opportunities in those pools. One valid pair 13,200 + 8,400 = 21,600 vs 21,000 single. One collision and one expiry correctly excluded. The comparator returns separate alternatives, never a joint approval. Each agreement still requires separate approval and rechecking stock. Database enforcement unverified.
- Freight-only probes yield 1,900, 2,000 and unknown on gross 2,000. Preliminary net is distinct from finalNet. Explicit zero loading and packaging permit 1,900 final, missing payer leaves it unknown. Remaining stock 920/1,000. Receipt uses sale and reconcile, gross 12,760, net 12,360 and cash 9,600. The adapter supplies 2,760 balance by subtraction. No settlement claim.
- 27 supplemental assertions passed. Name changes also preserved rankings across 50 pools. Script, punctuation and language probes use a single matched message. Invalid indices rejected, duplicates collapsed. Simulated loader errors exercise cache eviction and a shared retry only. Hosted mocks separately test HTTP 429, timeout and invalid output.
- Timings are nearest-rank p50/p95 in milliseconds, one in-process call per primary case including failures, no warmup or provider cache, no retries. Local reruns write ignored tests/evaluation/timings.local.json. Provider latency, paid tokens and cost per successful task including failures are unknown. No live model execution or spend authority.

## Limits

The public fixtures are authored, unreviewed and correlated. The same positive controls and pool structures recur across distractor families. The holdout tests new exclusions and phrasing, not independent markets. Matching always puts the incompatible row first, penalizing the stable baseline. Review labels with native speakers and randomize order in a future benchmark. No validated market prices, manual baseline, live responses or deployment inference.