# Local buyer-agent workflow

Implemented and checked on 2026-12-08. Runs on the Vite development server, not the deployed website or Android release.

## Try it without keys

1. Open `/admin` on localhost. Published lots appear from the existing local shared-listing database.
2. Select a lot. Its normal published job shows **Blocked** with an AI-key message. This is expected: no live AI or web search is claimed.
3. Press **Run local test**. This creates a separately labeled run using fixed search/model responses through the same queue, draft, mailbox and review pipeline.
4. Read the draft. Tick its approval checkbox and press **Send to local mailbox**.
5. Open **buyer’s local mailbox**. Reply `600 kg at 21 taka`.
6. Return to Admin. The worker records the reply and returns an offer for farmer review. For a 1,000 kg lot this produces Tk 12,600 gross and 400 kg uncommitted. Unknown costs, dates and payment terms remain unknown. Nothing is marked sold or reserved.

Admin includes a six-step visual pipeline for the selected lot/run. Click a step to inspect its saved evidence. Only actual processing states animate; blocked connections, approval gates and buyer-reply waits pause the display. Delivery and reply completion require recorded message references, and an offer remains waiting for farmer review. The diagram stacks on smaller screens and respects reduced-motion preferences.

For presenting, open **Watch agents · presentation view** in Admin or visit `/agent-theatre`. The stage places the farmer, discovery, outreach, buyer, conversation and review around the selected lot. **Replay saved run** animates recorded message handoffs with play/pause, previous/next, a scrubber and full-screen controls. Replay is labeled separately from current status, preserves local-test provenance, and makes no job/messaging mutations. Offer totals appear only after the recorded review event. The transport animation respects reduced motion; no new AI requests or outside messages occur during playback.

Each deliberate local-test button press creates a fresh test run and stops an unfinished previous test for that lot. Retrying the same request ID reuses its run; existing history is retained. A new published lot revision gets a new normal run. The fixed local parser understands only the shown quantity/price pattern; it is not an AI substitute for arbitrary buyer conversations. Normal published runs never silently fall back to fixed answers.

## What publishing does

`PUT /api/public-listings/:id` commits the listing, then enqueues a buyer-finding job. A worker scan repairs a missed enqueue. It also picks up existing listings when the local server starts.

The private minimum net price and payment preference accompany the publication request and are saved with the run. They are stripped from the public listing response. Jobs snapshot the lot rather than silently adopting later edits. Changed lots stop prior runs; removed lots stop before further processing. Republishing identical details reuses the existing run. Reverting to an older price creates a fresh revision, rather than reviving a stopped historical run.

The worker keeps jobs, events, local messages and daily provider-call counters in the existing `.local-data/public-listings.sqlite` file, in separate `local_agent_*` tables. Restarting the Vite server preserves them. Interrupted computation is requeued. Messages are never automatically resent.

## Activate live AI and buyer search locally

Add server-only variables to `.env.local`, then restart Vite:

```dotenv
OPENROUTER_API_KEY=your_server_side_key
BRAVE_SEARCH_API_KEY=your_server_side_key
```

Never prefix these with `VITE_`, paste them into browser storage, or commit them. Existing blocked jobs require **Retry this run** after the restart.

- Search uses the [Brave Web Search API](https://api-dashboard.search.brave.com/documentation/services/web-search), with its subscription-token header. It performs one query with at most five results per discovery attempt. Only HTTPS source links are retained; result pages are not fetched.
- Ranking and buyer-term extraction use [OpenRouter Chat Completions](https://openrouter.ai/docs/api/reference/overview), `openrouter/free`, with zero-price provider constraints, 400 output tokens and a 20-second request timeout. Free-model availability is not guaranteed. There is no paid-model fallback.
- The local store caps AI attempts and search attempts at ten each per UTC day, including failed attempts. Brave pricing/quota depends on that account; an AI key alone does not activate search.
- Search results and buyer text are untrusted data. The model may select only returned result indices. It cannot manufacture a contact, execute a tool, change prices, authorize outreach or approve a sale. Outreach text is constructed from the saved lot. Buyer numbers are validated and totals calculated in code.

Keys being present means configured, not successfully authenticated. Provider failures appear in the saved job history. Real provider authentication and current search quality were not tested because no keys were supplied. HTTP adapter tests used injected responses, not live credits.

## Messaging service and boundaries

This implementation has a **working persistent local messaging service**: an approval-gated outbox, a browser buyer mailbox at `/agent-mailbox?run=...`, incoming replies, separate sent/delivered/received events and stable `local-*` message references. Delivery means available in that mailbox on this PC. It does not mean a real buyer received email, WhatsApp or SMS.

Local send and reply inserts are transactional and unique per run/direction. Repeated requests cannot send twice. A decline/opt-out stops the run. Source listings never imply contact permission. The current mailbox supports one proposal and one reply per run; it does not send timed follow-ups or negotiate a full sale.

External email/WhatsApp/SMS transport and provider webhooks are **not connected**. They require a separate messaging provider account, verified sender, appropriate recipient permission and delivery/reply integration. Adding only an AI token will not make external messages send. This local scope intentionally prevents outside contact.

## Security and deployment

- Queue/mailbox actions run only in Vite development middleware, restricted by loopback socket, localhost Host header, same-origin Origin and an explicit request header. The API is not a public credential-free production admin endpoint.
- Production `/api/admin` keeps its existing server-verified admin account gate. Production shared-listing storage and cloud monitoring still require activation separately.
- Model and search requests go only to fixed provider endpoints, with redirects disabled, bounded response sizes and timeouts. The browser receives connection booleans, not keys.
- No real buyer was contacted and no outside message was sent during verification. No model was trained by this update.

## Verification

- `node tests/local-agents.mjs`: real local HTTP publish trigger; blocked jobs without keys; private terms; duplicate publish/send prevention; local messages/replies; validated offer totals; restart recovery; CSRF; injected provider adapters; invalid model output; changed and reverted listing revisions.
- `node tests/local-agents-browser.cjs`: actual localhost UI from Admin through approval, mailbox reply and farmer review; 320/390/1440 layouts.
- `node tests/admin-api.mjs` and `node tests/shared-listings-storage.mjs`: admin permission boundary and listing storage regressions.
- TypeScript, targeted ESLint, production build and rendered-screen inspection.
