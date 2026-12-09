# AluSathi harvest-to-sale proposal

Research and proposals, 6 December 2026. No application code changed. Proposed features below are not claims about current functionality.

## Recommendation

Build one potato-specific service that starts finding buyers before harvest and tracks a lot through offers, collection and payment. Its practical value should be measured by completed sales and money received after selling expenses. More listing views alone do not establish farmer benefit.

## Research basis

- Bangladesh potato growers face oversupply, scarce buyers, storage constraints and prices below costs; these problems cannot be solved by publicity alone. [Daily Star, 10 April 2026](https://online.thedailystar.net/business/economy/news/cold-storages-nearly-full-farmers-sell-potatoes-loss-4147941).
- Buyer requests, crop availability and forward market connections already exist in Bangladesh: [iFarmer's own service description](https://www.ifarmer.asia/forward-market-linkage). Its outcome claims were not independently verified here.
- Aggregation into one or multiple lots is an established approach: [Government of India's eNAM FPO guidance](https://www.enam.gov.in/web/stakeholders-Involved/fpos). eNAM is a comparator, not a proposed Bangladesh integration.
- The World Bank explains the role of farmer groups, quality requirements, logistics and bargaining power in market access: [AgriConnect FAQ](https://www.worldbank.org/ext/en/agriconnect/faq).
- Local assistance and aggregation have Bangladesh precedent: [UNCDF's account of iFarmer](https://www.uncdf.org/article/8174).

These sources support the underlying approach, not a claim that AluSathi has invented it, secured partnerships, or increased income.

## Proposed capabilities

1. **Find demand before harvesting.** Buyers post dated, expiring requests with quantity, variety, grade requirements, destination, collection/delivery date, price terms and payment terms. Farmers confirm expected harvest windows and quantities. Early interest is not a purchase commitment; crop age alone does not establish harvest readiness.
2. **Pool compatible lots with farmer consent.** Suggest combinations of nearby farms with compatible variety, grade, harvest dates and collection routes. Keep each farmer's weight, agreed price and payment separate. A local coordinator confirms inspection, weighing, pickup and allocation. Do not silently mix grades or bind farmers to sales.
3. **Compare money received after selling expenses.** For each genuine offer, show gross proceeds minus the seller's transport, loading, packaging, commission and agreed deductions. Separate estimated costs from quotes. This is net sale proceeds, not profit: production costs must also be deducted to calculate profit. Do not compare distant retail prices with farmgate offers as if directly interchangeable.
4. **Make buying terms explicit.** Record amount accepted, collection time, payment deadline and any rejection/deduction terms. Distinguish interest, offer, mutually confirmed pickup, collected and paid. Confirm receipt independently with both sides; phone verification alone does not prove trustworthiness or payment.
5. **Carry useful crop history into the listing.** With consent, show dated farmer records and representative lot photos. Label self-reported variety and measured attributes separately from model suggestions. A photo of one potato does not certify a whole lot, chemical composition, disease freedom, pesticide safety or processing suitability.
6. **Let people join without operating an app themselves.** A recruited local helper can record a listing or buyer request by phone, then read it back for confirmation. Opt-in SMS or calls deliver offers. Automated Bangla speech extraction is optional assistance; names, dates, prices and quantities require confirmation.

AI can convert consented Bangla voice notes into a draft and explain matching reasons or missing information. Deterministic code should calculate costs, quantities and offer eligibility. No invented demand, autonomous acceptance, or unsupported price prediction.

## Illustrative workflow

These quantities are made-up examples, not market observations. A buyer requests 2,000 kg. Four neighboring farmers each have 500 kg of compatible produce. All four approve the proposed collection, grading and price terms. A coordinator checks weights and a transporter quotes the route. Each farmer sees their share and decides individually. Once collected and payment is confirmed, the lot is closed to prevent repeat offers for sold stock.

For an individual 500 kg lot, illustrative farmer-paid costs could give:

| Offer | Gross proceeds | Selling expenses | Net sale proceeds |
| --- | ---: | ---: | ---: |
| Local, Tk22/kg | Tk11,000 | Tk0 | Tk11,000 |
| Dhaka, Tk28/kg | Tk14,000 | Tk3,000 | Tk11,000 |
| Rajshahi, Tk26/kg | Tk13,000 | Tk1,000 | Tk12,000 |

The highest price per kilogram is not necessarily the highest net return. Actual quotes, accepted weight and payment terms determine the real outcome. Production costs are excluded in this illustration.

## Smallest useful pilot

Suggested operational targets, not a statistical validation sample: one Bogra-area cluster, 10 farmers, five buyers who actually purchase potatoes, one coordinator and one transport contact. Obtain actual buyer requests first. Coordinate the first three collections manually with software recording the agreed details. Existing traders, retailers and collection centers can be partners; AluSathi need not own a fleet or warehouse.

Measure farmer net proceeds against a documented same-day local offer for comparable grade/weight/terms, time to buyer contact, offer-to-collection conversion, accepted/rejected weight, all deductions, payment delay and repeat buyers. Record collection/payment failures as well as successes. A handful of transactions establishes feasibility, not causal population-wide income impact.

Build order: genuine buyer requests and expiry → matching and opt-in alerts → offer comparison and sale status → farmer pooling and coordinator workflow → voice assistance. Recruit buyers alongside development. SMS, calls, field coordination and inspection have costs; no budget is quoted without provider prices and expected usage.

## Hard limits

Software cannot create demand during a glut, guarantee higher prices, guarantee a buyer will collect, or replace trusted inspection, transport and payment arrangements. A marketplace recommendation becomes useful only when actual buyers and coordinators participate. No bulk scraping of private groups or unsolicited messaging is proposed. Contracts, pooled payments or escrow would expand the existing introduction-only role and need separate operational and legal design; they are outside the initial pilot.

See also [comparator research](MARKET-LINKAGE-COMPARATORS-2026-12-06.md).
