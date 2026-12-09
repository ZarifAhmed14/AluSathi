# Today's task summary

The farmer page now has a compact priority summary above the existing crop-age
and photo-task sections. It points back to those tasks; it does not create a
third independent checklist or change completion records.

## Preview now

No key is required. “সারাংশ দেখুন” arranges current tasks with the local task
rules and labels the result “আপনার কাজের তালিকা থেকে সাজানো।” It does not claim
an AI response. The same ordering works offline. Summaries are saved locally,
scoped by record owner and language, and invalidated when the task context
changes. Completed work is excluded from the next summary.

## Activate free AI later

1. Create a free [OpenRouter API key](https://openrouter.ai/settings/keys).
2. Set `OPENROUTER_API_KEY` in the repository's `.env.local`. Keep the key out
   of chat, Git and browser variables; never use a `VITE_` prefix for it.
3. Restart the local Vite server. The same button now calls the free model.
4. For the live website, set that server environment variable in Vercel and
   redeploy. This local change has not been deployed or packaged into an APK.

The server fixes the model to `openrouter/free`, caps all provider prices at
zero, requires structured output, and disables provider data collection. There
is no paid-model fallback. Free endpoints may be busy, quota-limited, or
unavailable with these privacy constraints; the reviewed task summary remains
usable in those cases. See [provider sources](TODAY-AI-PROVIDER.md).

## What the AI does

The model prioritises up to three existing tasks using crop age, weather flags,
the photo-result category and the reviewed task descriptions. Both task groups
must be represented when both have unfinished work. Only validated task IDs
are accepted; titles, explanations and actions displayed to the farmer come
from the existing reviewed task plan. A model cannot invent a treatment,
chemical dose, disease diagnosis or new instruction through this endpoint.

Photos, names, account IDs, phone numbers, field coordinates and free-text farm
notes are not sent. The UI distinguishes task-rule summaries, live AI ordering,
and saved results. There is no automatic provider call on page load.

The endpoint checks input shape, body size, request origin and response IDs.
It has a bounded three-hour context cache, per-client throttling and a daily
request cap. These counters are best-effort within a server process; serverless
instances do not share them. The provider's free-model limits and fixed zero
price boundary remain the upstream limits.

## Verification

- `node tests/today-ai.mjs`: actual handler with a controlled provider, testing
  zero-price routing, no-key preview, data minimisation, cache, input rejection,
  invalid model output, quota and provider failure.
- `node tests/today-ai.cjs`: Playwright against the actual keyless endpoint;
  Bangla/English at 320, 390 and 1280 pixels, both task groups, in-page links,
  saved/offline summaries and completion changes. AI response rendering and
  invalid-output recovery use controlled responses, not a live paid/free call.

A live authenticated completion has not been verified because no API key is
configured. No provider account, paid plan or credit purchase was created.
