# External buyer sources experiment

Local farmer page: `/farmer#market` → **আরও ক্রেতা খুঁজুন / Find more buyers**.
The section starts collapsed so the listing form remains available immediately.

`VITE_EXTERNAL_BUYERS=true` enables it. The local `.env.local` is enabled for review.
The default is off; production settings have not changed and nothing was deployed.

## Remove or disable

Set `VITE_EXTERNAL_BUYERS=false` in `.env.local` and restart the development server.
For a production build, leave the variable unset or set it to false and rebuild.
This removes the entry point without changing or deleting any farmer data.

For complete code removal, remove the conditional component and its import from
`src/components/FarmerMarketPages.tsx`, then remove only
`src/components/ExternalBuyerSources.tsx` and `src/external-buyer-sources.css`.
Do not reset or overwrite the other pre-existing changes in FarmerMarketPages.

## Current behavior

- Three fixed source-community links verified in the 2 December research.
- Each offers a group link and a search link; both open Facebook in a new tab.
- Buying requests show an empty state because no current requests have been verified.
- No fake buyer identities, quantities, prices or verification badges.
- No scraping, automatic imports, posting, membership changes, database writes or
  new dependencies. Facebook may require users to sign in.
- Source groups are not endorsements of members. The Bogura group had restrictive
  invitation rules when inspected; no invitations have been sent.

This first experiment tests placement and navigation. Real approved request ingestion
requires a separate source/access workflow; it is not implemented by the empty state.

## Validation

TypeScript, targeted ESLint, production build and Playwright checks passed.
Playwright covered Bangla/English at 320, 390 and 1440 px, keyboard expansion,
safe link destinations, request empty state, preserved listing drafts and flag-off removal.
Security review: fixed HTTPS destinations, encoded search query, React-escaped text,
noopener/noreferrer links, and no new data collection, backend or storage writes.

