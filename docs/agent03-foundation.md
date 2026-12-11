# Agent 03 foundation (incomplete)

This branch contains provider-independent helpers only. It does not provide an API, database migration, dashboard, message delivery, inbound callbacks, AI integration, or a farmer workflow. It must not be used for real outreach. It does not alter the existing marketplace offers or purchases.

The main repository has a Supabase marketplace (`market_lots`, `market_offers`) but no Agent 01/02 lead records or agent administration dashboard; the previously discussed agent preview is outside this branch. An Agent 02 contract and authenticated admin authorization are needed before those can be integrated without inventing data or exposing farmers' conversations. Farmer approval/limits and channel eligibility need persisted, reviewable records.

No provider has been selected. There are therefore no messaging or AI credential names in this foundation and no outbound calls. A future selected provider's server-side environment variables belong in `.env.example` with empty values. Inbound provider callbacks require a publicly reachable HTTPS endpoint and documented signature verification; localhost alone cannot receive them. Never expose credentials in browser configuration.

The helpers render Bangla templates using known fields, bind approval to a specific message and recipient, check basic send prerequisites, and conservatively extract a subset of explicit terms for review. Unknown or contradictory quantities are not selected. The deterministic reply interpreter is not a complete language model: it does not reliably interpret all Bangla, English, payment, transport, dates or conditions. The full original reply and human review remain essential. Invalid AI output is rejected and accepted output always requires human review.

These are stateless building blocks, not a functioning delivery workflow. Before use, add database-backed immutable approvals, atomic send reservations, per-recipient opt-out checks, authenticated access controls, provider idempotency, uncertain-outcome reconciliation and validated inbound events.

Run `python -m unittest tests/test_agent03_helpers.py`. The tests use synthetic values. Live provider behavior and model token usage/cost are unmeasured. Full acceptance tests, Playwright desktop/mobile checks, and production integration are outstanding.
