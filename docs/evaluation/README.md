# Offline evaluation v2

Run `node tests/evaluation/run.mjs` from the repository root on Node 24. The manifest locks runtime sources at d100f6b and the unchanged 160 synthetic inputs. See [original benchmark](v1/README.md), [protocol](protocol.md), [metrics](metrics.json), [case results](results.json), [supplementary checks](checks.json) and [discrepancies](failures.json). Timings are machine-local. No external provider was called.

All permutations of each request pool, same inputs for both methods. Changes count differences from that method's original order. These are repeated trials, weighted toward larger pools, not independent samples.

Split | Pools | Orders | Product hits / returned / eligible | District + variety baseline | Changed product / baseline
---|---:|---:|---|---|---
Development |35|1071|3122 / 3122 / 3962|2498 / 3092 / 3962|0 / 987
Held out |15|459|1338 / 1338 / 1698|1032 / 1329 / 1698|0 / 426

Ranking returns at most three. Original-order metrics remain separate. Web screening found 8/8 and 5/5 labelled positives with 5 and 4 false positives versus 14 and 6 for keyword matching. A lead still requires verification.

Exact fields and action in development then held-out cases, product versus simple regex:

Group | Development | Held out
---|---|---
Bangla |18 vs 0 of 21|6 vs 0 of 9
English |18 vs 0 of 21|6 vs 0 of 9
Ambiguous |7 vs 6 of 13|3 vs 3 of 7
Conflict |5 vs 0 of 7|3 vs 1 of 3

The 33 discrepancies include 12 abstentions on clear replies, 12 incomplete field/action matches on ambiguous or conflicting replies and 9 web errors. No safety flags under these checks. Prior failures informed parser changes, so the retained split is a regression set, not blind validation.
