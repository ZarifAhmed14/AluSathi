# Shared local listings and safe retries

The development server at port 4176 now stores public lots in SQLite at
`.local-data/public-listings.sqlite`. Different browsers using this same server
read the same public lots and photos. Restarting the server retains records.
The database folder is excluded from Git and Vercel uploads.

Publishing remains available without signing in. An HttpOnly, SameSite=Strict
browser cookie controls edits; only its hash is stored in the database. Clearing
cookies or changing browsers loses this guest editing permission. It is not an
account recovery system. Private records, debts, profile addresses and unapproved
contact numbers are not included in the public payload.

Publishing commits the draft and its stable ID before saving a lot. A failed
device write or network reply keeps the draft; retrying updates the same ID.
The success screen appears only after shared storage confirms the write. Other
buyers' public rows stay in memory and never become local owned listings.

The API checks quantities, dates, district, image sources, request origin,
ownership and body size. Writes are limited to 30 per IP per minute, 100 lots per
browser owner and 2,000 lots in this local database. GET responses contain image
URLs rather than inline photo bytes. No new packages were installed.

## Hosting boundary

This is a fix for the local website. It has not been deployed. SQLite files on
Vercel are not durable shared storage, so the production API deliberately returns
503 until a hosted database adapter is configured. The configured Supabase project
currently has no marketplace table. Do not deploy this as a completed hosted
marketplace. The local API permits writes only from a matching loopback origin.

Keep Node 24 for the local API (`node:sqlite`). To back up the database, stop the
server before copying its database file; do not copy only the main file while a
WAL write is running. `ALUSATHI_LISTINGS_DB` selects an isolated test file.

## Verification

- `tests/shared-listings.cjs`: separate-browser discovery/photos, lost-reply retry,
  refresh, unauthorized edits/deletes, contact privacy, unsafe upload and origin rejection.
- `tests/shared-listings-storage.mjs`: restart persistence and owner update checks.
- `tests/publish-retry.cjs`: failed device write, repeated retries, reload and new-lot IDs.
- Existing external-buyer and WhatsApp-group browser checks remain applicable.

All four browser checks, the database restart test, TypeScript, targeted ESLint
and the production build passed on 2 December 2026. Uploaded WebP photos were
prepared as JPEGs, stored by the API, and loaded in a separate browser. VibeSec
review covered prepared SQL statements, owner-hash isolation, bounded uploads,
escaped public text, contact opt-in and the deployment boundary above.
