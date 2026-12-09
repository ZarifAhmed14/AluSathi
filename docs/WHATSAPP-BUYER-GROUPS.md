# WhatsApp buyer groups

The farmer sees the group section after successfully publishing a lot and in
My listings when they have at least one listing. It uses the existing
`VITE_EXTERNAL_BUYERS` switch, so the local experiment remains reversible.

Create the WhatsApp groups yourself, then provide their names and invite links.
Add approved entries to `src/lib/whatsapp-groups.ts` using `name`, `nameBn` and `url`.
Only HTTPS `chat.whatsapp.com` invite URLs are rendered. No groups are configured yet.
Invite links are public to visitors who can see this section; do not use private-only
group links. Remove or replace a revoked invite in this file and rebuild.

Farmers open the invitation and choose whether to join. Nothing joins, posts, sends
photos or discloses listing/contact data automatically. There is no share card.
No backend, account changes, storage changes or new dependencies are required.

Validation: TypeScript and targeted ESLint passed. Playwright covered invalid/valid
publishing, empty/configured states, safe external navigation, refresh persistence,
and Bangla/English layouts at 320, 390 and 1440 px. Configured links were isolated
test fixtures; no real invitations were added and no WhatsApp requests were sent.
VibeSec review: exact HTTPS invite origin allowlist, no credentials in URLs,
React-escaped names, noopener/noreferrer, and no automatic data transmission.

