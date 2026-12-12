# Three mobile website fixes — 10 December 2026

Checkout: `D:\Projects\AluSathi`. Branch: `codex/performance-review-test`.
Baseline commit: `8b2ef07cc375899371555a1fdbd1eb05b1b32705`.
Changes are uncommitted. No push, merge, deployment, dependency change, Android work, account change, listing API change or Knip cleanup.

## Results

| Measurement | Before | After |
|---|---:|---:|
| Lighthouse mobile photo-page CLS, median of 3 | 0.58464 | 0.00525 |
| Playwright cold photo-page layout shifts, 360px | 0.17573 | 0.03314 |
| Playwright cold photo-page layout shifts, 390px | 0.07876 | 0.00962 |
| Homepage eyebrow contrast on default background | 4.312:1 | 5.010:1 |

Lighthouse before runs: 0.50668, 0.58464, 0.58464. After: 0, 0.00525, 0.00525. All after runs meet the 0.10 target. The Playwright figures sum non-input layout-shift entries; Lighthouse reports its CLS metric, so the two measurements should not be treated as interchangeable.

Image transfer bytes, including response headers, measured with an empty browser cache:

| Route / width | Before bytes | After bytes | Reduction |
|---|---:|---:|---:|
| Homepage / 360 | 3,041,660 | 1,650,174 | 45.7% |
| Homepage / 390 | 3,041,660 | 2,337,030 | 23.2% |
| Buyer catalogue / 360 | 4,189,736 | 2,151,724 | 48.6% |
| Buyer catalogue / 390 | 4,189,736 | 2,489,106 | 40.6% |
| Homepage / desktop 1440 | 3,041,660 | 3,041,660 | Unchanged |
| Buyer catalogue / desktop 1440 | 4,189,736 | 4,189,736 | Unchanged |

These totals include all image requests after scrolling the catalogue or exercising both homepage preview cards in each audience section. They include unaffected artwork and any smaller image subsequently requested at a larger preview size; they are not first-viewport-only totals. Requests were allowed to finish before summing bytes. Identical navigation, scrolling and preview actions were used before and after.

The original `potato-04-v2.webp` is 1,912,920 file bytes. Its new 640px version is 116,902 bytes and its 960px version is 212,292 bytes. The catalogue chooses 640px at 360px/2x and 960px at 390px/2x. A mobile-only picture source also avoids falling back to the heavy original at 360px/3x and 390px/3x. Desktop and the detail dialog retain the original.

## Causes and changes

1. The notebook/auth loading state and dashboard lazy fallback were only a line of text; the scanner had another short fallback. The footer repeatedly moved into and out of the viewport. Lighthouse identified the project footer as the dominant shifting element. These photo-route placeholders now reserve one small viewport height on screens up to 760px. Existing `role="status"` and every loading message remain. Loaded scanner dimensions and desktop loading styles are unchanged. A smaller font-swap shift remains below the target.
2. Existing homepage illustrations now have 240/640/960px WebP variants with responsive `srcset`/`sizes`. Six original artworks remain unchanged. Small tool cards choose 240px at 2x density; large previews choose larger candidates. Desktop explicitly selects the original resolution. Buyer catalogue thumbnails have 320/640px variants and, for the four large square photos, 960px variants. Only allowlisted bundled catalogue paths receive responsive sources; uploaded/public-listing photos and detail views keep their existing handling. Resizing uses Pillow Lanczos and WebP quality 86; no artwork is regenerated or cropped. Original CSS object-fit and object-position remain.
3. Only `.public-landing .home-eyebrow` changes to `#36763f`. The default background remains `#edf6f8`. Other headings and palette variables retain their existing colors. All four homepage palette backgrounds pass 4.5:1 in the regression test.

## Files changed

- `src/pages/Index.tsx`: photo-route notebook/dashboard loading classes.
- `src/components/AluSathiDashboard.tsx`: scanner loading class.
- `src/index.css`: mobile-only loading space.
- `src/components/PublicLanding.tsx`: responsive candidates and original image widths.
- `src/public-landing.css`: eyebrow-only contrast adjustment.
- `public/marketplace/app.js`: static thumbnail sources; original detail images retained.
- `public/marketplace/catalogue.css`: picture wrapper does not alter gallery geometry.
- 18 new `public/alusathi-home-*-{240,640,960}.webp` files for the six active illustrations.
- 24 new `public/marketplace/demo-lots/*-{320,640,960}.webp` files: two sizes for ten catalogue artworks, plus 960px for the four large square originals.
- `tests/mobile-web-assets.cjs`: loading-space, four-palette contrast, responsive candidate, gallery interaction and full-size detail regressions at 360/390/1440px.
- This report.

## Verification

Passed:

```powershell
npm run check
$env:BASE_URL='http://127.0.0.1:4176'
node tests/mobile-web-assets.cjs
$env:PHASE='three-fixes'
node tests/mobile-competition-flows.cjs
node tests/camera-capture.cjs
node tests/buyer-comparison.cjs
node tests/security-browser.cjs
git diff --check
```

`npm run check` includes TypeScript, ESLint and production build. Ten pre-existing lint warnings remain; no errors. The new loading regression failed on the baseline build before the fix. Final responsive tests pass at 360, 390 and desktop 1440. The 12 existing mobile journeys pass across 360/390 and Bangla/English, including real local ONNX screening, saved photo notes, notebook reload, buyer filtering/comparison and calculator. Camera tests cover capture, denied-permission recovery, gallery fallback and track cleanup. Buyer comparison passes Bangla/English at 390 and desktop 1440. Additional checks confirm 3x-density mobile thumbnail selection.

Desktop bounding rectangles, original image sources and image transfer totals match baseline. Final desktop farmer geometry also matches; its pre-existing loading CLS was intentionally not changed by these mobile-only loading rules.

VibeSec review: new source URLs are generated only for anchored, allowlisted bundled asset paths and HTML-escaped. Existing upload validation, permissions, storage, auth, APIs and CSP are unchanged. Browser XSS regression passes. No secrets or dependencies were added.

## Measurement setup and evidence

Production preview: `npm run preview -- --host 127.0.0.1 --port 4176 --strictPort`.

Lighthouse 13.0.3, installed in a separate tool cache, used the existing Playwright Chromium executable. Mobile defaults: 412x823, DPR 1.75, simulated 150ms RTT / 1638.4 Kbps / CPU 4x. Three fresh browser contexts before and after, Bangla, guest session initialized before navigation to `/farmer#photos`, storage reset disabled to preserve guest entry, service-worker/cache storage cleared by Lighthouse. Configuration settings match exactly between before/after. External services are blocked and local auth/listing availability is fixed, so third-party variability cannot decide the result. The provided live 0.51 result was not independently rerun against a deployment.

Playwright layout-shift traces: 360/390/1440x844, fresh context, mobile DPR 2 / desktop DPR 1, cache disabled, service workers blocked, 150ms latency, 200,000 bytes/sec download, CPU 4x. Image-byte runs use the same browser/device/cache settings, 40ms latency, 12,500,000 bytes/sec, CPU 1x, and wait for network idle after the same scroll/preview actions.

Local raw results, screenshots, logs and measurement harnesses remain under `.local-data/mobile-three-fixes/`. Reproduction commands on this workstation:

```powershell
node .local-data/mobile-three-fixes/lighthouse.cjs after
$env:FARMER_ONLY='1'
node .local-data/mobile-three-fixes/measure.cjs after
Remove-Item Env:FARMER_ONLY
$env:IMAGE_ONLY='1'
node .local-data/mobile-three-fixes/measure.cjs images-after
node .local-data/mobile-three-fixes/compare.cjs
```

The private Lighthouse harness points to its tool-cache location; it is not a project dependency. The measured production source fingerprint is `cf0f076b38d62e7c9c972f71043795baf051d4f3dc07665dbad2ebb1c3651e8e`; server fingerprint is unchanged.

Not completed: physical Android Chrome/hardware-camera/real-keyboard checks, live post-deployment Lighthouse, and unrelated historical browser failures. No live update was made. All changes remain local and uncommitted for approval.
