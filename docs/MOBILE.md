# AluSathi mobile builds

Android and iOS use the existing React application through Capacitor 8.6.2.
The app ID is `io.github.zarifahmed14.alusathi` and its display name is `AluSathi`.
Keep the app ID stable once the app is distributed.

## Build the shared application

```sh
npm ci
npm run build:mobile
```

Mobile assets go into `dist-mobile/`; the website continues to use `dist/`.
The mobile build excludes the PWA service-worker registration. Native projects
load bundled assets; no remote website URL or unrestricted navigation is configured.
Generated web assets are ignored by Git and refreshed by the sync commands.

After syncing both platforms, run `npm run test:mobile` for native configuration
checks and a Playwright smoke check of the bundled screens. These checks do not
replace testing the installed application on Android and iOS devices.

## Android

Current Android/website work and remaining acceptance checks are recorded in
[the 2 December readiness report](ANDROID-WEB-READINESS-2026-12-02.md).
The current work targets Android only; the existing iOS project is not being released or tested.

For a signed Android release on this Windows workstation:

```powershell
./scripts/android-release.ps1
node scripts/verify-android-release.mjs
```

The release APK is `android/app/build/outputs/apk/release/app-release.apk`.
Its signing identity is kept outside this repository in `D:/AluSathi-private/android`.
The password file is protected with Windows DPAPI and the current user's ACL;
it is not a portable password backup. Preserve the signing key and arrange a
separate secure recovery backup before public distribution. Never commit these files.
The release helper rejects debug-enabled configurations and verifies the finished
manifest/signature. A normal Android device is still needed to verify runtime
debug blocking; development Android images can override the application's setting.

The earlier debug APK has a different signing certificate. **Export your notebook
before uninstalling that APK to install the signed release.** Uninstalling removes
app-private records. Import the backup after installing, or sign in to restore
records that were already synced. Subsequent releases must retain the release key.

Android **More → Saving & backup** contains the optional phone-PIN notebook lock,
local notebook removal and daily reminders. Enabling/disabling the lock uses the
phone's existing PIN/password; AluSathi does not collect that credential. Backgrounding
the locked app hides its WebView, and unlock cancellation leaves it hidden. Screen
captures are blocked while the optional lock is enabled. Notifications are opt-in,
use generic text, and may arrive around the chosen time according to Android's
battery restrictions. These local reminders do not require a push server.

Removing the local notebook signs out this device and clears its journal, queued
photos and temporary cached exports. It does not delete online records, another
device's data or backup files already shared outside the app. Guest data is separate.

Requirements: Node.js 24, JDK 21, and Android SDK platform 36. Gradle installs
its required Android build-tools version when SDK licenses are accepted.
Use Android Studio to edit the native project, or use the command-line toolchain.

```sh
npm run android:build
```

The command builds the web application, syncs Android, and runs `assembleDebug`.
The installable development APK is at:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

On this Windows PC, tools and caches are under `D:/Android/`: `jdk/`, `sdk/`,
`gradle-cache/`, and `user/`. The build script discovers these locations and respects
existing `JAVA_HOME`, `ANDROID_HOME`, `ANDROID_USER_HOME`, and `GRADLE_USER_HOME`
environment variables. Other machines should configure their own JDK and SDK.

```sh
npm run mobile:sync:android
npm run android:open
```

`android:open` requires Android Studio. A connected Android phone must have USB
debugging enabled and authorize the computer before deployment from Android Studio
or the Android platform tools. This PC has a Pixel 5 emulator named
`AluSathi_API_35` at `D:/Android/avd/`, running Android API 35.

## iOS

Use a Mac with Xcode 26+ and Node.js 24. Swift Package Manager handles native
dependencies; CocoaPods is not required for this project.

```sh
npm ci
npm run mobile:sync:ios
npm run ios:open
```

Select the simulator or your device in Xcode. Device and App Store builds require
the appropriate Apple signing configuration. iOS cannot be compiled on Windows.

## Integration boundaries

### Buyer discovery

Open **More → List for sale** in the farmer app. Facebook market groups and
the WhatsApp group section are available before publishing a lot, so they do not
depend on the hosted publishing API. WhatsApp invitations still need the owner's
real group names and links; no automatic messages, group joins or photo forwarding
are performed.

Mobile builds enable discovery by default unless `VITE_EXTERNAL_BUYERS=false` is
set explicitly. Ordinary website builds retain the existing opt-in flag behavior.
External group links use a top-level navigation that Capacitor passes to Android
or iOS as an external URL; they do not load Facebook or WhatsApp in the app's
privileged WebView. The installed service app can handle the link, or the operating
system opens a browser. Native navigation allowlists remain restricted.

Run `node tests/mobile-buyer-discovery.cjs` after building mobile assets to check
both languages, phone/tablet widths, draft retention and the group controls.
These checks intercept external destinations and do not join any real groups.

Public listing synchronization remains a separate hosting requirement. The current
local SQLite API is not a hosted service for installed apps; enabling group discovery
does not make mobile publishing or cross-device buyer enquiries work online.

Verified on 2 December 2026: Android debug APK built and installed on the API 35
emulator; More → List for sale exposes both discovery sections before publishing.
The Facebook link launched Android Chrome outside the app, and the saved draft
survived returning and reloading the app page. The bundled mobile checks passed in
Bangla and English at 320, 390 and 768 pixels; native security/configuration and
offline-record smoke checks also passed. iOS assets were synced but not compiled
or device-tested on this Windows PC. WhatsApp has no configured real invitations
yet, so no actual WhatsApp group join was performed.

Farmer screens use five bottom tabs; selling and listings remain available through
the selling page and More menu. Buyer screens use four short tab labels. Controls
respect safe areas, and the bottom tabs hide when the keyboard reduces the viewport.

Supported `alusathi-*` records are committed to private native files on Android/iOS
and IndexedDB on the website. The existing localStorage interface is a UI mirror.
Notebook, profile and publishing acknowledgements await the durable commit. Failed
saves remain queued and show an error. A committed journal restores a missing or
stale mirror on startup; an uncommitted edit can be lost if the OS terminates the app.
The existing interface fonts are bundled locally, including their OFL licenses in
`public/fonts/`, so offline startup does not depend on Google Fonts.

More → Saving & backup exports/imports validated JSON. Backups exclude auth tokens,
weather caches and pending-scan Blob files. Keep backups private. Uninstalling the
app removes its private records; export a backup or sync before uninstalling.

Account workspaces remain separate, including a guest workspace. Guest records are
not silently uploaded after login: export them before signing in, then restore the
backup inside your account if you want to include them. Sign out before switching
accounts on a shared phone. Existing website cookies do not transfer into the app.

Native authentication uses Supabase Auth with Keychain/Keystore token storage.
The website retains its existing HttpOnly-cookie authentication. Supabase migration
`202611230001_mobile_records.sql` adds account-owned records and a compare-and-swap
RPC. It was applied to the AluSathi project on 2026-11-23. Live SQL checks verified
owner-only reads, saves, updates, idempotent retries and stale-write conflicts using
temporary records inside a rolled-back transaction. No test accounts were retained.

Offline edits upload when the connection returns or the app resumes. Sync now also
downloads records; reload after downloads to update open screens. Conflicting edits
require choosing the device or online copy. The server allows 128 keys and 12 MiB
per account, with a 6 MiB limit per value. Cross-device authentication and syncing
with real signed-in users still need a device acceptance check.

Run `npm run test:mobile:storage` for failure/recovery/concurrency checks and
`npm run test:mobile` for Playwright narrow-screen and browser persistence checks.
After installing the APK on emulator-5554, run `npm run test:mobile:android` for
Playwright Android WebView checks and offline restart recovery. It adds a clearly
named test expense inside the emulator only and restores emulator Wi-Fi afterward.

Native push, camera permissions, password-reset deep links, physical phone testing,
and iOS simulator/device testing remain separate acceptance work. iOS includes a
privacy manifest for Preferences and Filesystem; validate it in Xcode before release.

Relative `/api` requests currently assume the website's server. Bundling the
frontend does not package the Python or Vercel APIs. Native account sync goes
directly to Supabase; leaf-model API and live retailer collection still need an HTTPS
backend URL and server configuration for mobile origins. Bundled image models,
local records and existing price snapshots do not require those relative APIs.

Never put server secrets in `VITE_` variables or native assets. Keep signing keys,
keystore passwords, provisioning profiles, and machine-specific SDK paths outside
Git. The debug APK is for local installation; store releases require release signing.

References: [Capacitor setup](https://capacitorjs.com/docs/getting-started),
[environment requirements](https://capacitorjs.com/docs/getting-started/environment-setup).
