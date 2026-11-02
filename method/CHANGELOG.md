<!-- LEGAL_REVIEW(method-v1): draft entries, pending committee approval. -->
<!-- LEGAL_REVIEW(method-v1.1): the 1.1.0 entry, approved by the committee, pending counsel review. -->
<!-- LEGAL_REVIEW(method-v1.2): the 1.2.0 entry, approved by the committee, pending counsel review. -->
<!-- LEGAL_REVIEW(method-v1.3): the 1.3.0 entry, approved by the committee, pending counsel review. -->
<!-- LEGAL_REVIEW(method-v1.4): the 1.4.0 entry, approved by the committee, pending counsel review. -->

# Method changelog

Every method version, with the reasoning behind it. Published version files in `versions/` are
never edited; a change is a new version.

## 1.4.0 (approved 2026-10-29)

Approved by the rating committee on 2026-10-29 after four calibration rounds on 24 apps
(`committee/minutes/2026-10-29.md`). Counsel's review (`LEGAL_REVIEW(method-v1.4)`) is still open.

Scoring anchors and a computed criterion score for `mobile-wallets`. Criteria, sub-criterion ids,
their descriptions and the default weights are unchanged; the `hardware-wallets`, `exchanges` and
`on-ramps` catalogues and the rules are unchanged byte for byte. No mobile wallet was assessed
under 1.3.0, so no published score moves.

**Why.** Up to 1.3.0 the mobile-wallet catalogue named 19 sub-criteria but not what earns a 30 or
an 80. As for hardware wallets in 1.2.0 and exchanges in 1.3.0, the facts recorded in the evidence
now decide an anchor, and the anchors decide the score.

**Anchors.** Every mobile-wallet sub-criterion has a weight and five anchors (0, 25, 50, 75, 100);
recovery and compatibility have anchors on the criterion. Key-control 0 is custody only: a wallet
in which the user holds a key share or a signing key (two-party MPC, a key-management service) is
rated 25, and secure-element rates what the phone holds. Track-record looks back 36 months and
needs a positive source; 100 also needs a bug bounty naming the app, a handled report on record and
no incident within 60 months. In-app fees use fixed bands on the provider's own fee or spread
(above 2 %, up to 2 %, up to 1 %, none). Built-in services count a warning by any supervisor of the
EU or the EEA for EU readers, and need the licence to cover the crypto-asset service offered.
Telemetry separates advertising use and shared addresses or balances (0) from analytics (25) and
from analytics that is off until the user opts in (100). Setup is rated only from a WhatTheChain
test.

**Rules.** Rules 5, 6, 8 and 9 of 1.3.0 apply to mobile wallets too; the methodology adds three:
custodial accounts (what does not apply when the provider holds the keys), several wallet types in
one app (which one is the default), and retired wallet functions.

**Calibration.** Two independent assessors per round, research files only. Same anchor or one step
apart, where both rated: 100 %, 99 %, 100 % and 100 % in rounds 1 to 4; including decisions not
rated, 89 %, 88 %, 92 % and 94 %. 1.4.0 includes the nine wording fixes from calibration round 4,
accepted by the client on 2026-11-02 (rules 10 and 11; secure-element, multisig-support, in-app-fees,
network-connections, recovery-flow, documentation and compatibility anchors).

## 1.3.0 (approved 2026-10-21)

Approved by the rating committee on 2026-10-21 after two calibration rounds
(`committee/minutes/2026-10-21.md`). Counsel's review (`LEGAL_REVIEW(method-v1.3)`) is still open.

Scoring anchors and a computed criterion score for `exchanges`. Criteria, sub-criterion ids, their
descriptions and the default weights are unchanged; the `hardware-wallets`, `mobile-wallets` and
`on-ramps` catalogues and the rules are unchanged byte for byte. No exchange was assessed under
1.2.0, so no published score moves.

**Why.** Up to 1.2.0 the exchange catalogue named 26 sub-criteria but not what earns a 30 or an 80.
As for hardware wallets in 1.2.0, the facts recorded in the evidence now decide an anchor, and the
anchors decide the score.

**Anchors.** Every exchange sub-criterion has a weight and five anchors (0, 25, 50, 75, 100).
Cost and depth use fixed bands (fees for a EUR 1,000 purchase in the default buy flow, spread, a
EUR 1,000 fiat round trip plus one BTC withdrawal, slippage of a EUR 10,000 market buy). Brokers
without an order book are rated on the same depth bands by the size premium between a EUR 10,000
and a EUR 100 purchase (from test purchases, pre-login quotes or published all-in pricing). On-chain withdrawal counts the assets of the run's 20-asset list that can
leave the platform. Regulatory warnings count actions against the contracting entity and its
parent in full; actions against other group companies count only for the same kind of service or
for AML and sanctions, within 36 months, and cap the score at 50. Licence 100 needs prudential
supervision of the contracting entity, or its own MiCA authorisation for both a trading platform
and custody. Onboarding is rated from tests; without a test, an estimate is allowed only where the
platform states a review time.

**Rules.** The four assessment rules of 1.2.0 apply. The methodology adds five for exchanges: the
reference jurisdiction (Germany where served, otherwise the first served of GB, CH, US, CA, AU, otherwise the covered jurisdiction of the contracting entity),
pages that were not read, absolute bands, not-applicable sub-criteria, and the floor rule.

**Calibration.** Two rounds on Kraken, Bitvavo, Revolut, MEXC, Trade Republic and Binance, each by
two assessors working independently from the same evidence
(`business/strategy/2026-10-20_WhatTheChain-Exchange-Calibration-Round-1_EN.md` and `-Round-2_EN.md`
in the platform repository). Where both rated, 98 % and 99 % of decisions were the same anchor or
one step apart; the wording was revised after each round for results both assessors reached but a
reader would find wrong.

**Not in this version.** The ranking threshold the committee decided on 2026-10-14 (decision 6:
rank a product only when its rated criteria carry at least 80 of 100 weight) needs a change of the
scoring core and follows in a later version. A sub-criterion marked not applicable is recorded as
not rated (`null`) until the scoring core can exclude its weight from `min_rated_weight`.

## 1.2.0 (approved 2026-10-14)

Approved by the rating committee on 2026-10-14 after the calibration pilot
(`committee/minutes/2026-10-14.md`). Counsel's review (`LEGAL_REVIEW(method-v1.2)`) is still open.

Scoring anchors and a computed criterion score for `hardware-wallets`. Criteria, sub-criterion ids,
their descriptions and the default weights are unchanged; the `mobile-wallets`, `exchanges` and
`on-ramps` catalogues are unchanged byte for byte. No product was assessed under 1.1.0, so no
published score moves.

**Why.** Up to 1.1.0 the catalogue said what a criterion measures but not what earns a 30 or an 80.
The arithmetic from criterion scores to the overall score was reproducible; the criterion scores
themselves were the assessor's judgement. A second assessor had nothing to check a score against,
and a maker who disputed a score could only be told what the assessor thought. Anchors close that
gap: the facts recorded in the evidence decide the anchor, and the anchors decide the score.

**Anchors.** Every hardware-wallet sub-criterion has five anchors (0, 25, 50, 75, 100), each
described by facts the evidence records (a certificate level, a published audit, a price band, a
documented restore in another maker's wallet). A sub-score is one of its anchors. Recovery and
compatibility have no sub-criteria and carry five anchors on the criterion itself; their score is
one of them. Four assessment rules (methodology, "Anchors and sub-scores") decide the anchor: a
fault named in an anchor caps the score at that anchor; the default configuration with the maker's
software is rated; "not found" needs a recorded search, otherwise the sub-criterion is not rated;
and the absence of incidents counts only with a positive source.

**Calibration.** The anchors were tried on five hardware wallets of different design (Trezor Safe 7,
Ledger Nano Gen5, Coldcard Q, Tangem, Arculus) by two assessors working independently from the
same evidence (`business/strategy/2026-10-14_WhatTheChain-Hardware-Calibration-Pilot_EN.md` in the
platform repository). Their disagreements and notes led to the four rules and to anchor wording
for screenless cards, devices without companion software, price conversion, track-record time
windows and the line between chip certification and audits.

**Weighted mean.** The criterion score is computed, not chosen (`aggregation: weighted_mean`):

```
criterion = round_half_even( Σ(wᵢ · sᵢ) / Σwᵢ )     over the rated sub-criteria
```

with the sub-criterion weights below (they sum to 100 per criterion). A sub-criterion that cannot be
rated yet (no test, no source) is `null` and drops out of the mean, as missing criteria drop out of
the overall score. The criterion is scored only when the rated sub-criteria carry at least
`min_rated_weight`; below that it is `null` (not rated). While any sub-criterion is `null`, the
criterion's confidence cannot be `high`. The release validator checks all of this, so a score that
does not follow from its sub-scores cannot be released.

| Criterion  | Sub-criterion weights                                                              | Min. rated |
| ---------- | ---------------------------------------------------------------------------------- | ---------: |
| security   | secure-element 25, open-source 25, audits 15, track-record 25, multisig-support 10 |         60 |
| control    | key-control 40, exportability 35, provider-dependence 25                           |         60 |
| cost       | device-price 60, in-app-fees 40                                                    |         60 |
| regulatory | manufacturer-jurisdiction 40, built-in-services-compliance 60                      |         60 |
| privacy    | telemetry 40, address-handling 30, network-connections 30                          |         60 |
| usability  | setup 30, error-tolerance 35, recovery-flow 20, documentation 15                   |         50 |

Reasoning:

- Security: key storage, source transparency and the track record carry 25 each, because each
  alone can decide whether keys stay safe; audits (15) are a point-in-time check that the other
  three partly reflect, and multisig (10) is used by a minority of readers.
- Control: who generates and holds the keys (40) decides custody; a standard backup that restores
  elsewhere (35) is what makes the user independent of the maker; server dependence (25) matters
  mostly for continued use, not for access to the funds.
- Cost: the device price (60) is paid by every buyer; in-app fees (40) only by those who use the
  built-in services.
- Regulatory: built-in services move readers' money through third parties, so their licences (60)
  weigh more than the maker's seat (40).
- Privacy: telemetry (40) is the most common leak and the easiest to observe; address handling and
  network connections (30 each) describe what a server can learn.
- Usability: `min_rated_weight` is 50, not 60, because setup and recovery flow can only be rated
  from a test; error tolerance and documentation (50 together) are documented facts, so a product
  without a test is still scored, with a confidence below high.

**Bands and lines.** The price bands (EUR 80, 150, 250 and 400, Germany, VAT included) follow the
spread of official shop prices in the October 2026 research run. The jurisdiction anchors use the
EU, the EEA and Switzerland because they are the readers' markets (DE, AT, CH, ES), where a buyer
can enforce consumer law against an established seller; they say nothing about the quality of
other legal systems. A device that supports one network family by design reaches at most 75 for
compatibility, because the criterion measures breadth; the rationale says when that is a design
choice.

**Schema.** `sub_criteria` may carry `aggregation`, `min_rated_weight` and, per item, `weight` and
`anchors`; a criterion without sub-criteria may carry `anchors`. Version files without these fields
keep their meaning (assessor judgement).

**Rules.** Unchanged from 1.1.0.

## 1.1.0 (approved 2026-10-14, superseded by 1.2.0 before release)

Approved by the rating committee on 2026-10-14 (`committee/minutes/2026-10-14.md`). It was never
tagged: 1.2.0 supersedes it before the first release, and a `method-v` tag must name the highest
version. Counsel's review (`LEGAL_REVIEW(method-v1.1)`) is still open.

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
