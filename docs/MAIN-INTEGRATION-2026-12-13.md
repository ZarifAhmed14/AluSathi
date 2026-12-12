# Main integration on 13 December 2026

## Scope

Combine the reviewed website checkout at `8b2ef07`, mobile performance commit
`9ac7a80`, and main at `76105d4` (including PRs 9 and 10). The separate private
repository `ZarifAhmed14/alusathi-backup-main` retains main at `76105d4`.

## Merge decisions

- Keep signup, shared listing retries, buyer discovery, existing admin routes,
  mobile storage and the website performance work from the reviewed checkout.
- Keep `/admin/agents`, farmer offers, inbox, seasonal reminders, both Agent 03
  migrations and the operator-authorized backend from PR 10.
- Keep PR 9's object detection, hash-verified model loading, cache invalidation,
  separate detection/condition/variety results and disease validation safeguards.
- Preserve the trained three-variety model (Asterix, Diamant and Lal Pakri),
  including its known-class rejection output. Hagrai is not inferred by fallback.
- The two branches used `potato_leaf.onnx` for different models. Keep the plant
  recognizer under that name and preserve main's disease model separately as
  `potato_leaf_disease.onnx`, with a separate loader. The dashboard's disease
  workflow uses the disease loader; the photo target uses the plant recognizer.
- Preserve camera capture, quality checks, model timeouts, save-failure recovery,
  and the original photo when an uncertain result offers leaf questions.
- Test fixtures now initialize device storage before account-bound components
  and use UUID account IDs, matching the application's storage contract. Browser
  tests default to bundled Chromium; an explicit channel remains configurable.

## Verification

Commands run from `D:\Projects\AluSathi`:

```powershell
npm run check
$env:PYTHONPATH='D:/codex-cache/alusathi-pr10-testdeps;D:/Projects/AluSathi'
python -m unittest discover -s tests -p 'test_agent03*.py'

# Production preview at 4176
$env:BASE_URL='http://127.0.0.1:4176'
node tests/mobile-web-assets.cjs
node tests/mobile-competition-flows.cjs
node tests/camera-capture.cjs
node tests/security-browser.cjs
node tests/leaf-offline-recovery.cjs

# Development server at 4182
$env:BASE_URL='http://127.0.0.1:4182'
$env:PLAYWRIGHT_CHANNEL='chromium'
node tests/scanner-approved-updates.cjs
node tests/scanner-reliability.cjs
node tests/merged-models.cjs

# Separate fixture server
npx vite --config tests/agent03-test-vite.config.ts
node tests/agent03-dashboard.cjs
node tests/agent03-farmer.cjs
node tests/agent03-inbox.cjs
git diff --check
```

TypeScript, lint and production build passed. Ten existing lint warnings and
the large scanner-chunk warning remain. All 23 Agent 03 Python tests passed.
The workstation's installed Starlette and HTTPX versions were incompatible;
HTTPX 0.27.2 was installed in an isolated test-only directory, with no change to
project or global dependencies.

All 12 production mobile journeys passed across 360/390 px and Bangla/English:
actual local photo screening and notebook save, notebook reload persistence,
and buyer filtering/comparison/calculation. Responsive images, original detail
photos and contrast passed at 360/390/1440 px. Camera capture, denied-permission
recovery, gallery fallback and track cleanup passed. Browser XSS checks passed.

The scanner tests passed weak-variety handling, actual potato/non-potato object
replay, hidden unvalidated disease predictions, corrupted-model rejection,
optional model timeout, condition failure, dark photos and failed saves. A new
focused check executes both distinct leaf models and the three-class variety
model. Plant recognition passed offline reload and reconnection.

Agent approval/versioning, blocked sending, farmer decisions, inbox navigation
and reminders passed at desktop and mobile sizes with synthetic data. These
checks do not prove a configured provider, real delivery or a live database.

An additional older suite, `tests/variety-scanner.cjs`, remains incompatible
with the current interface: it waits for the removed “Enable scanner” control.
Its run stopped there. Do not count it as passed. The focused scanner and mobile
journeys above cover the current interface without reintroducing that control.

## Security and external limits

VibeSec-focused review preserves operator and owner authorization, blocked
provider sending, upload validation, literal rendering of listing text, and
hash validation of model bytes. No credentials or local Supabase CLI state are
included in this merge. No new dependencies were added.

No production database migration was applied. Full-schema Supabase/PostgREST
authorization verification, live AI, buyer search/provider credentials and real
message delivery remain separate setup work. Physical Android testing, a new
APK build, a new Lighthouse comparison and live deployment verification were
not performed as part of this GitHub integration.
