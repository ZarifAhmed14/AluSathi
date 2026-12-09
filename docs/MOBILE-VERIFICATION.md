# Account and farmer-screen verification — 2026-11-29

Source changes are local. The previously built Android APK below has not been rebuilt with these changes.

Verified in Playwright with two independent browser contexts and isolated authentication/cloud responses:
- Sign in on a second browser device and download the first device's notebook.
- Save an expense without a network connection.
- Close the page and open it again while offline using the production PWA cache; retain the same account notebook and offline expense.
- Reconnect, upload the offline expense, download fieldwork added on the other device, and display it without manual reload.
- Sign out, switch to another account, save there, and switch back without exposing or uploading the other account's records.
- Preserve both the local edit and the online copy when two devices change the same notebook. Show a readable conflict message and explicit choices.
- Signup in Bangla and English: required inputs, whitespace-name rejection, password visibility, confirmation response, retry after failure, and clearing fields between signup and login.
- Signup layouts at 320, 390 and 1440 CSS pixels, plus 200% root text size at 320 pixels.
- Today, Photos, Khata and Season screens at 320 pixels in both languages: no horizontal page overflow and no visible buttons or summaries below 44 by 44 CSS pixels.

Other checks:
- `node tests/mobile-store.mjs`: recovery, save failures, account separation, backup validation, concurrent local edits and conflict handling passed.
- TypeScript and focused ESLint passed; the existing AuthContext Fast Refresh warning remains.
- Production builds passed. Local TTF fonts are now included in the PWA precache.
- Live anonymous Supabase table and save-RPC requests returned HTTP 401. No live user or email was created.

Limits:
- Local account services remain disabled in `.env.local`; the signup route is ready for review, not activated for live registration.
- The two-device tests exercise the real client and storage code with controlled provider responses. Live authenticated Supabase acceptance across two real devices is still required.
- No Android device was connected during this run. Native restart/sync and iOS checks remain pending.
- No farmers participated in this run. The human usability session below must still be conducted.

Reproduce in a separate test server with account features enabled for that process only:

```powershell
$env:VITE_ENABLE_ACCOUNTS = 'true'
npm run dev -- --host 127.0.0.1 --port 4177 --strictPort
```

In another terminal:

```powershell
$env:BASE_URL = 'http://127.0.0.1:4177'
node tests/account-offline.cjs
node tests/signup-farmer-ux.cjs
```

For offline page restart, build with the same process flag into `test-results/account-build`, serve it with Vite preview on port 4184, then run `tests/account-offline.cjs` with `BASE_URL=http://127.0.0.1:4184` and `PWA=1`.

Evidence is in `test-results/signup-*.png`, `test-results/farmer-*-320.png` and `test-results/account-sync-farmer.png`. Test requests are intercepted; they do not send confirmation emails.

## Farmer usability session — not yet conducted

Use three to five willing participants as an initial usability check, including someone less comfortable with smartphones. This is not a representative survey.

Explain: “আপনাকে পরীক্ষা করছি না। অ্যাপের কোথায় বুঝতে অসুবিধা হচ্ছে, সেটাই দেখতে চাই।” Ask permission before recording faces, voices or screens containing personal information.

Give one task at a time and let the participant try before explaining:
1. “আজকের কাজগুলো খুঁজে বের করুন।”
2. “আজ সেচে ১৫০ টাকা খরচ হয়েছে। খাতায় লিখে রাখুন।” Use an isolated practice account rather than someone else's real records.
3. “এই খরচের লেখাটি আবার খুঁজে বের করুন।”
4. “আলু বিক্রির তথ্য কোথায় লিখবেন দেখান। প্রকাশ করবেন না।”
5. “নতুন অ্যাকাউন্ট খোলার পাতা খুঁজে বের করুন।” Do not ask for a participant's password or require a real registration.

For each task, record participant ID, device, completion without help/with help/not completed, time, wrong taps, and the participant's exact words about anything unclear. Ask “এখানে কী করতে হবে বলে মনে হচ্ছে?” rather than suggesting the answer. Capture no invented results or promises about income, yield or model accuracy.

## Earlier native verification — 2026-11-23

Local installable APK: `D:/Android/builds/AluSathi.apk`.
SHA-256: `b78504f142329c7537f38826a7e76f23ec7daf61ab9f9db7b1240cd88783d2ff`.

Passed:
- TypeScript and focused ESLint checks; full project check passed earlier in this change with ten existing Fast Refresh warnings.
- Native Gradle compilation and debug packaging. Final web assets were refreshed into that compiled package, zip-aligned and signed with the same local debug key. APK signing v2/v3 verification passed.
- Every bundled file matches the final mobile build; native logs are disabled and no secret/signing files are bundled.
- Storage tests: durable recovery, stale mirror replacement, failed-save retry, account separation, backup validation, concurrent edits and sync conflicts.
- Playwright browser checks: 320/390px navigation, offline save, IndexedDB recovery, backup export excluding credentials, and locally bundled fonts.
- Live Supabase SQL checks: owner-only reads, saves, updates, idempotent retry and stale-write conflicts. Temporary test records were rolled back.
- Live REST checks: anonymous table/RPC access returns HTTP 401; native-origin CORS responds successfully.

Android emulator status:
The initial API35 run opened six farmer routes and the buyer page, submitted an expense through the real form while offline, and confirmed a private file journal. A later inspection confirmed the expense was restored after browser mirror loss. However, the screen remained blank during restart. Startup retries and locally bundled fonts were added afterward. The final APK has NOT passed the complete Android restart test: subsequent emulator cold boots stalled before Android started. WHPX with one/two virtual CPUs and a software-emulation attempt did not complete. The stalled emulator was stopped to free memory.

Still required:
- Run `npm run test:mobile:android` on a working emulator after installing the final APK, or test on a connected Android phone.
- Real signed-in account acceptance across two devices; database policy tests do not replace this.
- iOS build and device checks on a Mac with Xcode; Windows cannot validate those.
- Native push, password-reset deep links, and HTTPS configuration for the separate leaf-model/retailer APIs.

Evidence: `D:/Android/supabase-mobile-sync-check.png` and `%TEMP%/alusathi-mobile-storage-check.png`.
