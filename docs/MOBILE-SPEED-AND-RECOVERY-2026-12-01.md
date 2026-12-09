# Website phone, speed and weak-network checks

Checked 1 December 2026. Changes are local; no production deployment performed.
Existing user browser data was not cleared. Tests used isolated Playwright profiles.

## 3. Weak-internet recovery

- Passed disconnecting after filling an expense form but before saving, offline saving,
  task completion, offline reload, full browser restart, farmer role re-entry and reconnect.
  The saved expense remained identical; no duplication was observed.
- Two isolated browser devices passed offline writes, reconnect upload/download,
  account switching and conflict preservation using controlled auth/database responses.
  This does not verify the real Supabase deployment or real cross-device cloud sync.
- Found and fixed an actual offline banner failure: buyer banner HTML documents were
  excluded from the service-worker precache. Both embedded banners now reopen offline
  after their images have been visited and cached. First-ever use still requires internet.
- The older marketplace test expected a removed `.hero` element. Updated its styling
  assertion to the current `.inner-hero` and added actual offline banner decoding checks.

## 4. Phone layouts

- Playwright Chromium checks passed at 320, 360, 390 and 430 pixels across homepage
  illustrations, farmer banners, buyer banners and listing images.
- No banner cropping, sidelining or page-level horizontal overflow detected by the suite.
- Screenshot review confirmed the mobile season banner and buyer market banner retain
  the full artwork. Buyer embedding checks also passed at 1440 pixels.
- This is browser-based viewport testing, not a real Android/iPhone hardware check.

## 5. Banner and artwork loading

| Artwork | Previous download | Current phone download | Reduction |
|---|---:|---:|---:|
| Farmer season | 5,030,116 bytes | 58,850 bytes | 98.8% |
| Buyer transport | 7,069,642 bytes | 116,802 bytes | 98.3% |
| Buyer market | 1,638,051 bytes | 95,264 bytes | 94.2% |
| Buyer market news | 1,953,759 bytes | 127,130 bytes | 93.5% |
| Farmer photo banner | 1,628,929 bytes | 83,046 bytes | 94.9% |

Phones and reduced-motion users receive static season/transport artwork. Desktop
animations remain, with all 80 and 120 frames respectively, compressed to 1.10 MB
and 1.69 MB. Static backgrounds display while those animations load.

Other changes: compressed homepage life-cycle layers, calendar/season illustrations,
buyer animation layers and saved-lot banner; stopped hidden Today-screen decorative
images loading eagerly; prioritized the main season and embedded buyer banner images.
Original source artwork was retained. Regeneration: `python scripts/optimise-page-art.py`
with Pillow installed. No new application dependency was added.

One cold-cache sample used 200,000 bytes/second download throughput (1.6 Mbps),
150 ms latency and blocked service workers, against the production build:

- Season banner was still unloaded 12 seconds after DOMContentLoaded before the fix.
  Afterward it finished about 5.4 seconds after navigation, including app startup;
  the image request itself took about 1.6 seconds.
- Visible homepage life-cycle images were incomplete at the old checkpoint;
  all completed by about 8.6 seconds after navigation in the updated build.
- Updated buyer market banner decoded successfully; its frame-relative image request
  took about 5.2 seconds while competing with listing-image downloads.

These are simulated local measurements, not production/mobile-carrier guarantees.
Raw before/after metadata is in `test-results/banner-speed/` (ignored test artifacts).

## Validation and security

Passed `npm run check` (10 existing Fast Refresh warnings, no errors),
`tests/mobile-images.cjs`, `tests/banner-loading.cjs`,
`tests/buyer-banner-embedding.cjs`, `tests/weak-network.cjs`,
`tests/marketplace-offline.cjs`, `tests/mobile-store.mjs` and the controlled-provider
`tests/account-offline.cjs` run with accounts enabled on an isolated test server.

Initial test-harness races were corrected: wait for image decoding before reading
`currentSrc`, and navigate explicitly to Today's tasks after guest role re-entry.
The resulting checks passed. No record-loss bug was found in these scenarios.

VibeSec review: changes use fixed same-origin public asset paths, add no external
scripts/dependencies, preserve authentication and data access, and add no private
records or API responses to the precache. No production secrets or real user records
were collected. Real-device testing, real cloud sync and production deployment remain
outside the verified result.
