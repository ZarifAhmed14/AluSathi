# Admin operations

Open `/auth` → **Enter as admin**, or `/admin` directly. Admin is an access role on an existing account, not a publicly selectable signup privilege.

On the Vite development server, `/admin` opens without credentials for loopback connections with a localhost host header. It shows existing local published lots and the local worker's persisted jobs, events and mailbox messages. Cross-site requests are denied. Production and build preview retain the account permission gate. The local view does not create a privileged account or connect remote private monitoring. See [local workflow](LOCAL-AGENT-WORKFLOW.md) for controls and activation.

## What is implemented

- Account login, server-verified admin access and a read-only dashboard.
- Published lots from the existing shared-listings service, with search and per-lot selection.
- Four agent stages, recent runs, approval queue count, timestamped activity and message history.
- Draft, sent, delivered, received and failed are separate event types. Sent/delivered/received records require a provider reference.
- Refreshes every 3 seconds while the page is visible. Connection failures clear private monitoring data; listing failures are shown separately.
- Bangla/English labels and narrow-screen layouts.

## Activation

1. Enable existing account services and sign in with the intended admin account.
2. Through Supabase's trusted Auth admin API or dashboard, merge `role: "admin"` into that user's **app_metadata**. Preserve their existing metadata. Never put admin membership in user_metadata, the farmer profile, signup data, localStorage, or a VITE_ variable. Never ship a service-role key to the browser.
3. Apply `supabase/migrations/202612080001_agent_monitoring.sql` using the project's normal migration process. Reauthenticate after a role change so the JWT used by database policies reflects the new role.
4. Connect the agent worker to write runs and events through its server-only service role. Normal authenticated and anonymous users have no table write permission. Workers must record real provider references, handle duplicate provider webhooks idempotently, and omit secrets from event bodies.

## Current boundaries

The local dashboard can start a labeled local test, retry a blocked run and approve delivery to its local mailbox. Publishing automatically enqueues the normal local worker. Missing AI/search keys block that normal run. The dashboard cannot grant admin accounts, approve a sale or send outside messages. The separately hosted Agent Room is not connected to this event database.

The local listing service uses the project's existing SQLite file. The current Vercel public-listings handler explicitly returns `shared_database_not_configured`; production shared-listing storage must be configured before this dashboard can display live production lots. The dashboard displays this failure instead of claiming there are zero listings.

Run/event metrics cover only the latest 200 runs and 500 events. Delivery records count records, not unique delivered proposals. The view shows the latest run per lot. It is not a complete lifetime audit export or proof of a sale. Granting admin access and applying the migration require trusted backend credentials; no credentials are included in these changes.

## Checks

- `node tests/admin-api.mjs`: server permission gate, ignored self-assigned metadata, expired sessions, uncached response and missing storage state.
- `node tests/admin-dashboard.cjs` against localhost: fixtures exercise listing/search, stage/message rendering, hostile text, filter, 320/390/1440 layouts, storage failure and revoked/anonymous access. These fixtures are test data, not live service verification.
- TypeScript and targeted ESLint checks. Database policies still require testing in the target Supabase project after migration.
