# How farmers and buyers find each other in AluSathi

Updated 2 December 2026. This guide covers the farmer journey, the buyer journey,
Facebook discovery, owner-created WhatsApp groups, and the work needed before
the shared marketplace can run on the live website.

AluSathi gives farmers places to advertise their potatoes and gives buyers a way
to discover and compare lots. The two parties discuss price, quality, payment,
transport and collection directly. A published listing is an invitation to talk;
it does not mean that the potatoes have been sold.

## What is available now

| Capability | Current behavior |
| --- | --- |
| Farmer publishes a lot | Works without sign-in on the local development server. |
| Another browser discovers that lot | Works when both browsers use the same local server and database. |
| Uploaded photo appears for another buyer | The local server stores the photo and serves it through a listing photo URL. |
| Failed save or lost network reply | The draft keeps its listing ID. Retrying updates the same record. |
| Farmer searches external Facebook groups | Three group links and in-group search links are available under বাজারে দিন. |
| Buyer demand imported from Facebook | Not implemented. The চাহিদার পোস্ট view has no added requests. |
| Farmer joins an AluSathi WhatsApp group | The section is built; it needs the owner's real group names and invite links. |
| Automatic group posting or image forwarding | Not implemented. Farmers decide what to post themselves. |
| Buyer sends an enquiry through AluSathi | Existing enquiry records are browser-local. They do not yet reach the farmer on another device. |
| Real contact buttons | Available for a shared lot only when the farmer has approved publishing a valid contact number. |
| Live Vercel shared marketplace | Hosted shared storage is still required. The local database has not been deployed. |

The external-group sections use `VITE_EXTERNAL_BUYERS=true`. They can be disabled
without deleting farmer records. The WhatsApp section is separate from the
Facebook section; joining either service remains the farmer's choice.

## The two discovery routes

```mermaid
flowchart LR
    F[Farmer prepares a potato lot] --> L[Publishes photos and lot details]
    L --> D[Shared marketplace database]
    D --> B[Buyer searches and compares lots]
    B --> C[Buyer contacts farmer using approved details]
    L --> W[Farmer joins an owner-created WhatsApp group]
    W --> P[Farmer manually posts photos and details]
    P --> R[Group buyers reply directly]
    F --> G[Farmer opens a Facebook market group]
    G --> Q[Finds a buyer request in the original group]
    Q --> R
    C --> A[Both parties agree on price and collection]
    R --> A
```

The shared-database route works locally. The WhatsApp route becomes usable when
real invite links are configured and the groups contain buyers. The Facebook
route opens existing communities; AluSathi does not guarantee that a suitable
buying request will be present.

## Farmer journey

### Prepare the lot

The farmer can use the growing plan and before-selling checklist, then open
**বাজারে দিন**. Completing every day of the growing plan is not a requirement
for publishing. Taking a crop-check photo also does not automatically create
a sale listing: the farmer must choose to publish a lot.

The sale form collects quantity in kilograms, asking price per kilogram,
collection timing, potato variety, location and up to three photos. The farmer
should photograph the potatoes actually being offered and describe the quantity
they can supply. A listed asking price is the farmer's request, not a price
agreed by a buyer.

Before publishing contact details, the farmer controls the existing profile
option to show those details with their lots. Public listings exclude private
farm records, debts, precise profile addresses and unapproved contact numbers.
The selected contact details are captured when a lot is published again; changing
the profile alone does not update an already-published shared record.

### Publish and receive confirmation

The local flow saves the unfinished form and its listing ID first. It then saves
the lot on the device, sends its public fields and photos to the shared local
database, and shows success only after that server confirms the write.

If a device write fails or the connection drops, the form remains available.
The farmer retries the same lot with the same ID. If the server saved the lot
but its reply was lost, a retry replaces that record rather than creating a
second advertisement. **আরও আলু যোগ করুন** starts a different lot with a new ID.

The failure message means the farmer has not received publishing confirmation.
After a lost reply, the server may already have received the record; the retry
process resolves that uncertainty without duplicating it.

### Return to the listing

The farmer can open **আরও → আমার তালিকা**, review the lot and edit it. Publishing
the edited lot updates the same shared record. The next buyer refresh or return
to the page retrieves the updated information; this is not a live chat or an
instant push notification.

No-sign-in editing belongs to the browser that published the record. A private
HttpOnly cookie proves that browser's permission, and the database stores only
its hash. Clearing cookies, using a different browser or moving to another phone
does not transfer that editing permission. A record backup does not recover the
ownership cookie. Account-based recovery or an ownership-transfer process is a
separate future requirement.

### Find additional buyers through Facebook

The collapsible **আরও ক্রেতা খুঁজুন** section sits above the sale form. Farmers
can open a market group or search it for **আলু কিনবো**. Facebook may require
sign-in and applies its own membership and posting rules.

The configured source communities are:

| Group | Link |
| --- | --- |
| আলুর বাজার আপডেট | [Open group](https://www.facebook.com/groups/120064833508166/) |
| জয়পুরহাটের আলুর বাজার | [Open group](https://www.facebook.com/groups/656158592459690/) |
| আজকের আলুর বাজার বগুড়া জেলা | [Open group](https://www.facebook.com/groups/265101079938346/) |

These are source communities, not verified buyer identities or confirmed orders.
The farmer reads the original post, checks whether the request is still open,
and contacts its author there. Search results can contain sales offers and
general discussion as well as genuine buying requests.

The **চাহিদার পোস্ট** view currently has no added requests and points farmers
back to the groups. There is no background importer, administrator submission
screen or automatic approval process behind that view.

### Reach WhatsApp buyers

After successful publishing, and in **আমার তালিকা** when a lot exists, the farmer
sees **WhatsApp-এ ক্রেতাদের সঙ্গে যুক্ত হন**. Once invite links are configured,
the farmer opens a group invitation, chooses whether to join, and manually
posts their lot photos and details in that group.

There is no generated sharing card, automatic image forwarding, automatic group
joining or automatic message sending. Joining a WhatsApp group can make a
farmer's phone number visible to other members; the section explains this before
the farmer opens the invitation.

The mobile app also shows both discovery sections before publishing a lot under
**আরও → বাজারে দিন**. This lets a farmer find groups while hosted mobile publishing
is not connected. Group links open through the operating system outside AluSathi.

Posting once on the website does not automatically advertise the potatoes on
WhatsApp. The farmer must publish their message in the group as a separate step.
That is the practical action that reaches people who are not browsing AluSathi.

## Buyer journey

### Discover available potatoes

A buyer opens the buyer marketplace and reviews available lots. The shared local
feed loads when the page opens, when the browser regains focus and when internet
connectivity returns. The current source is the local server's database, not
another farmer's browser storage.

The buyer can narrow the catalogue using the existing location, variety,
quantity and price controls. Shared records from districts beyond the original
catalogue are included in the district choices, with Bangla names supplied by
the server.

On the deployed website, these shared local records will not appear until a
hosted storage service is connected. A buyer must also have network access to
retrieve new shared listings or their uncached photos.

### Review and compare

The buyer checks the photos, variety, location, available quantity, asking price
and collection timing. Existing comparison and cost tools help them compare
lots and estimate purchase, transport, labour, loading, toll and other costs.
Profit or loss requires an expected resale price; a budget balance alone does
not establish profit. Estimates are not a promised resale outcome.

Photos and descriptions are supplied by the farmer. Buyers should agree on the
actual variety, size, condition, weight and packaging before collection. A crop
photo check is separate from an agreement about the quality of a sale lot.

### Contact the farmer

When the farmer has approved contact sharing, the buyer can open the available
phone or WhatsApp contact action. AluSathi opens the external communication tool;
the buyer chooses whether to call or send a message. The platform does not place
a call or send a WhatsApp message by itself.

If the farmer has not published a contact number, the shared lot says so. There
is no working cross-device in-app message channel as a substitute. The farmer
must publish an approved contact channel or meet the buyer through a group.

The existing buyer-enquiry records and farmer **ক্রেতার আগ্রহ** screen should
not be treated as cross-device messaging. Their records are still local to a
browser; sharing public listings has not made enquiries public or delivered them
to another phone.

### Agree on the transaction

The buyer and farmer agree directly on the final quantity, price, collection
date, transport responsibility, payment timing and what happens if some potatoes
are rejected. AluSathi does not reserve stock, collect payment, provide escrow,
confirm delivery or settle disputes in this flow.

One buyer's enquiry does not remove stock from the catalogue. A published
quantity is not a guarantee that it remains available, so the buyer must confirm
availability with the farmer. There is not yet a completed cross-device sold-out
or stock-reservation workflow.

## How the owner should operate the WhatsApp groups

Create the groups yourself and decide whether they serve a district, a region
or a particular buyer category. A small number of active groups is easier to
manage than many empty groups. Invite both genuine farmers and buyers: a group
containing only sellers does not create demand.

For each group, provide its Bangla name, English name and WhatsApp invite link.
The links are configured in `src/lib/whatsapp-groups.ts`. Only valid HTTPS
`chat.whatsapp.com` invitation URLs produce join buttons. The groups list is
currently empty, so no invitation should be assumed to work yet.

Publish simple group rules covering potato-related posts, respectful contact,
no misleading photos, no unsolicited forwarding of members' numbers, and a way
to report spam. Choose whether administrator approval is needed for new members
and posts. Invitation links become visible to visitors who can see the section;
use groups intended for this audience, not private family or internal groups.

Ask sellers to include variety, quantity, district, asking price, collection
timing and their actual potato photos. Ask buyers to include required variety,
quantity, destination, collection timing and a contact preference. Administrators
can help introduce matching parties, but the present software does not read
messages, identify matches or notify members automatically.

If an invite link is revoked or the group closes, replace or remove it in the
configuration and rebuild the website. Removing a link does not remove people
who already joined that WhatsApp group.

## How imported buyer requests could be added later

This is a proposed follow-up, not an existing service. Start with requests from
the owner-managed groups or another source that permits redistribution. Obtain
the author's permission before copying a request or publishing their contact
details outside its original audience. Access to a private group does not by
itself permit importing its posts into AluSathi.

A reviewed request would need an original-source link, requested variety,
quantity, buying location or delivery destination, collection window, optional
target price, approved contact channel, last-confirmed date and expiry date.
A seller's offer should not be reclassified as buyer demand.

An operator would confirm that the request is genuine and open, publish only the
approved fields, and remove or close it when fulfilled or expired. Duplicate
requests should refer to one record. Matching could then use district, variety,
quantity and collection window. A match should mean "possibly suitable", not
"buyer verified" or "sale agreed".

This needs a request database, an operator review interface, expiry handling
and permission records. None is provided by the current empty requests tab.
Automatic retrieval from another platform would also need supported access and
the platform's permission; the current implementation does not scrape posts.

## Data and technical operation

| Information | Where it lives now | Who can access it |
| --- | --- | --- |
| Unfinished sale form and retry ID | Farmer browser storage and device records | That browser or its explicit record backup. |
| Public local lots and original uploaded photos | `.local-data/public-listings.sqlite` on the development server | Public listing readers through the API. |
| Guest ownership proof | Private browser cookie; hash in the database | Used by the server to authorize updates and deletion. |
| Another farmer's public lots in a buyer page | Buyer page memory | The buyer can view them; they do not become owned local records. |
| Farmer debts, notebook and private profile information | Existing private device or account record paths | Not copied by the public-listing API. |
| Facebook community links | Source configuration | Visitors who open the enabled section. |
| WhatsApp invitation links | Owner-maintained configuration | Visitors who can see the enabled group section. |
| Existing buyer enquiries | Browser storage | No cross-device delivery through the new public-listing API. |

The local API validates quantity, price, date, district and photos. It accepts
only the selected public fields, uses prepared database statements, checks the
request origin and verifies ownership on updates. Contact numbers are omitted
unless sharing is enabled. Listing reads return photo URLs so the feed does not
carry every full image inside its JSON response.

Current local limits are three photos per lot, a bounded upload body, 30 write
requests per IP per minute, 100 lots per browser owner and 2,000 stored lots.
These are local operating limits, not a tested production capacity claim.

SQLite keeps records across server restarts. Keep the database out of Git and
deployment bundles. Stop the server before copying its database file for a
backup; copying only the main file during active WAL writes can miss changes.

## What must happen before a live release

1. Connect the listing API to durable hosted storage. Vercel's temporary
   filesystem must not be used as the marketplace database. The production API
   currently returns an unavailable response instead of pretending it saved a lot.
2. Keep the same stable listing IDs and ownership checks in the hosted adapter.
   Decide how farmers recover editing access after losing a browser cookie.
3. Configure the real WhatsApp groups and confirm each invitation opens the
   intended group. Populate the groups with relevant buyers and farmers.
4. Verify farmer publishing and buyer discovery on two actual phones using
   different browsers or devices, including a lost reply and a connection failure.
5. Confirm contact opt-in, photo access, updated prices and quantities, and a
   clear way to close an unavailable or sold lot before broad public use.
6. Add shared enquiry delivery if the product is to promise that an in-app buyer
   request reaches a farmer on another device.

Uploading this code to GitHub is source publication. It does not provision a
hosted database, add WhatsApp members, import Facebook requests or deploy the
website. Those actions have separate setup and verification requirements.

## Verification and implementation references

Browser checks covered separate-browser listing and photo visibility, protected
ownership, contact privacy, unsafe input rejection, repeated retries, reloads,
and Bangla and English group layouts at phone and desktop widths. A separate
storage test confirmed persistence after reopening the database. These checks
do not establish hosted production behavior or real WhatsApp group membership.

- [Shared local storage and retry details](SHARED-LOCAL-LISTINGS.md)
- [External buyer section and removal switch](EXTERNAL-BUYERS-EXPERIMENT.md)
- [WhatsApp group configuration](WHATSAPP-BUYER-GROUPS.md)
- [Source community research](BUYER-SOCIAL-SOURCES-2026-12-02.md)
- [Other external buyer source research](EXTERNAL-BUYER-SOURCES-2026-12-02.md)
- `tests/shared-listings.cjs`, `tests/shared-listings-storage.mjs`
- `tests/publish-retry.cjs`, `tests/external-buyer-sources.cjs`
- `tests/whatsapp-buyer-groups.cjs`
