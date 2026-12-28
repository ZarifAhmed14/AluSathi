# Pricing experiments

Keep farmer listing, advice, comparison and records free. No payment features implemented. All prices below are proposed tests.

|Route|Who and why|Requirement and reason it may fail|
|---|---|---|
|Primary buyer subscription, ৳1,500/month|Repeat wholesalers and retailers want fewer calls and repeat monitoring.|Test saved search alerts and comparable sourcing reports as a proposed package. Needs reliable inventory and support. Seasonal buyers may pause.|
|Secondary institutional plan, ৳15,000/month per organization|Processors, retail chains, storage operators and procurement teams may value auditable consolidated orders.|Needs roles, export, quality checks and procurement approval. Long sales cycles and integration costs. Replaces individual plan.|
|Optional 1% service|Buyer requests reconciliation on confirmed completed value.|Requires independent completion, refunds, consent and legal review. Off-platform sales are hard to verify. Never charge a listing or uncollected balance.|
|Net ৳200 logistics referral|Carrier pays only for a completed attributable trip.|Need delivery receipts, deduplication and disclosure. Carrier incentives may bias routing.|
|৳500 premium discovery|Buyer commissions a separate verified supplier search.|Require explicit scope, delivery and verification cost. Cannot sell supplier rank or resell included work.|

At ৳25,000 per order and the configured 1.5 monthly purchases a buyer needs 4% (one purchase 6%, five 1.2%, ten 0.6%) savings to cover ৳1,500, before training time. Verify against comparable landed cost. Recurring plans avoid attributing every offline transfer. Institutional revenue concentration and renewal risk justify testing that plan second even though the base case relies heavily on it. Never use payment status in farmer ranking. Separate commercial records from eligibility and require a blinded ranking comparison before any pilot.

## Projection dictionary v1
Functional prototype and research preparation only (R1). Discovery needs consented buyer interviews, pilots need observed transactions, recurring adoption needs renewals. None verified.
Existing fields unchanged. In model.json b and i mean ordinary and institutional monthly cohorts. gp and per are monthly gross and contribution per payer. See [definitions](unit-economics.md) for flows. downside maps stress names to annual base variants. Inputs multiply named rates except delay (months). Charge leads at intake even if still pending at horizon. Release each cohort once after delay, cap conversions by vacant slots and bill average active contracts. Churn applies only to opening contracts. No advance billing. Profit and cumulative funding shortfall in BDT, institutionShare is fraction of revenue, runway is remaining months at trailing annual burn (null without burn). affordability.percent is price divided by completed order spend times 100, unavailable without spend. Missing downside in older inputs requires copying the downside block from assumptions.json and regenerating.
