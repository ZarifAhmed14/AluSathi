# AluSathi mobile security audit

Date: 2 December 2026. Read-only assessment; no application fixes made.

## Verdict

Do not distribute the current APK as a production release. Two confirmed release blockers are the debug build and missing authentication callback registration. Offline access also needs a clear shared-phone privacy policy. No remote account takeover or cross-account data disclosure was confirmed by this assessment; that is not a guarantee that none exists.

Scope: the local Capacitor Android/iOS projects, native authentication, record storage and syncing, backup import/export, embedded marketplace, native configuration, dependencies, and the existing debug APK. Assumed use: farmers and buyers on personal or shared phones, intermittent internet, untrusted listing text/photos, and third-party links. Tests used isolated browser storage and the Android emulator, not a farmer's device or private production records.

## Ranked findings

### 1. High release priority: the distributed artifact is a debug APK

**Confirmed in the APK and emulator.** Android identifies the artifact as `application-debuggable`; its signing certificate is `CN=Android Debug`. On the emulator, an authorized ADB shell successfully used `run-as` to assume the app's UID. This permits access to app-private files through development tooling without rooting the device. The files contain notebook/profile records in JSON. This does **not** mean an arbitrary remote website can read them, or that a locked phone is automatically bypassed.

The build helper always invokes `assembleDebug`. The native release block has no release-signing configuration. Capacitor also defaults WebView debugging to the application's debug flag. A live DevTools attachment was not successfully established in this audit, so that specific runtime path remains unverified.

Evidence:

- `scripts/android-build.mjs:18` — debug-only build command.
- `android/app/build.gradle:19` — release configuration.
- Merged APK manifest: `android/app/build/intermediates/merged_manifests/debug/processDebugManifest/AndroidManifest.xml` — `android:debuggable="true"`.
- `src/mobile/drivers.ts:47` — JSON record files in app-private storage.
- `node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/CapConfig.java:286` — debugging default.

Smallest fix: add a separately signed release build, keep its key outside Git, explicitly disable production WebView debugging, and verify that `run-as` and WebView inspection are unavailable for that release. Keep the debug build for development only. Minification by itself will not fix this.

### 2. Medium: password-reset and email sign-in callbacks cannot open the app

**Confirmed on Android; confirmed configuration omission on iOS.** The auth code sends users to `io.github.zarifahmed14.alusathi://auth/callback`. The Android source and merged manifest contain the launcher filter but no matching `VIEW`/`BROWSABLE` callback filter. Android's package resolver returned **“No activity found”** for that URI. iOS has no corresponding `CFBundleURLTypes` registration.

A user who needs email confirmation or password recovery can receive a link that does not return to AluSathi. This is an account-recovery availability defect, not a proven account-stealing vulnerability. Password-based login is a separate flow.

Evidence:

- `src/mobile/auth-link.ts:1` — expected scheme and callback.
- `src/mobile/native-auth.ts:57` — signup redirect; recovery and email sign-in also use that redirect.
- `android/app/src/main/AndroidManifest.xml:21` — only launcher intent filter.
- `ios/App/App/Info.plist` — callback scheme absent.

Smallest fix: register the exact callback on both platforms, add it to the Supabase allowed redirects, retain PKCE and strict URL parsing, and test successful, expired and reused links from a real email app. Prefer verified HTTPS app/universal links for the eventual public release.

### 3. Medium privacy risk on shared phones: offline records have no local unlock boundary

**Confirmed by source tracing; not a remote exploit.** Startup restores the remembered account workspace before checking the authentication session. It retains that workspace when no session is available, allowing useful offline access. Farmer routing explicitly accepts `recordOwnerId` without an authenticated user. No PIN/biometric app lock protects this restored notebook. The profile drawer only shows Sign out when `user` exists, so a sessionless offline user has no sign-out action there.

Someone borrowing an already-unlocked phone can reopen the previous farmer's notebook without that farmer's password. Revoking a cloud session does not erase these local copies. OS app sandboxing still protects the files from ordinary unrelated apps. Keeping offline access is reasonable; treating the account password as a local notebook lock would be misleading.

Evidence:

- `src/mobile/runtime.ts:63` — workspace restored before session check.
- `src/mobile/runtime.ts:75` — only a present session binds a new authenticated workspace.
- `src/pages/Index.tsx:17` — saved record owner permits farmer access.
- `src/components/FarmerNavigation.tsx` — Sign out button is conditional on `user`.

Smallest fix: offer an optional device-credential/biometric unlock for offline records and an always-available “Remove this account's records from this phone” action. Preserve offline saving; distinguish locking the local notebook from revoking an online session. Warn before deleting unsynced work.

## Additional release and hardening work

### Account services are disabled in the audited mobile web bundle

The browser-based two-account/offline integration test stopped at the disabled Log in button. `AuthContext` enables accounts only when `VITE_ENABLE_ACCOUNTS === 'true'`; `Auth.tsx` disables submission otherwise. This is a readiness blocker rather than an authentication bypass. Do not count cross-device syncing as passed for this artifact. Enable the intended configuration only alongside verified server policies, then rerun the full account-switch and recovery flows.

### Dependency alerts need a targeted update

`npm audit --omit=dev --json` reported **0 critical, 1 high and 5 moderate** package entries. The high alert is `ws@8.21.0`, pulled in by Supabase Realtime. Its upstream denial-of-service advisory is fixed in 8.23.0. The browser WebSocket factory selects the platform's native WebSocket, so this inventory alert is **not evidence of a reachable high-severity attack against the mobile WebView**. Check Node-side consumers before assessing their exposure. The other entries include glob/minimatch and the PWA/workbox/terser build chain; the mobile build excludes its PWA service worker.

Update the affected dependencies/lockfile deliberately and rerun native builds. Do not apply a blind breaking `npm audit fix --force`. Raw audit inventory is saved locally at `.local-data/mobile-security-npm-audit.json`.

Source: [ws security advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).

### Narrow the file-sharing provider

`android/app/src/main/res/xml/file_paths.xml` grants provider mappings for all app-accessible external storage and the whole cache directory. The provider is correctly **not exported** and requires explicit URI grants; no unauthorized read was demonstrated. Limit mappings to a dedicated backup-sharing subfolder and remove unused external-storage mappings. This reduces the consequences of a future incorrect file-sharing call.

### Exported backups are plain JSON

`src/mobile/runtime.ts:216` exports notebook/profile records, writes a cache file, then opens the share sheet. The UI already warns that the file is private, and auth-token/password keys are excluded. This is an intentional user-mediated export, not silent exfiltration. A recipient of that file can still read its contents. Consider encrypted exports if users will share phones or keep financial records; otherwise keep the warning clear and clean temporary export files after an appropriate sharing lifetime. The ordinary app data directory is private, not world-readable.

## Controls that checked well

- Native sessions use SecureStorage backed by Android Keystore/iOS Keychain rather than the record backup store.
- Native auth uses PKCE. Callback parsing rejects wrong scheme/host/path, user-info, ports, fragments, duplicate codes and oversized input.
- Native config uses bundled assets, with no remote server URL or arbitrary navigation allowlist. Native logging is disabled.
- Android backup and cleartext HTTP are disabled. iOS has no broad App Transport Security exception in the inspected plist.
- FileProvider is not exported. Notification receivers are not exported; the exported AndroidX profile installer receiver requires the system DUMP permission.
- Marketplace listing strings were escaped in both list and detail views; executable photo URL payloads were rejected in the browser test.
- Leaflet assets use versioned URLs **and integrity hashes**. The CDN allowance is not being reported as an unprotected script load.
- The inspected Capacitor HTTP proxy refuses document requests and is disabled without explicit plugin configuration. The local implementation matched the clean-install comparison file. A native runtime bypass probe could not be completed, so this remains a source check.
- Storage tests passed failed-save retry, account-workspace separation, credential-key exclusion, backup validation, version conflicts and edits made during upload.
- Sync refuses token/workspace mismatches. The SQL migration enables owner-only reads and derives RPC ownership from `auth.uid()`, with fixed search path, authenticated grants and size/count limits. This was a **source review**, not verification of the deployed database.
- APK asset pattern scan found no private-key/API-key patterns, packaged `.env` files or source maps. Pattern scans can miss unfamiliar or obfuscated secrets.

## Verification record

Artifact: `android/app/build/outputs/apk/debug/app-debug.apk`.

SHA-256: `A63669147EC5EB05C4BBFAFE1C1E3FDC9E1D233EBF0894237C1A825588FB15B5`.

| Check | Result |
| --- | --- |
| APK manifest and signing certificate inspection | Debuggable; Android Debug certificate confirmed |
| Android API 35 emulator: app launch and ADB `run-as` | Confirmed debug access under app UID |
| Android callback package resolution | Failed: no matching activity |
| `node tests/mobile-store.mjs` | Passed |
| `node tests/mobile-build.cjs` | Passed native config checks and 320/390px bundled-browser/offline smoke checks |
| `tests/security-browser.cjs` against mobile bundle on port 4182 | Passed stored-text injection and executable photo URL checks |
| Direct callback parser checks | Valid callback accepted; malformed/untrusted variants rejected |
| `tests/account-offline.cjs` against mobile bundle | Blocked at disabled login; not counted as passed |
| Native WebView proxy/DevTools runtime probe | Incomplete: Playwright did not discover the WebView; no conclusion from this probe |
| Dependency inventory | 1 high and 5 moderate package entries; reachability assessed separately |

## Limits and next verification

No iOS build or physical iPhone test was possible on this Windows workstation. No rooted/jailbroken device, TLS interception, live two-user Supabase policy test, provider-dashboard configuration review or signed-release test was performed. The live website is outside this request. No destructive tests, real account credential extraction, public uploads or production database writes were performed.

Before public distribution: create and inspect the signed release, repair callback registration, decide the local notebook unlock/removal policy, enable and test account flows, verify deployed RLS with two disposable accounts, then repeat the native checks on Android and iOS. These are concrete remaining checks, not a security certification.
