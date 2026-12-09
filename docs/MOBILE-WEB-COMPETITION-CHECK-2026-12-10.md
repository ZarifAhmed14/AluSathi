# Mobile website competition check — 10 December 2026

Scope: the existing AluSathi website at 360 px and 390 px. Native Android builds, buyer recruitment, new providers, live AI and real outreach are excluded. Messaging was explicitly postponed until these checks finish.

## Revision and changes

Application source tested: `e60db85ee63a5c5ef77ad71a1982ae774089df76` on `codex/performance-review-test`. No files under `src/`, `public/`, `api/`, package configuration or database migrations were changed in this task. The production source/server fingerprints match the previous verified build. The final local test/report commit is recorded in the handoff and private verification JSON.

The three requested journeys passed without a product-code fix. Changes are confined to verification:

- `tests/mobile-competition-flows.cjs`: actual mobile navigation, fake-camera capture and denied-permission recovery, gallery upload through a file chooser, real ONNX screening, automatic photo-note saving/reload, expense entry/reload, buyer filtering/comparison and manual cost/profit calculation. Checks whole-page overflow against the actual requested device width, controls inside short viewports, and close/calculate/save access.
- `tests/live-account-sync.cjs`: explicitly opt-in checks using two temporary accounts against the existing Supabase project. No credentials are embedded or saved. Accounts and their test records are cleaned up.
- `tests/account-recovery.cjs`: wait for the app's account-workspace reload before deliberately testing a manual reload. The old test raced those two navigations. All original signup/reset/expired-link assertions remain; the expired-link screen now uses the same phone width. `TEST_WIDTH` selects 360 or 390.

The new harness initially had two incorrect assertions: a model URL check ignored its version query string, and an English sentence check used older wording. Duplicate notebook text also needed a row-header locator. These were test defects, not website failures; product copy and recognition logic were not changed to accommodate them.

## Three mobile journeys

The production build is served at `http://127.0.0.1:4176` using Playwright Chromium with touch/mobile emulation. Each case uses fresh browser storage. Weather and public-listing availability are isolated; actual local ONNX files execute, rather than mocked recognition output. API credentials, mail and AI are not needed for these local guest journeys.

The optional local public-listings backend on port 8765 was unavailable (connection refused). Buyer checks use the requested sample catalogue; live shared-listing retrieval and publishing were not verified by these journeys.

| Journey | 360 Bangla | 360 English | 390 Bangla | 390 English |
|---|---|---|---|---|
| Capture/upload → screening → notebook → reload | Pass | Pass | Pass | Pass |
| Add expense → save → reload → find entry | Pass | Pass | Pass | Pass |
| Open buyer page → filter → compare → cost/profit calculation | Pass | Pass | Pass | Pass |

The photo note is saved automatically after a completed screening; it appears under **Khata → Work and photos → Photos**. This is model-wiring evidence using the repository's attributed potato fixture, not a new recognition-accuracy evaluation or a guarantee about field photos.

Camera capture uses Chromium's fake media device. Permission denial is injected as `NotAllowedError`; site-settings guidance appears, the close control remains reachable, and uploading a real fixture through the gallery remains possible afterward. The separate existing camera suite also checks track cleanup, cancel, navigation away and late permission resolution.

No horizontal whole-page overflow or inaccessible tested dialog control was found. Comparison and calculator forms were exercised at 420 px height, with focused inputs and reachable calculate/close/save controls. This is a **short-viewport stress test**, not proof of a real Android on-screen keyboard's behavior. Intentional scrolling inside notebook/comparison tables is retained.

## Real accounts and Supabase syncing

The existing project `wztcmrrraglfzuszxgtf` is active and reachable. Local public configuration already enables accounts. Email signup is enabled; email confirmation remains required. No authentication settings were relaxed.

Authenticated CLI access was established using the user's one-time login flow. Administrative test credentials were read in memory only, passed only to the Node test process, and never exposed to the browser or committed.

Live checks passed:

1. Create two temporary, confirmed test accounts with invalid-domain test addresses through the admin API, without sending confirmation emails.
2. Sign in through the actual website email/password form at 360 px.
3. Upload a potato fixture, execute screening and confirm its photo note reaches Supabase.
4. Save an expense without internet and reload the page offline using the website's service worker.
5. Reconnect and confirm the expense reaches the actual cloud table.
6. Sign into the same account in a fresh 390 px browser; restore both the screening photo note and one copy of the expense.
7. Sign into the other account; verify the first account's records cannot be read and unauthorized direct writes return 403.
8. Remove only the temporary accounts and verify no associated test records remain.

The final live run records two created accounts, two removed accounts and zero remaining test records. No existing user records were edited, and no real messages were sent.

### Migration state

The required objects from `supabase/migrations/202611230001_mobile_records.sql` already exist:

- `mobile_records` has row-level security enabled.
- Its authenticated SELECT policy restricts rows to `auth.uid()`.
- Anonymous reads are denied; direct authenticated INSERT/UPDATE access is denied.
- `mobile_record_put(text,text,bigint)` is a security-definer RPC with an empty search path, authenticated execution and no anonymous execution.
- The installed function includes ownership, storage limits, optimistic concurrency and safe retry handling. Live browser syncing confirms the current contract works.

No schema migration was needed or applied. The hosted migration history contains older versions and does not list this already-installed mobile migration. A blind bulk `db push`, reset or history rewrite was intentionally avoided. Aligning the complete historical migration ledger remains a separate maintenance task before future bulk database deployments; it does not currently block the tested sync journeys.

## Known browser failures

All eight previously reported failures were reproduced before changing tests.

| Existing test | Current finding | Blocks the three selected journeys? |
|---|---|---|
| `login-roles.cjs` | Expects former account heading | No; actual local entry and real sign-in were exercised separately |
| `farmer-weather.cjs` | Expects Day 20; current page shows Day 21 | No; weather/date assertion is outside these journeys |
| `farmer-home-v2.cjs` | Expected navigation list differs from current list | No; current mobile navigation was clicked in the targeted test |
| `landing-motion.cjs` | Expects removed `.journey-step` elements | No |
| `farmer-field-first.cjs` | Times out waiting for expected weather text | No; weather presentation remains a separate failing check |
| `account-recovery.cjs` | Manual reload raced account-workspace reload | Fixed in the test; all reset assertions now pass |
| `offline-pack.cjs` | Looks for former homepage download button | Not the online/warmed journeys; cold offline recognition without downloaded models is not established |
| `marketplace-local.cjs` | Looks for former bottom-navigation link | No; buyer page/filter/comparison/calculator were exercised through current controls |

Seven historical checks therefore still fail. They were not disabled or weakened, and no claim is made that the whole historical suite passes. Password recovery now passes **three consecutive runs at each width**. Its provider responses are mocked; actual confirmation/reset email delivery remains unverified.

## Commands and evidence

From `D:\Projects\AluSathi`:

```powershell
npm run check
npm run preview -- --host 127.0.0.1 --port 4176 --strictPort
```

In a second terminal:

```powershell
$env:BASE_URL='http://127.0.0.1:4176'
$env:PHASE='final'
node tests/mobile-competition-flows.cjs
$env:TEST_WIDTH='360'
node tests/account-recovery.cjs
$env:TEST_WIDTH='390'
node tests/account-recovery.cjs
node tests/camera-capture.cjs
node tests/buyer-comparison.cjs
node tests/signup-farmer-ux.cjs
node tests/account-api.mjs
node tests/mobile-store.mjs
node tests/security-browser.cjs
```

All listed affected regression checks pass. Existing camera/comparison/signup suites include desktop checks; application sources are unchanged. `npm run check` runs TypeScript, ESLint and a production build and passes with the existing ten lint warnings.

For an explicitly authorized live account check, supply `SUPABASE_SERVICE_ROLE_KEY` through a secure server-side environment, set `ALUSATHI_LIVE_ACCOUNT_TESTS=1`, and run `node tests/live-account-sync.cjs`. The test refuses to run without both. It creates and deletes only its own temporary accounts. Never prefix this credential with `VITE_` or commit it. This workstation's private CLI wrapper reads the existing key into process memory; it does not save it to a file.

Local evidence:

- `.local-data/mobile-web-2026-12-10/`: initial commit/status, production-build logs, reproduced legacy failures, recovery-repeat results, live account results and read-only Supabase policy inspection.
- `test-results/mobile-competition/final/`: screenshots and the 12-case results JSON.

VibeSec review: no new production input surface, permission, secret in client code, provider, storage format or API contract. The only existing-file change is test synchronization/viewport coverage. Existing credential, ownership and storage regression checks pass. Previous dependency advisories were not changed by this task.

## Physical Android Chrome and deferred work

`adb devices -l` found **no connected device**. No physical Android Chrome, hardware camera or real OS keyboard test was performed. No native Android project was changed, built or installed.

Live AI and buyer search remain postponed as requested. Real outreach and replies remain unconnected; the provider/channel question will be raised after these checks are finished. Main and the deployed website are unchanged; this task does not authorize merging or deploying the test branch.
