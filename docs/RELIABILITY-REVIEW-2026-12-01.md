# Backup, live consistency and phone compatibility

Checked 1 December 2026. The proposed desktop usability layouts were not implemented.
Tests used isolated browser profiles, synthetic notebook entries and no real user accounts.

## Backup and recovery

- `node tests/backup-recovery.cjs`: actual farmer and buyer forms, JSON download,
  restoration into a fresh browser, reload, and repeated restoration passed.
  No duplicate entries appeared. Malformed JSON was rejected without changing records.
  Credential-shaped storage keys were excluded from the exported file.
- `node tests/weak-network.cjs`: disconnect before save, offline expense/task saving,
  offline reload, full browser restart, role re-entry and reconnection passed.
- `node tests/mobile-store.mjs`: durable-copy recovery, stale mirror replacement,
  failed-save retry, account isolation and concurrent-change conflict handling passed.
- `BASE_URL=http://127.0.0.1:4189 node tests/account-offline.cjs`: two browser devices,
  reconnect upload/download, sign-out, account switching and conflict preservation passed
  using controlled provider responses with accounts enabled on an isolated test server.
  This does not verify real Supabase cross-device sync.
- Production and local account configuration remain disabled. No account flag was changed.
  A metadata-only anonymous Supabase request returned 401; it proves neither successful
  signed-in sync nor table/RLS correctness. Those require a separate real-account test.

Use **More → Saving & backup → Export backup** on farmer or buyer pages.
To recover, use **Restore backup** and choose the downloaded JSON file. Confirm only
after checking the file: matching records are replaced. Backups include private notes;
keep them private. Clearing all browser site data removes both browser storage copies,
so retain an exported file outside the browser.

### Website release backup

`scripts/prepare-web-release.mjs` creates a timestamped website source/build snapshot
under `D:/Backups/AluSathi/`, checks every copied file against its source, and writes a
SHA-256 manifest. It refuses symbolic links and environment files. This is a website
release backup, not a database, native-app, training-data or credential backup.

Verified release: `D:/Backups/AluSathi/web-release-2026-12-01T11-44-21-568Z`
(618 source/build files). `source/` is buildable website source; `site/` is the checked
production build. Provider settings/secrets must be restored separately. D: is a local
copy; it does not protect against loss of the PC or disk. No recurring backup schedule
was created.

## Live website consistency

Initial live inspection found `/signup` returning 404 and the newer backup runtime,
mobile stylesheet and compressed banner assets absent. The previous live app was a
different build from this checkout. `tests/site-consistency.cjs` now checks critical
routes, referenced entry scripts and content hashes of selected runtime/banner files.

Prior production deployment, retained for rollback:
`https://alusathi-fieldwatch-htul1vqu6-zarif-ahmeds-projects-612ba801.vercel.app`
(deployment `dpl_EjdPsvd9SmnLoZyT4yxoa4dPZgtz`).

Rollback, if required, from the linked project:
`npx vercel rollback https://alusathi-fieldwatch-htul1vqu6-zarif-ahmeds-projects-612ba801.vercel.app --yes`

The local Vercel build failed because Windows refused builder-cache symlinks. The
release is built remotely from the clean source snapshot instead. Environment files,
temporary artifacts, design previews and audit outputs are excluded from deployment.

Release candidate:
`https://alusathi-fieldwatch-g76ffshx9-zarif-ahmeds-projects-612ba801.vercel.app`

Promoted successfully to `https://alusathi-fieldwatch.vercel.app`:
deployment `dpl_57Ert2uEPyXU4PdENqB35ZpFZdse`. Public checks passed for all eight
critical routes and their entry scripts, including `/signup`. All eleven selected
runtime/banner files returned 200 and matched the local production build byte-for-byte.
The app HTML and backup runtime also matched before promotion via authenticated checks.

`tests/site-upgrade.cjs` saved a notebook on the previous live release in an isolated
persistent browser profile. After promotion, the same profile retained the original
entry and amount through new durable-store initialization and reload, without duplicates.

## Phone compatibility

`node tests/phone-compatibility.cjs` passed 180 checks: 15 routes × 4 widths
(320, 390, 430, 768 CSS pixels) × Chromium, WebKit and Firefox. It also exercised
notebook save/reload and the actual backup dialog in each engine. HTTP cache responses
(304) are accepted alongside 200. No page-level horizontal overflow or runtime errors
were observed in the final run.

Found a real 768px overflow on direct visits to selling preparation, details and
cold storage. Shared navigation rules lived in a lazy farmer-market stylesheet and
were absent until that tab loaded. Moved those existing rules into `src/site-theme.css`
and matched the bottom grid to the five rendered links. The same checks caught the
failure before the fix and passed afterward; screenshot inspection confirmed the fix.

Additional checks passed:

- `tests/mobile-images.cjs`: full banner/listing image geometry at 320/360/390/430px.
- `tests/home-return-link.cjs`: farmer/buyer headers in Bangla/English at 390/1440px,
  home-link focus, target size and navigation.
- `npm run check`: TypeScript, ESLint and production build, with existing Fast Refresh
  warnings. The later five-column CSS correction was rebuilt successfully.
- Browser listing injection, Today AI validation/fallback and storage regression checks.

WebKit here is a Playwright browser engine on Windows, not an iPhone Safari hardware
test. Real phone keyboard, camera, OS file picker, background eviction and installed
Android/iOS builds were not tested in this pass.

The complete 180-check suite also passed against the final public deployment, including
notebook save/reload and the backup dialog in each browser engine. Backup round-trip and
offline browser restart/reconnect tests passed against the public deployment too.
The restore test now waits for its reload before counting entries; its earlier live
run counted during navigation, producing a test-timing failure rather than lost data.

## Security review

VibeSec review covered backup input validation, credential exclusion, record ownership,
safe rendering and release contents. No authentication rules were weakened. Backup
tests used synthetic records. Source snapshots use an explicit file/directory allowlist,
exclude environment files and verify hashes; `.vercelignore` also excludes `tmp/`,
`design-assets/` and `audit_scripts/`. No real user records were deleted or uploaded.

Final public checks: environment files, the temporary verification environment file,
and the desktop-preview prompt index returned 404. A cross-origin request to the AI
endpoint returned 403. CSP `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN` and
the configured referrer policy were present. Same-origin banner frames remain allowed.
