# Public evidence | local reassessment

Start with /evidence. Sources pinned to ea3d6ad include the reviewed synthetic ranking comparison and field protocol. The financial summary and tests use the local 099b2e4 corrections. No claim of competition-day deployment. The static registry is public/evidence.json. Its version, observation date and scope apply to all records. Application boot may check the current session. The walkthrough itself has no API or storage.

## Reproduce

Use Node 24 and npm ci. Run node tests/commercial.mjs and node scripts/evidence.mjs --check to compare committed data. Intentional assumption changes require node scripts/commercial.mjs then node scripts/evidence.mjs. Inspect the generated changes before accepting them. No provider credentials needed.

Run npm run check then npm run preview -- --host 127.0.0.1 --port 4175. In another terminal run npx playwright install chromium then node tests/evidence.mjs. This checks direct paths, rewrite declarations, language, local source paths, costs, partial balances, navigation and projections. Vite preview does not verify hosted rewrites. For the account-enabled regression build follow docs/market-logistics.md. Database suites additionally depend on the sibling test harness described by tests/settlement-db.mjs and PostgreSQL on loopback. Run tests/settlement-server.mjs with Node before tests/financial-sync.mjs, restart fresh before tests/settlement-browser.mjs.

## Approved aggregates only

Only reviewed aggregates belong in src/evidence/approved.ts. Add one typed entry per metric with page, unique topic, repository-relative public source, version, ISO date, denominator, bilingual summary and limits. Pin the source base to a reviewed public commit containing those reports before release. Replace only corresponding pending notices and update registry status and pending tests after review. Never ingest raw responses, interview files or contacts.

For #22 separate ranking, ordering permutations, language, missing terms, unsafe recommendations and baseline by development versus held-out split and rule versus provider mode. Include method, numerator, failures, comparator and command. For #21 require approved consent, matched grade, date, market and quantity, documented receipts, costs, losses, missing matches and observation window. Suppress identifiable groups. Do not pool field results with simulations.
