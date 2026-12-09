# Android and website readiness — 2 December 2026

Final release update: 4 December 2026. The website was promoted to deployment `dpl_3RdScySksYZ3WkV642NQRgCW6542`. Its application-source fingerprint matches the signed Android 1.1 APK: `7b6f5b445759ff3348d5cb64293351a4556fd93d1d1fc1787c13a1e44e742386`.

Installable artifact: `D:/Android/builds/AluSathi-Android-1.1-release.apk` (SHA-256 `2ffdd7db1d815dba5c282caec870e76975904daf227e13509a74e3a68d042619`). The final artifact passed release-signature, non-debuggable manifest, restricted camera/backup FileProvider roots, absence of exact-alarm permission, enabled accounts and live-source consistency checks.

Final reruns passed account API security, durable storage recovery, queued-photo ownership, application TypeScript checks and targeted ESLint (one existing Fast Refresh warning). Playwright checked the public signup page and live origin rejection, then exercised signup/recovery/expired-link handling and two-browser offline recovery/account switching against the deployed frontend with isolated provider responses. These runs did not create real users or verify live authenticated database policies. Native notification scheduling/cancellation remains awaiting a successful final emulator run; actual notification delivery under phone battery restrictions still requires device acceptance.

The final APK installed successfully on the dedicated API 35 emulator. Its callback resolved to MainActivity with the BROWSABLE category, and `run-as` rejected the package as non-debuggable. The final native UI rerun was blocked by Android's hanging package-data reset; a fresh disposable-emulator reset then exceeded the boot deadline. The emulator was stopped to release memory. Earlier lock checks remain recorded below, but the final notification scheduling/cancellation rerun is explicitly incomplete.

Scope: accounts, offline recovery, recognition checks, phone usability, live-version consistency, signed Android builds, authentication callbacks, local notebook privacy and reminders. iOS is outside this work. This report distinguishes implemented behavior from checks that still require a person or real device.

## Implemented

- Added the website's missing `/api/auth/*` server handler for Vercel and local Vite. The local Python authentication implementation remains available separately.
- Enabled accounts locally and in the production build environment. The website stores refresh credentials in HttpOnly, SameSite cookies and keeps access tokens in memory. Responses use `Cache-Control: no-store`.
- Website email confirmation and password recovery use PKCE. A code can only be exchanged with the matching HttpOnly verifier cookie. Recovery state is bound to the returned account and survives a notebook/page reload; signup confirmation does not open password-reset mode.
- Added origin/custom-header checks, body limits, input validation and throttling to the account handler. Sign-out also expires the older Python handler's refresh cookie.
- Registered the exact Android auth callback URI. Native authentication retains its existing PKCE and Keystore storage.
- Added an optional Android phone-PIN/password notebook lock. The native cover hides the underlying WebView; cancelling unlock keeps it hidden. App switching relocks it. The optional lock also protects screenshots/recents.
- Added a confirmed local notebook removal action. It removes this device's current journal and queued photos, clears cached app-generated backup copies and signs out locally. It preserves online data and files already exported outside the app.
- Added opt-in daily Android reminders, notification permission handling, cancellation and navigation to today's tasks. The notification contains generic task text, without notebook details. Timing is approximate under Android battery restrictions.
- Separated queued photos by owner. Legacy unowned photos remain in the guest workspace. Account changes during processing prevent saving/deleting the result under a different workspace.
- Added a dedicated signed release build. Signing material stays outside Git on D. Production WebView debugging is disabled in the finished configuration. Restricted FileProvider sharing to backup cache files and the app-specific Pictures folder required by Capacitor's existing camera chooser; broad external-storage access was removed.
- Added platform-independent build metadata to compare the deployed website and Android assets. The source fingerprint covers application code and public assets; the server fingerprint covers API source. These are consistency checks, not cryptographic attestations of all installed dependencies.

## Verification

| Check | Evidence/result |
| --- | --- |
| Account API security | `tests/account-api.mjs`: blocked foreign origins; bounded bodies; HttpOnly cookies; PKCE verifier binding; separate recovery/confirmation; password authorization and sign-out |
| Signup/reset UI | `tests/account-recovery.cjs`: signup and reset submission, callback exchange, recovery across workspace/page reload, password update; provider/email responses isolated |
| Two devices/accounts | `tests/account-offline.cjs`: account A/B separation, offline edits, reconnect upload/download, conflicts preserved, sign-out and switching back |
| Offline restart | Same test with `PWA=1`: closed/reopened page without internet and retained notebook data |
| Local removal | Same test: removing one device's notebook did not erase the online copy or second device |
| Durable storage | `tests/mobile-store.mjs`: failed-save retry, restore, backup validation, conflict and upload-race checks |
| Queued-photo isolation | `tests/pending-scan-isolation.cjs`: A cannot list/delete B's queued photos; scoped removal retains other owners and guest data |
| Private database, live anonymous boundary | Supabase email signup enabled, email confirmation required; anonymous private-record reads returned 401 |
| Database ownership | SQL source review confirms owner RLS and ownership derived from `auth.uid()`; live two-authenticated-user policy checks remain outstanding |
| Stored injection | `tests/security-browser.cjs`: listing text stayed text; executable photo URLs rejected in list and details |
| Phone artwork/layout | `tests/mobile-images.cjs`: homepage, farmer/selling banners and buyer screens passed 320/360/390/430px checks without cropping/overflow; representative screenshots reviewed |
| Slow connection | `tests/phone-slow-network.cjs`: four main screens rendered Bangla headings/artwork without horizontal overflow at 360px, 180 KB/s download and 250ms latency |
| Live website | Account form enabled; anonymous session returned 200/no-store; foreign origin and missing custom header returned 403 |
| Signed artifact | `scripts/verify-android-release.mjs`: dedicated release signature, non-debuggable manifest, debugging-disabled configuration, enabled accounts and bundled-source metadata |
| Android installed release | Android API 35 emulator accepted the signed APK; `run-as` rejected it as non-debuggable; Android resolved the auth callback to MainActivity |
| Native notebook lock | API 35 emulator passed phone-PIN enable, background relock, underlying WebView hidden from accessibility, cancelled unlock, successful unlock and disable |

The slow-network run took approximately 20.9 seconds for the homepage, 9.2 seconds for the farmer page, 2.3 seconds for selling preparation and 4.9 seconds for the buyer page. These are one workstation's throttled test timings, including its CPU load and cache state, not field performance guarantees. Homepage loading remains an optimization opportunity.

## Recognition evidence

The existing model was checked without changing its weights or tuning against the test set. The manifest contains 2,128 training originals and 5,589 held-out images. No held-out image shared its recorded pixel SHA-256 with a training image. Pixel deduplication does not establish independence of physical potatoes, photographers or farms.

The browser run selected 310 held-out images across four sources:

- 86 were rejected by image-dimension validation before inference; these are excluded from the recognition-rate denominator.
- 166/175 usable potato photos passed the conservative recognition gate (94.9%). Nine did not pass immediately.
- Healthy category: 53/58 passed. Damaged category: 113/117 passed.
- None of 49 usable unrelated-object photos passed the potato gate.

These are potato-presence checks, not validated disease diagnosis or field accuracy. The healthy/damaged categories show that visible damage does not automatically prevent potato recognition. The results and per-image readings are in `test-results/presence-refresh-browser.json`. No additional model training was needed to meet the existing held-out regression thresholds in this run.

## Still requires acceptance

The emulator uses a `userdebug` Android system, which forces WebView debugging
on even when the release manifest and app configuration disable it. Runtime
DevTools blocking therefore remains unverified on a normal device. This is an
OS test-environment limitation, not evidence that the app enabled debugging.
[Chromium documents the forced-debug behavior](https://chromium.googlesource.com/chromium/src/+/HEAD/android_webview/docs/net-debugging.md);
its [implementation ignores the disable call on debug Android builds](https://raw.githubusercontent.com/chromium/chromium/main/android_webview/glue/java/src/com/android/webview/chromium/SharedStatics.java).

1. Real email delivery, email confirmation and password recovery. Automated checks used isolated addresses/responses; no message was sent to the supplied Gmail address. Supabase's allowed redirects must include the website `/account` URL and `io.github.zarifahmed14.alusathi://auth/callback`. OS callback resolution alone does not verify provider configuration or email delivery.
2. Live account-to-account database checks with two disposable authenticated users. Source review, anonymous denial and mocked two-device tests are different evidence and must not be described as that live test.
3. Physical Android phone checks: permission denial/re-enable, lock/PIN cancellation, photos, offline force-stop/reconnect, notification delivery under battery restrictions, keyboard/navigation and backup sharing/restoration.
4. Actual farmer feedback on Bangla instructions, readability and phone navigation. Layout automation and an engineering review do not replace this.

Shared public publishing and mobile server-backed features remain separate hosting work; they were not part of the selected account/offline/security changes. The local SQLite listing service is still not a public production database.

## Installation and recovery

Use the signed release APK, not the earlier debug APK. Export the old notebook before uninstalling a debug build; its signature differs and uninstalling removes local records. Keep the release key for all future updates. The Windows-protected password file alone is not portable across Windows accounts/reinstalls; arrange secure off-machine recovery before distributing widely.

The original audit remains historical at `MOBILE-SECURITY-AUDIT-2026-12-02.md`. This work addresses its debug-release and callback-registration findings and adds the local privacy controls. It does not constitute an independent penetration-test certificate or claim that all dependency advisories have been resolved.
