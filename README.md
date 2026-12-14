# AluSathi — আলুসাথী

## FarmMarket workflow

Run `npm ci` with Node 24 and `npm run dev` for local guest use. Planting day is day 1. The first whole-potato check downloads a large detector (about 89 MB) plus runtime and supporting models. Allow the first check to finish online.

Vite development uses local SQLite for shared lots and agent jobs. A browser save alone does not publish a lot to other devices. Static hosting needs a durable listing backend and authenticated agent services. Account sync requires Supabase configuration and migrations. Search, AI and outbound messaging require separate provider setup. No sale is automatic.

**From planting seed potatoes to finding buyers for the harvest.**

AluSathi is a Bangla-first platform supporting potato farmers in Bangladesh throughout their 90-day growing journey. It brings crop photo checks, daily tasks, seasonal planning, farm records, and buyer connections into one place, with Bangla and English interfaces.

After months of hard work, a farmer should not have to watch their harvest sell for a loss. AluSathi’s mission is to help them reach buyers beyond their own district, giving them more choices when it is time to sell.

[Visit AluSathi](https://alusathi-fieldwatch.vercel.app/) · [Buyer marketplace](https://alusathi-fieldwatch.vercel.app/marketplace/buyer.html)

## For farmers

- **ছবি — Photos:** Upload crop photos, review visible-condition screening results, and keep observations together.
- **আজকের কাজ — Today’s Tasks:** Follow daily activities, photo-related next steps, and fertilizer and spray reference sections.
- **মৌসুমের অগ্রগতি — Seasonal Progress:** Explore the 90-day calendar, growing stages, weather context, planting guidance, and completed activities.
- **খাতা — Farm Records:** Record expenses, fertilizer and spray activity, and notes throughout the season.
- **বিক্রির আগে — Before Selling:** Prepare crop information and work through a checklist before listing the harvest.
- **বাজারে দিন — List Potatoes:** Add a variety, quantity, asking price, collection date, and photos for buyers to review.

## For buyers

- **আলু খুঁজুন — Find Potatoes:** Filter available lots by district, variety, quantity, and price; compare lots and contact farmers.
- **বাজারের খবর — Market Insights:** Compare retailer prices and explore historical wholesale-price and production charts.
- **Cost and profit calculator:** Combine purchase, transport, labour, loading, tolls, and other costs. Enter an expected resale price to calculate potential profit or loss.
- **খাতা — Buyer Records:** Keep purchase-related notes and expenses together.
- **Transport contacts:** Find links to transport providers when planning collection.

AluSathi connects farmers and buyers. They agree directly on price, payment, transport, and collection; the platform does not process payments or complete transactions on their behalf.

## Technology

| Layer | Tools |
| --- | --- |
| Interface | React, TypeScript, Vite, Tailwind CSS, Radix UI |
| Browser image inference | ONNX Runtime Web |
| Model training and image processing | PyTorch, Torchvision, Pillow |
| Python API | FastAPI, Uvicorn |
| Account-linked records | Supabase PostgreSQL and authentication |
| Browser storage | localStorage and IndexedDB |
| Charts | Custom SVG charts |
| Installation and caching | Vite PWA plugin and service worker |
| Hosting | Vercel |

The browser photo pipeline includes potato-presence screening, visible-defect screening, and a limited Asterix, Diamant and Lal Pakri comparison that can return no match. Image screening is advisory: a photo result does not establish a confirmed disease diagnosis or a safe chemical dose. Model training and evaluation details are in [ml/README.md](ml/README.md) and [PHASE1_EVALUATION.md](PHASE1_EVALUATION.md).

## Run locally

Use Node.js 24 and npm; the local shared-listing database uses built-in SQLite. Python 3.11 is needed only for the Python API and model tooling.

```powershell
git clone https://github.com/ZarifAhmed14/AluSathi.git
cd AluSathi
npm ci
Copy-Item .env.example .env.local
npm run dev -- --host 127.0.0.1 --port 4176 --strictPort
```

Open **http://127.0.0.1:4176/**. Farmer pages are at `/farmer`; the buyer marketplace is at `/marketplace/buyer.html`.

Use your own Supabase project’s public configuration in `.env.local` when configuring account features. Never put database passwords, service-role keys, or other server secrets in `VITE_` variables or commit them to Git.

### Optional Python API

In a separate PowerShell terminal:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
npm run api
```

The API listens on `http://127.0.0.1:8765`; Vite proxies `/api` requests to it. Account features require the appropriate Supabase server configuration. Deploying the frontend alone does not deploy the Python API. Database setup files are under [supabase/](supabase/).

### Build and check

```powershell
npm run check
npm run preview -- --host 127.0.0.1 --port 4175
```

`npm run check` runs TypeScript checks, ESLint, and the production build. Browser checks live in [tests/](tests/), with the CI sequence in [.github/workflows/check.yml](.github/workflows/check.yml).

## Data and offline use

Browser-stored records remain in that browser unless explicitly synced through an account-backed feature. Clearing browser storage removes local records. Retail prices depend on source availability; profit calculations depend on the entered costs and resale price.

The installable app caches its shell and selected resources. Image models download separately and must be cached before offline scanning. Network-dependent features still require connectivity. Farmer photos must not be reused for training without consent.

## Challenge area

**AgriSphere AI → FarmMarket:** fair-price market access and demand matching, supported by pricing information, lot comparisons, and direct farmer–buyer connections.

## Android and iOS

The native projects are in `android/` and `ios/`, using Capacitor and the shared
web application. Run `npm run android:build` to create an Android APK. iOS builds
require a Mac with Xcode. See [mobile build instructions](docs/MOBILE.md) for setup,
sync commands, testing, signing, and backend integration boundaries.

## Farmer and buyer discovery

See the [complete buyer-finding guide](docs/BUYER-FINDING-GUIDE.md) for both user journeys, Facebook sources, WhatsApp group setup, shared local listings, privacy, retry behavior and the hosted-storage requirements before a live release.

## Scanner privacy and checks

Photo checks start on the device. Online second opinions run automatically when needed and configured. The scanner downloads model files on first use. Prepare the scanner on Wi-Fi before testing offline. Production web builds use a losslessly compressed detector on browsers with DecompressionStream. Older browsers can still require more than 100 MB for the detector and runtime.

Optional online review requires both `GROQ_FREE_CONFIRMED=true` and `GROQ_API_KEY` in the server environment. Confirm current account terms and usage limits before enabling this. Never put the key in a VITE variable. Restart the local server after configuration changes. Leave the flag off for offline and fixture tests.

When the farmer starts a scan and the local result needs a second opinion, the browser checks server configuration using a bodyless GET to `/api/today-ai?capability=photo` with `X-Photo-Capability: 1`. A failed or negative check prevents image upload. Configuration cannot guarantee a valid key, capacity or provider uptime. A positive check allows the browser to POST a resized JPEG (longest edge at most 640 px) to the AluSathi server for forwarding to Groq. The browser may reuse a recent assessment in memory. Replacing the photo cancels pending review but cannot recall an upload that already started.

Only local subject confirmation can produce a potato result. A disagreement over the subject or visible damage requires another photo or manual review. The notebook keeps dated device and online findings separately. Rechecking the same photo on the same day in the same district preserves earlier warnings. This history uses the existing local field records and their retention limits.

### Local verification

Run `npm ci` with the repository scanner models present. Install the matching Playwright Chromium or set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome. Use separate terminals for each server and its tests.

- Run `npm run dev -- --host 127.0.0.1 --port 4176 --strictPort` and then `node tests/scanner-reliability.cjs` and `node tests/buyer-comparison.cjs`. The scanner tests use simulated online responses, including an intentionally wrong answer for an apple.
- Run `npx vite --config tests/agent03-test-vite.config.ts` on port 5189 and then `node tests/agent03-inbox.cjs`. Both Vite configurations use the same hashed scanner asset manifest.
- Run `node tests/groq-review.mjs`, `node tests/buyer-budget.mjs` and `npm run check`.

Before a hosted demonstration compare the deployed `/build-info.json` against the intended build. Check `/marketplace/buyer.html`, `/api/public-listings`, `/admin`, `/admin/agents`, `/agent-mailbox` and `/agent-theatre` individually. An HTML route can work while its backend is unavailable. Static deployment alone cannot supply the local SQLite and Python services.

See [hosted services and validation](docs/hosted-services.md) for the worker, Agent 03, privacy boundaries and deployment checks.
