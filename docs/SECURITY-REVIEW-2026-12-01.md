# AluSathi security review — 1 December 2026

Scope: current D:/Projects/AluSathi checkout, public response headers, local API,
authentication, record storage, image processing, marketplace text rendering and npm
dependencies. Fixes are local. Nothing was pushed, deployed or applied to a live database.
No real account was created, no user data was cleared and no load test was run against
the live service. Unrelated pre-existing changes were preserved.

## Fixes made

| Finding | Change | Verification |
|---|---|---|
| Dependency advisories: 17 total, including 1 critical and 3 high | Applied compatible npm updates without `--force`. A scoped override updates the typography plugin's selector parser within major version 6. | Current audit: 4 moderate, 0 high, 0 critical. Production build passes. |
| AI task API compared only hosts, accepting different schemes and malformed Origin paths | Compare complete serialized origins and reject `Sec-Fetch-Site: cross-site`; retain correct HTTPS handling on Vercel. | New tests failed on the old implementation, then passed for rejected schemes/paths/cross-site metadata and valid HTTPS. Existing free-only, validation, cache, quota and fallback checks pass. |
| Tuber API had no shared inspection concurrency bound | Reuse the existing two-slot inference semaphore around image verification and inspection. | Five simultaneous uploads reached five concurrent inspections before the fix; peak is now at most two. |
| Concurrent marketplace/auth requests could consume the same rotated refresh token twice | Share only an in-flight refresh operation within one server process, keyed by a token digest. Remove it on completion; do not cache completed sessions. Bound pending operations to 128. | Previously failing rotation test now passes. Mixed auth/marketplace calls share one operation; different cookies remain separate; sequential calls do not replay a cached session. |
| Website lacked deployment-wide Referrer-Policy and legacy frame restriction headers | Added strict-origin-when-cross-origin and SAMEORIGIN to Vercel headers. Same-origin banner embedding remains allowed. | Configuration checked; live headers have not changed because this is not deployed. |

The original dependency findings included build-tool and SSR-related advisories; their
severity ratings do not establish that this SPA was remotely exploitable through each
affected package. No breaking downgrade was used merely to obtain a zero audit count.

## Controls checked

- Browser regression: malicious saved listing names, notes and image URLs render as
  text or are rejected. Checked both listing and details dialog; no executable image
  handlers were inserted. Isolated test records only.
- Auth unit checks: cross-origin rejection, JSON body limits, weak-password rejection,
  HttpOnly/Secure/SameSite cookie properties and clearing invalid refresh cookies.
- Marketplace unit checks: untrusted image URLs and invalid dates are rejected;
  provider conflicts remain HTTP 409; missing rotated credentials fail closed.
- Device-store tests: account separation, failed-save retry, backup key validation and
  conflict preservation pass. Backups reject authentication-related record keys.
- Source review: mobile_records reads are owner-scoped by RLS; the write RPC derives
  ownership from auth.uid(), locks per owner and limits record sizes/counts. This is
  a source-level conclusion, not live database verification.
- API keys remain server-side; this work introduced no credentials or external scripts.

## Test evidence and limits

Passed:

- `npm run check`: TypeScript, ESLint with no errors, production/PWA build. It emitted
  existing Fast Refresh warnings, including duplicate warnings from an ignored temporary
  export used for the earlier GitHub upload verification.
- `node tests/security-browser.cjs`
- `node tests/today-ai.mjs`
- `node tests/mobile-store.mjs`
- `python -m unittest tests.test_auth_safety tests.test_marketplace_safety tests.test_tuber_concurrency -v`
  — 18 tests, no expected failures remaining in these modules.

Torch is not installed in the available Python interpreter. The upload concurrency test
executes the actual endpoint function extracted from its AST, with the inspection engine
stubbed. Full Python model inference/startup was not exercised. Browser ONNX inference
was outside this security change's verification.

## Remaining items

1. Four moderate npm findings remain in the PWA build chain: glob, minimatch,
   workbox-build and vite-plugin-pwa. The audit offers a breaking PWA-plugin downgrade;
   replacing that pipeline needs separate compatibility work. Relevant primary
   advisories: [glob](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
   [minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249).
2. Refresh coordination and request quotas are process-local. They are not a global
   cross-worker/session-revocation solution. Real multi-worker provider behavior remains
   unverified; serverless AI quotas are not a durable site-wide spending cap.
3. Live account ownership/RLS, actual cross-device sync and deployed database migrations
   were not verified with two real signed-in accounts. Source tests and mocks do not
   certify the live database. No live migration was run.
4. Browser records are device-local, not application-encrypted. Shared-device privacy
   and backup handling still matter; no encryption guarantee is implied.
5. Live root and buyer pages returned HTTP 200 with HTTPS/HSTS, nosniff and
   `frame-ancestors 'self'`; the new Referrer-Policy/X-Frame-Options headers were absent
   at inspection time. These fixes require deployment before they protect the live site.

Guidance used: VibeSec and Ponytail, alongside OWASP's primary guidance on
[origin checks and custom headers](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html),
[safe text rendering](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
and [CSP/frame restrictions](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html).
This is a focused engineering review, not an independent penetration-test certification.
