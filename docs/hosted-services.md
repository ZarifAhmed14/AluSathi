# Hosted services and release checks

Keep preview and production origins, credentials, and databases separate. Test these settings on a disposable deployment before using any farmer data.

## Vercel and Supabase

Apply the buyer request, agent store and agent inbox migrations in timestamp order. Skip migrations already installed. Set ALUSATHI_SITE_ORIGIN, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and the server-only ALUSATHI_AGENT_STORE_SECRET matching the private agent_config SHA-256 digest. Never commit the secret. Leave ALUSATHI_WORKER_URL and ALUSATHI_AGENT_URL unset for this path. Set ALUSATHI_AGENT_GROQ_KEY for ranking and TAVILY_API_KEY for search. Photo checks and daily planning use GROQ_API_KEY and require GROQ_FREE_CONFIRMED=true after verifying free-tier access.

New signed-in publications use the verified account for offers and the browser owner cookie for edits. Guest publications stay browser-owned. Signing in later does not claim other listings. Editing terms archives prior runs for admin review. Withdrawal removes the lot and its archive. Publishing records a queued job before responding. Vercel waitUntil processes pending work within the function lifetime. Monitoring is read-only. A scheduled authenticated POST to /api/agent-tick resumes pending work independently. Configure ALUSATHI_SCHEDULER_SECRET in Vercel and Supabase Vault. Schedule once every five minutes, only when runnable work exists. Automatic retries wait 30 minutes, with at most three attempts per stage. Existing daily API budget remains capped at ten reservations. Published buyer requests are ranked without a model call. Messages stay internal.

Validate with node tests/hosted-inbox.mjs and node tests/agent-tavily.mjs. Run tests/agent-store.sql only on an isolated database after migrations. It uses synthetic records inside a rolled-back transaction.

## Alternative SQLite marketplace and agent worker

1. Run one Node 24 worker from the repository root with `node server/hosted-worker.mjs`. Mount a writable persistent volume and set `ALUSATHI_LISTINGS_DB` to an absolute SQLite path outside the public directory. Back up the database including its WAL using SQLite backup tooling. Never use an ephemeral function filesystem.
2. The worker binds to 127.0.0.1 on `PORT` (default 8787). Put an HTTPS reverse proxy on that host and restrict ingress to the gateway. Set `ALUSATHI_WORKER_URL` on the web server to the worker HTTPS origin without a path or trailing slash. Keep the browser on the public web origin. Set `ALUSATHI_SITE_ORIGIN` on both servers to that exact HTTPS web origin.
3. Generate a random 32-byte secret in the hosting secret manager. Set the same `ALUSATHI_WORKER_TOKEN` on both servers. Never put it in client code, request logs, or VITE variables. The token grants privileged worker access. Rotate both copies together.
4. Configure the web server's Supabase URL and publishable key for identity verification. The admin, theatre and test mailbox require a signed-in user with the server-managed app metadata role admin. A public lot only exposes explicitly shared contact details. Updates and removal require the owner's HTTP-only cookie. Keep the web hostname stable.
5. Set `BRAVE_SEARCH_API_KEY` and either the approved Groq settings or `OPENROUTER_API_KEY` on the worker only when external requests and their costs are authorized. Missing configuration blocks discovery. Apply ingress quotas before enabling provider calls. Published lots enqueue discovery automatically. Public results are leads, never confirmed purchase interest.
6. The worker uses an internal test mailbox. Approving a local message does not deliver email or WhatsApp. The SQLite jobs do not populate Supabase conversations automatically.

## Buyer requests
The existing buyer page publishes requests via the same hosted worker and persistent SQLite database. The worker creates the request table on startup; deploy the updated gateway and worker together in a separate preview, with a separate database, before enabling the flow in production. Buyer phone and name are shared only when the buyer explicitly publishes with contact consent. Privately saved requests never leave the browser. Opening the buyer form calls GET /api/buyer-requests?mine to establish an HttpOnly owner cookie and restore active requests. Publishing requires that cookie. Keep it in the original browser to edit or withdraw requests. Clearing cookies loses management access. Active requests expire after their due date in Bangladesh. After a lost response, reload before retrying. Private drafts are browser-only and cannot be restored from the server. This feature does not send messages automatically. The farmer can call the number shown in Profile.

## Authenticated Agent 03 service

Set `ALUSATHI_AGENT_URL` to the separate HTTPS origin hosting the FastAPI `/agent03` routes. The web gateway forwards the current access token only. Set `ALUSATHI_ORIGINS` on Python to include the web origin. Both must use the same Supabase project. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` on Python. See [Agent 03](agent03-foundation.md) for the schema and operator membership. Admin role and Agent 03 operator membership are independent. Apply reviewed migrations only on an authorized database.

Verify a farmer can only see their own offers. Verify a non-operator cannot approve a draft. A real outbound provider and verified reply callback are still required for external communication. Keep sending disabled until those exist.

## Repeatable checks

- Run `node tests/hosted-worker.mjs` and `node tests/local-agents.mjs`. These use a disposable local database and simulated identity/provider calls.
- Run `npm run check` and `node tests/scanner-offline-assets.cjs` with installed Chrome selected via `PLAYWRIGHT_CHANNEL=chrome`. Test the production web build on a new browser profile. The packed files must be served as opaque binary. Leave their gzip payload intact. Originals support older browsers. The scanner checks decompressed bytes against the original SHA-256.
- Run `node tests/groq-fixtures.mjs` for a dry run. Only with authorization to send the three repository photos to Groq and a configured server key, add `--live`. This checks subject recognition on three known fixtures. Report provider errors separately. To estimate field accuracy use independent labeled images, including unrelated objects, different lighting and ambiguous subjects. Track false positives and uncertain results separately.
- On a physical Android phone use Chrome and a fresh test profile on the HTTPS preview. Record phone, OS, browser, build ID, network and available storage. Measure cold and repeated scans separately with the same potato and apple photos. Prepare offline storage on Wi-Fi, reload in airplane mode, repeat with a leaf and a potato, then reconnect and check the notebook for duplicates. Repeat with the camera and a denied permission. Emulator tests cannot establish physical performance.
- Check build-info.json on the candidate host, then publish a test listing and verify it from a separate browser. Test the photo URL, ownership, retry, restart, removal and admin authorization. Verify a missing worker yields an explicit unavailable response. Confirm no real buyer was contacted. If a check fails, retain the previous deployment and database backup.
