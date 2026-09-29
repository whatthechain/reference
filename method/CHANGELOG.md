<!-- LEGAL_REVIEW(method-v1): draft entries, pending committee approval. -->
<!-- LEGAL_REVIEW(method-v1.1): the 1.1.0 entry, pending committee approval and counsel review. -->

# Method changelog

Every method version, with the reasoning behind it. Published version files in `versions/` are
never edited; a change is a new version.

## 1.1.0 (draft, pending committee approval)

New categories: `exchanges` (exchanges and brokers) and `on-ramps`. The wallet catalogues
(`hardware-wallets`, `mobile-wallets`) are unchanged, criterion for criterion and weight for
weight, so no wallet score, overall or ranking moves with this version (the sensitivity report
shows no movement for them).

**Criteria.** Eight criteria from the "Exchanges, brokers, on-ramps" column of the concept paper's
criteria catalogue (§8.1). The six common criteria keep the ids they have for wallets (security,
control, cost, regulatory, privacy, usability), so a reader who has learned the wallet catalogue
can read these ones; what counts as evidence is what changes:

- security: custody model, proof of reserves, incidents, protection mechanisms;
- control: on-chain withdrawal (on-chain delivery for on-ramps), limits, waiting times, freeze
  policy;
- cost: trading fees, deposit and withdrawal fees, hidden spread;
- regulatory: licence or registration (for the EU, the ESMA MiCA register), supervisory warnings,
  jurisdiction;
- privacy: scope of KYC, data use, data jurisdiction;
- usability: onboarding, interface, support quality, transparency.

The category-specific criteria are `liquidity-execution` (depth, slippage and the execution model;
for on-ramps, quote reliability and order size) and `fiat-access` (SEPA, cards, local rails). Both
categories share all eight criterion ids, so an exchange and an on-ramp that sell the same thing
can be read against the same logic.

**The register is evidence, not a rating.** The ESMA MiCA register (interim register of
crypto-asset service providers) is one source for the regulatory criterion, next to national
registers and supervisory warnings. A register entry does not by itself set a score, and the
availability of a product in a country is shown separately from the rating and never changes it.

**Default weights (draft, for committee confirmation).**

| Category  | Security | Control | Cost | Regulatory | Privacy | Usability | Liquidity | Fiat access |
| --------- | -------: | ------: | ---: | ---------: | ------: | --------: | --------: | ----------: |
| exchanges |       25 |      20 |   15 |         15 |      10 |         5 |         5 |           5 |
| on-ramps  |       20 |      15 |   20 |         15 |      10 |         5 |         5 |          10 |

Reasoning:

- Security and control carry the largest share for exchanges, for the same reason as for wallets:
  a platform that holds customer assets can lose them (hacks, insolvencies) or stop their
  withdrawal, and these are the failures with the largest and least reversible consequences.
- Cost and regulatory status weigh more than for wallets (15 each). Fees and spreads are paid on
  every purchase and sale, and for a custodial service the licence decides which protections and
  supervisory duties apply; for wallets both are secondary to the device itself.
- On-ramps hold customer assets briefly or not at all, so security and control weigh 5 less each
  than for exchanges; cost (20) and fiat access (10) weigh more, because paying in a national
  currency at a known total price is what an on-ramp is used for.
- Privacy weighs 10, less than for wallets (15), because identity checks are required by law for
  every regulated service; the criterion measures what goes beyond that requirement.
- Usability and liquidity weigh 5 each: part of what they cover is measured elsewhere (the
  hidden spread under cost, waiting times under control), and order book depth rarely limits the
  order sizes of newcomers, the readers the platform addresses first.

The sensitivity report (`pnpm sensitivity`) shows, on the fixtures, how far each of these weights
must move before the top rank changes.

**Categories.** `categories/*.yaml` may now carry `information_only: true` (default false): such a
category is rated and shown, but never with an availability block, access routes or commercial
decorations (architecture risk 7, concept question 8). The flag is a presentation rule, not a
scoring rule: it changes no score, weight or ranking. Neither new category sets it.

**Rules.** Unchanged from 1.0.0.

## 1.0.0 (draft, pending committee approval)

First method version. Categories: `hardware-wallets` and `mobile-wallets`.

**Criteria.** Eight criteria from the wallet column of the concept paper's criteria catalogue
(§8.1): security, control, cost, regulatory, privacy, usability, recovery and compatibility. The six
common criteria keep the same ids in every future catalogue, so a reader who has learned one
category can read the next; recovery and compatibility are the wallet-specific criteria. Hardware
and mobile wallets share the criterion ids and differ in the description of evidence (for example,
a secure element on a device against the phone's hardware-backed keystore, and the custody model of
mobile apps under control). Sub-criteria record the components the concept paper names; they are
documentation for assessors and are not read by the scoring.

**Default weights.** Security 25, control 20, cost 10, regulatory 10, privacy 15, usability 10,
recovery 5, compatibility 5, the example in the architecture document. Security and control carry
the largest share because loss of keys and loss of control over the assets are the failures with
the largest and least reversible consequences for a wallet user; privacy follows as the property
readers can least verify themselves. Recovery and compatibility are partly covered by usability
and control, so they carry the smallest share. The committee must confirm these weights before
release. The concept paper's illustrative scorecard (Appendix A) was computed with a different
weighting; it lives in `fixtures/` with the weights of ADR-038 and is not a release.

**Rules.**

- `half_even`: round half to even, so .5 results do not drift upwards across many products.
- `product_id_ascii`: equal overall scores are ordered by product id, the same in every language.
- `ranked_with_gap`: a product with a weighted criterion that is not rated stays ranked with a
  visible gap marker, rather than disappearing from the list; missing values are never counted
  as 0.
- `lowest_weighted`: the overall confidence is the lowest label among weighted, rated criteria, so
  the overall value never claims more certainty than its weakest weighted input.
