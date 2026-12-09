# AluSathi: local performance review — 9 December 2026

Implemented and verified locally in `D:\Projects\AluSathi`. Nothing was committed, pushed or deployed. No dependency versions, AI prompts, models, API handlers, permissions or stored-data formats were changed.

## Baseline and scope

- Git HEAD: `2d495f190624e18a87dd7689dd82a80ce86cfa54`.
- Branch: `codex/buyer-discovery-and-shared-listings`.
- The checkout already contained **247 Git-status entries**. These measurements describe that working tree, not a clean checkout of HEAD.
- Recorded SHA-256 hashes for **722 existing, non-ignored files**, Git status, package scripts, tool versions and expected journeys before editing. Original copies of edited files and the complete original production build are retained privately.
- Verified the competition app through its React entry points, farmer/account/admin routes, buyer marketplace and existing AluSathi features. Read global/workspace instructions; no additional instructions were found inside this checkout.
- Used Ponytail for narrow changes, VibeSec for changed-path security review and Playwright for browser verification.

Private evidence directory: `.local-data/performance-2026-12-09/` (already Git-ignored).

## Measured results

Three fresh-browser runs per route and viewport, before and after; values below are medians. Bytes are completed CDP response-transfer bytes, including response headers and server compression. These are **local production-preview measurements**, not live Vercel/CDN measurements.

| Viewport | Route | Before bytes | After bytes | Reduction |
|---|---|---:|---:|---:|
| 1440 × 900 | `/` | 3,724,157 | 2,859,307 | 23.22% |
| 1440 × 900 | `/farmer#photos` | 989,497 | 826,526 | 16.47% |
| 1440 × 900 | `/farmer#season` | 1,364,503 | 1,201,532 | 11.94% |
| 1440 × 900 | `/marketplace/buyer.html` | 5,962,782 | 5,036,122 | 15.54% |
| 1440 × 900 | `/signup` | 1,358,157 | 629,965 | 53.62% |
| 1440 × 900 | `/admin` | 1,031,479 | 515,079 | 50.06% |
| 390 × 844 | `/` | 3,001,951 | 2,137,101 | 28.81% |
| 390 × 844 | `/farmer#photos` | 989,497 | 826,526 | 16.47% |
| 390 × 844 | `/farmer#season` | 1,364,503 | 1,201,532 | 11.94% |
| 390 × 844 | `/marketplace/buyer.html` | 2,399,036 | 2,399,036 | 0% |
| 390 × 844 | `/signup` | 1,358,157 | 629,965 | 53.62% |
| 390 × 844 | `/admin` | 1,031,479 | 515,079 | 50.06% |

The large buyer cover is outside the phone's initial loading region, so no phone buyer-page reduction is claimed.

### Initial JavaScript, CSS and request counts

| Route group | Transferred JS before → after | Transferred CSS before → after | Requests, desktop / phone before → after |
|---|---:|---:|---|
| Homepage | 196,608 → 196,608 B | 46,247 → 46,326 B | 27 → 27 / 25 → 25 |
| Farmer photos | 314,339 → 314,366 B | 63,378 → 63,457 B | 29 → 29 / 29 → 29 |
| Farmer season | 314,339 → 314,366 B | 63,378 → 63,457 B | 26 → 26 / 26 → 26 |
| Buyer | 177,913 → 177,913 B | 41,092 → 41,092 B | 62 → 62 / 56 → 56 |
| Signup | 196,608 → 196,608 B | 46,247 → 46,326 B | 19 → 19 / 19 → 19 |
| Admin | 196,608 → 196,608 B | 46,247 → 46,326 B | 21 → 19 / 21 → 19 |

Admin polls periodically. Its request-count difference is an observation-window effect, not a change to polling behavior. No JavaScript-size or general request-count improvement is claimed. The font fallbacks add a small CSS overhead; the scene guard adds a small farmer-JS overhead.

Build assets: main JS remains **445,202 B**, mobile runtime remains **202,511 B**, shared entry CSS changes from **229,251 B to 229,845 B**. Eager route imports were inspected but retained; this change does not alter routing, suspense/loading boundaries or storage initialization.

### Timing results and limits

“Ready” means the representative page selector is present. “Fonts ready” means `document.fonts.ready` has resolved after that selector. These are not LCP, full-page completion or interaction-latency measurements.

| Viewport / route | Ready ms before → after | Fonts-ready ms before → after |
|---|---:|---:|
| Desktop home | 1,453 → 1,513 | 3,099 → 2,084 |
| Desktop photos | 1,768 → 1,809 | 1,867 → 1,954 |
| Desktop season | 1,908 → 1,824 | 2,198 → 2,118 |
| Desktop buyer | 1,213 → 1,181 | 4,047 → 4,025 |
| Desktop signup | 1,058 → 1,019 | 1,915 → 1,331 |
| Desktop admin | 958 → 994 | 1,653 → 1,260 |
| Phone home | 1,476 → 1,521 | 2,997 → 1,898 |
| Phone photos | 1,828 → 1,732 | 1,838 → 1,860 |
| Phone season | 1,872 → 1,883 | 2,180 → 2,141 |
| Phone buyer | 1,177 → 1,138 | 3,720 → 3,612 |
| Phone signup | 1,057 → 1,007 | 1,925 → 1,341 |
| Phone admin | 968 → 937 | 1,697 → 1,236 |

Homepage fonts settle about **1.10 seconds earlier on the phone-sized viewport** and 1.02 seconds earlier on desktop under this protocol. Timing is not uniformly better: desktop photo fonts finish 87 ms later, for example. Three samples do not establish small timing differences as significant. No blanket “the entire website is X% faster” claim is justified.

An additional existing slow-network check passed before and after at 360 × 800, 250 ms latency and 180 KiB/s download. Its one-run homepage ready time was 17,545 → 12,194 ms; other routes were mixed. Treat that as diagnostic evidence, not a repeated speed benchmark. Full raw results are retained.

### Assets, offline cache and disk tradeoff

- Eleven complete fonts: **1,523,628 B TTF → 536,928 B WOFF2**, with all glyphs, outlines, hinting, metrics and layout tables checked. No glyph subsetting or font-family replacement.
- Four catalogue covers: **12,321,755 B PNG → 8,311,468 B lossless WebP**. Exact decoded RGB pixels and dimensions match for every cover. No resizing or quality reduction.
- Offline precache: **4,046.21 KiB → 3,083.26 KiB**, about **23.8% smaller**, with 85 entries in both builds. All eleven font weights load after offline restart.
- Original TTF and PNG URLs remain available. Consequently the **whole build directory grows from 167,857,762 B to 176,706,817 B**. The wins are download size, font completion and offline-cache size; this is not a disk-artifact-size reduction.

## Changed files and reasons

Only these six existing files differ from the initial hash inventory. No existing files were deleted; every other initially recorded file still matches.

| File | Change |
|---|---|
| `src/index.css` | Prefer lossless WOFF2 for the existing eleven font faces; retain original TTF fallbacks and all existing family/weight/display settings. |
| `vite.config.ts` | Exclude the duplicate original TTF copies from new offline precaches. Their public URLs remain served. |
| `public/marketplace/app.js` | Change the internally generated catalogue-cover extension to the new lossless WebP copies. Uploaded photos and stored listing records are unchanged. |
| `src/components/FarmerToday.tsx` | Render its stateless, `aria-hidden` decorative scene only while the Today tab is visible. Keep the task component, hooks, forms and state mounted. |
| `src/components/AluSathiDashboard.tsx` | Pass the existing tab visibility into that decorative-scene guard. |
| `eslint.config.js` | Exclude already Git-ignored `tmp`, `.local-data` and `test-results` directories, including an old copied checkout. Active source and existing test assertions remain intact. |

New assets: `public/fonts/*.woff2` and four `public/marketplace/demo-lots/potato-0[2-5]-v2.webp` files.

New authoring/verification files:

- `scripts/compress-fonts.py`: reproduce the font packing and verify font parity with `--check`.
- `scripts/compress-catalogue-images.mjs`: reproduce lossless covers and verify exact pixels with `--check`; uses the already installed Sharp dependency.
- `tests/performance-routes.cjs`: repeat the six-route, two-viewport production measurements.
- `tests/font-rendering.cjs`: compare copy, geometry, computed styles and viewport screenshots with the original build.
- `tests/font-delivery.cjs`: verify all weights, WOFF2 delivery, original TTF fallback, cache deduplication and offline reload.
- `tests/farmer-scene-loading.cjs`: prove hidden decorations are deferred, visible decorations load and expanded task state survives tab switches.

The first font/image-only experiment exposed a hidden-decoration download that made season transfers higher. Its raw measurements are retained as `after-assets-only-metrics.json`. The focused scene regression test failed before the guard and passes afterward. Those intermediate measurements are not used in the final tables.

## Expected workflows and browser verification

The expected outcomes were written before product edits in `.local-data/performance-2026-12-09/acceptance.md`: homepage language/palette/previews and growing-time controls; role entry; farmer photo/camera, task/season/notebook/market navigation; sale validation/retry/privacy; buyer filters/details/comparison/calculator/notebook/backup; signup validation/recovery states; admin authorization and missing-key states; routes and aliases.

- **96 page checks:** 24 routes × Bangla/English × desktop/phone. Body text, visible text/control geometry, computed styles and overflow match the original build exactly. 87 viewport captures are pixel-identical. The other nine contain small raster/illustration differences; inspected differences do not change geometry or copy. This is not a claim that every screenshot pixel matches.
- **180 phone route checks:** Chromium, Firefox and WebKit at 320/390/430/768 px, with actual notebook save/reload and backup-dialog interaction. Pass before and after.
- Existing tests exercise actual keyboard-operated homepage previews, signup forms and error/retry, camera capture/cancel/denial using a fake camera, buyer comparison/calculation dialogs, actual embedded banners, notebook export/restore and offline marketplace loading.
- Simulated two-device account saving, offline/reconnect sync, isolation and conflict preservation pass. Providers are mocked; no real accounts or emails are created.
- Shared listing publication, lost-response retry, separate-browser visibility, contact privacy and ownership checks pass on a separate development server/database. An initial cold-development navigation timed out; the warmed rerun and publish-retry test passed. This is additional development-backend verification, not proof of a deployed publishing backend.

### Build, type and lint checks

`npm run check` passed before and after. Its exact chain is:

```text
tsc -p tsconfig.app.json --noEmit && eslint . && vite build
```

Zero errors; 30 baseline lint warnings versus 10 afterward. This reduction comes from excluding temporary copied source, not weakening lint rules or correcting 20 product bugs. A separate `npx eslint .` timing was 15,372 → 7,099 ms; this single tooling sample is not a website-speed claim. Build elapsed times are not compared because build caches warmed.

### Unit and API checks

All ten commands pass before and on the final source:

```powershell
$tests = @('mobile-store.mjs','account-api.mjs','admin-api.mjs',
  'shared-listings-storage.mjs','local-agents.mjs','today-ai.mjs',
  'today-actions-from-photo.mjs','marketplace-money.mjs',
  'buyer-budget.mjs','demo-listing-details.mjs')
foreach ($test in $tests) { node "tests/$test"; if ($LASTEXITCODE) { throw $test } }
python -m unittest tests.test_inference_policy
```

Python: three tests pass before and after. The API/storage tests cover access/origin checks, private sessions, recovery authorization, account separation, failed-save recovery, ownership, contact privacy, idempotency, invalid AI output, quota and failure fallbacks. They use isolated data and injected providers.

### Existing browser suites

Set `$env:BASE_URL='http://127.0.0.1:4206'`; run `node tests/<filename>` for each entry below. All existing assertions were preserved.

**Pass before and on final build (14):**

```text
homepage-farmer-preview.cjs   homepage-buyer-preview.cjs
buyer-comparison.cjs         signup-farmer-ux.cjs
camera-capture.cjs           banner-loading.cjs
security-browser.cjs         leaf-triage.cjs
backup-recovery.cjs          mobile-images.cjs
marketplace-offline.cjs      phone-compatibility.cjs
account-offline.cjs          phone-slow-network.cjs
```

Standalone growing-time controls also pass before/after:

```powershell
$env:BASE_URL='http://127.0.0.1:4206/life-cycle'
node tests/potato-life-cycle.cjs
```

**Fail before and on final build (8):**

| Existing test | Observed failure; left unchanged |
|---|---|
| `login-roles.cjs` | Expects old account-heading wording. |
| `farmer-weather.cjs` | Expects Day 20; current output is Day 21. |
| `farmer-home-v2.cjs` | Expected navigation list differs from current navigation. |
| `landing-motion.cjs` | Expects three old `.journey-step` elements; finds zero. |
| `farmer-field-first.cjs` | Times out waiting for the expected ২৩° weather text. |
| `account-recovery.cjs` | `page.reload` aborts during a navigation/reload race. Full recovery-browser success is unverified. |
| `offline-pack.cjs` | Times out looking for the former homepage offline-download button. |
| `marketplace-local.cjs` | Times out looking for the former homepage bottom-navigation market link. |

These are baseline failures, not repaired functionality or passing checks. Some appear stale; no assumption that every failure is harmless is required for this report. The independent current-workflow checks above pass.

## Reproducing the measurements

Toolchain used: Windows x64, Node `24.13.0`, npm `11.6.2`, Vite `8.3.7`, Playwright `1.64.0`, bundled Chromium `156.0.8078.4`. Authoring checks used FontTools `4.61.1`, Brotli `1.2.1`, and installed Sharp `0.35.5`. Authoring packages are not required to run or build the application.

Production benchmark settings: fresh context per run, HTTP cache disabled, service workers blocked, English, reduced motion, desktop Chromium with 1440 × 900 / 390 × 844 viewports; 4× CPU slowdown, 40 ms RTT, 10 Mbps download and 2 Mbps upload. No scrolling. Wait for the route selector and current fonts, then observe for three seconds. Block outside requests and supply the same API fixtures on both builds. Reduced motion stabilizes growing-stage content; normal-motion controls and banners are exercised separately by existing tests.

Use the original archive in one terminal to reproduce the baseline:

```powershell
Set-Location D:\Projects\AluSathi
npm run preview -- --host 127.0.0.1 --port 4206 --strictPort --outDir .local-data/performance-2026-12-09/before-dist
```

In another terminal:

```powershell
Set-Location D:\Projects\AluSathi
$env:BASE_URL='http://127.0.0.1:4206'
node tests/performance-routes.cjs before-rerun
```

Stop that preview, then serve the current production build on the same port and repeat without concurrent builds or test browsers:

```powershell
npm run check
npm run preview -- --host 127.0.0.1 --port 4206 --strictPort
# In the second terminal:
node tests/performance-routes.cjs after-rerun
```

The scripts write phase-specific JSON and screenshots under the evidence directory. The accepted results are `before-metrics.json`, `after-metrics.json` and `comparison.json`. Earlier exploratory/candidate files are separately named.

Additional focused checks, against the current preview:

```powershell
$env:BASE_URL='http://127.0.0.1:4206'
node tests/font-delivery.cjs
node tests/farmer-scene-loading.cjs
node tests/font-rendering.cjs after
node scripts/compress-catalogue-images.mjs --check
# This machine's private Brotli authoring install:
$env:PYTHONPATH=(Resolve-Path .local-data/performance-2026-12-09/font-tools).Path
python scripts/compress-fonts.py --check
```

For another machine, install the optional authoring tools in that private folder with `python -m pip install --target .local-data/performance-2026-12-09/font-tools "fonttools[woff]==4.61.1" "Brotli==1.2.1"`. They are needed only for font regeneration/parity checking and do not add an application dependency. The 96-page comparison requires the retained baseline snapshots and the same browser version.

Publishing verification was run separately:

```powershell
$env:ALUSATHI_LISTINGS_DB='.local-data/performance-2026-12-09/publish-tests.sqlite'
npm run dev -- --host 127.0.0.1 --port 4208 --strictPort
# Second terminal:
$env:BASE_URL='http://127.0.0.1:4208'
node tests/shared-listings.cjs
node tests/publish-retry.cjs
```

Keep the test database separate from the farmer's existing database. This verification used the locally configured no-AI-key state; it did not send real outreach.

## Security, preservation and remaining limits

- VibeSec changed-path review found no new input surface, HTML injection path, credential exposure, weakened authorization/origin check, upload allowance or storage boundary. Existing XSS, account, admin and listing-ownership checks pass. The server-source fingerprint and accounts-enabled build flag match baseline.
- A narrow secret-pattern check of twelve generated JS assets found zero matching private-key patterns. This is not an exhaustive secret audit.
- `npm audit --omit=dev --json` reports **six existing affected packages: one high and five moderate**. The high advisory is `ws` via Supabase's Node realtime dependency; the others are `glob`, `minimatch`, `terser`, `vite-plugin-pwa` and `workbox-build`. Package files and lockfile are unchanged. This report does not establish exploitability or clear the whole application of security issues.
- `git diff --check` reports pre-existing blank lines at EOF in `docs/EXTERNAL-BUYERS-EXPERIMENT.md:41` and `docs/WHATSAPP-BUYER-GROUPS.md:23`. Both files match their initial hashes. The optimization's isolated patch was inspected separately.
- No existing tests or acceptance assertions were edited. The hash comparison confirms only the six listed existing files changed, with no missing files. Existing API code, model files, package files, copy and unrelated user edits remain intact.
- **Application AI tokens: unmeasured.** No production AI key was configured for the existing feature. No live same-model input/output comparison was possible, so no context or safeguards were removed and no token-saving claim is made.
- **Codex token cost/savings: unmeasured.** Used targeted reads, concise log files and a private checkpoint instead of loading whole datasets or dumping full test logs.
- Physical phones, installed APKs, live provider accounts/emails, production database permissions, production CDN behavior and live AI quality were not validated here. No Android build, deployment or production write was performed.
- The preview's unmocked `/api/public-listings` proxy logged `ECONNREFUSED` for `127.0.0.1:8765`: that backend was not running. Benchmark reads were stubbed consistently; publication was verified through the separate development handler. Production listing integration remains unverified.
- The listed suites were run; this is not a run of every historical test under `tests/`, nor a new ML training/evaluation exercise.

Useful evidence: `baseline-status.txt`, `baseline-files.json`, `changed-existing-files.json`, `isolated-changes.patch`, `before-dist/`, before/after check logs, final unit/browser JSON, font/layout screenshots, parity logs, dependency-audit JSON and the raw benchmark runs, all in `.local-data/performance-2026-12-09/`.
