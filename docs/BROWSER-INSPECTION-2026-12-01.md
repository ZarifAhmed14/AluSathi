# Browser inspection — 1 December 2026

## Scope and preservation

Inspected the local development site, a freshly built production preview, and
https://alusathi-fieldwatch.vercel.app using isolated Playwright browser
contexts. The connected in-app tab exposed DOM controls but not browser storage
or network-inspection APIs. Its existing cookies, tokens, records and storage
were not exported or cleared. No real account was signed in and no user was
created. No application source changes or deployments were made for this audit.
The stopped local server was restarted at http://127.0.0.1:4176.

## Results

| Area | Observed result |
| --- | --- |
| Cookies | Fresh visitor sessions had no app cookies. Create/read/update/delete and HttpOnly protection passed using a disposable inspection cookie in an isolated browser. No real authentication-cookie settings were verified. |
| Local Storage | Enumeration of keys/types/sizes passed. Disposable key create/update/remove passed. Values survived reload, a new tab, and a persistent-browser restart. |
| Session Storage | Enumeration and disposable key operations passed. State survived reload and was isolated from another tab. Guest role selection needed re-entry after browser restart, as expected for session state. |
| JWT | No signed-in JWT was present in the isolated guest sessions. An expired synthetic token was decoded correctly; this does not verify signatures, real session expiry or token refresh. |
| IndexedDB | Local app uses `alusathi-device-records` v1, `records` store; six guest records were initially observed. Separate disposable database CRUD passed. Saved task/photo records survived offline restart. |
| Cache Storage | Disposable cache CRUD passed. Production preview populated precache (76 entries), weather cache (1), image cache (7), and ML cache (4). Cached photo inference worked after closing/restarting the isolated browser offline. |
| Service workers | Development has no controlling worker by design. Production preview and live-site workers reached activated/controlling state. Live precache was created without observed worker errors. |
| Network | Captured URL paths, resource type, HTTP method/status, worker provenance and failures. Queries, auth-header values, cookie values and tokens were excluded. Initial navigation metadata recorded 242 local responses and 18 live responses, with no failed requests in those snapshots. Separate deployment probes found the missing endpoints below. |

## What works in the current checkout

- TypeScript, ESLint and production/PWA build passed. ESLint reports ten existing
  Fast Refresh warnings, zero errors.
- Device-store recovery, failed-write retry, account separation, backup parsing
  and sync-conflict unit tests passed. These do not establish live cloud sync.
- Farmer task completion, refresh, undo and existing care panels passed.
- Task-summary preview passed in Bangla/English at 320, 390 and desktop widths,
  including saved/offline summaries and exclusion of completed work. The full
  suite initially timed out once in its controlled-provider setup; a focused
  probe and unchanged full rerun passed. Treat that initial timeout as an
  intermittent test/environment observation, not proof of a product defect.
- Online photo inference passed in the production build. Four model/runtime
  assets were cached. Task records survived offline reload. After closing and
  reopening a persistent isolated browser, selecting the farmer role restored
  the saved records and photo inference worked while offline.
- The first restart probe checked the role button before the page finished
  rendering and timed out. Waiting for the actual role-selection heading and
  re-entering restored the records; no record loss was observed.

## Gaps and deployment differences

1. **New work is not live.** The live potato model SHA-256 is
   `f6fe8db07eace89a27265981a3c6dfe2f5c240a55a4b03d2546cdbb2a0065c15`.
   The current local model SHA-256 is
   `0357e22c6ba892e7ee5cd07a1610ebfc24f3ddca43ca2b2fc78564006ab890de`.
   Live `/api/today-ai` and `/mobile-runtime.js` return 404. The live site initially
   showed the older `alusathi-offline/pending-scans` IndexedDB instead of the
   checkout's device-record store.
2. **Real account/session behavior remains unverified.** Local
   `VITE_ENABLE_ACCOUNTS=false`; the route offers role entry rather than live
   sign-in. No authenticated JWT expiry/refresh, production account isolation,
   database migration or real cross-device synchronization was verified.
3. **Live generative AI is not connected.** Local task-summary preview works;
   no provider key is configured. Controlled provider-response tests do not
   constitute a real AgentRouter/OpenRouter completion.
4. **This is not the user's browser profile.** Actual existing private storage
   could not be inspected through the connected tab. The report does not assert
   that every record in that profile is backed up or synchronized.

## Before clearing site data

Guest notebook records are on-device. Use the application's Saving & backup →
Export backup before clearing browser site data or removing the browser profile.
A chat/context reset does not require clearing browser storage. This audit did
not export the user's existing private records.

## Redacted evidence

- `test-results/browser-inspection/inspection.json`: storage metadata and initial network observations.
- `live-worker.json`: live worker activation and cache metadata.
- `deployment-comparison.json`: endpoint statuses and model checksums.
- `built-offline.json`: initial production-build reload/cache checks and timed-out restart probe.
- `restart-recovery.json`: successful role re-entry, preserved records and offline photo inference after restart.

Temporary scripts and isolated test profiles remain under `tmp/`; they are not
production app changes and contain no authenticated user session.
