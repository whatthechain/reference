<!-- LEGAL_REVIEW(method-v1): draft entries, pending committee approval. -->
<!-- LEGAL_REVIEW(method-v1.1): the 1.1.0 entry, approved by the committee, pending counsel review. -->
<!-- LEGAL_REVIEW(method-v1.2): the 1.2.0 entry, approved by the committee, pending counsel review. -->
<!-- LEGAL_REVIEW(method-v1.3): the 1.3.0 entry, approved by the committee, pending counsel review. -->
<!-- LEGAL_REVIEW(method-v1.4): the 1.4.0 entry, approved by the committee, pending counsel review. -->
<!-- LEGAL_REVIEW(method-v1.5): the 1.5.0 entry, decided by the committee, pending counsel review. -->

# Method changelog

Every method version, with the reasoning behind it. Published version files in `versions/` are
never edited; a change is a new version.

## 1.5.0 (decided 2026-11-02, open for the remaining committee questions)

- **Publication threshold as catalogue keys (2026-11-09).** `publication: { min_rated_share: 70 }` for on-ramps
  (committee decision 2026-11-07) and `publication: { min_rated_share: 70, required_criteria: [crypto-access] }` for
  brokers (rule 25). Catalogues without the key rank as in 1.4.0.
- **On-ramps: weak partial criteria count (client decision 2026-11-08).** A criterion below its minimum rated share is
  scored, at confidence low, when every rated sub-score is 50 or lower (catalogue key `partial_low_scores_count_up_to: 50`; the assessment marks the criterion `partial: true`;
  `methodology.md`, "Missing values"). Cause: a stablecoin-only ramp ranked first because its
  control criterion (1 of 20 list assets, no published limits) was left out instead of scored low. The release check
  and the platform ranking need the rule before on-ramps are published.

Decided by the rating committee (chair) on 2026-11-02 after the exchange T2 assessment round
(`committee/minutes/2026-11-02.md`). Counsel's review (`LEGAL_REVIEW(method-v1.5)`) is still open. The committee is
going through the other method questions of that round; their answers are added here before release.

Exchanges, mobile-wallets and on-ramps catalogues (mobile wallets and on-ramps: see the sections below). For exchanges
and mobile wallets, criteria, sub-criterion ids, descriptions and weights are unchanged; the `hardware-wallets`
catalogue changes only in the anchors of three sub-criteria (section "Hardware wallets" below, added 2026-11-10), and
the rules are unchanged byte for byte.

**Why.** Under 1.3.0, trading fees were not rated whenever the research could not record which flow the app's
Buy button opens and the candidate flows fell in different fee bands (the cross-flow rule). In the T2 round that
left cost unrated for 31 of 60 exchanges, most of them order-book exchanges with a cheap book and a card or
convert flow whose fee is shown only at checkout.

**Cost.**

- _Default flow._ When the research does not record the Buy button's flow, a platform with its own order book
  open to retail customers is rated on that book: the taker fee at the entry tier under `trading-fees`, the route 1
  median half-spread under `spread`. The rationale names the other flows. A platform without an own book keeps the
  cross-flow rule.
- _Liquidity on the book in the same account_ (`liquidity-execution.depth-slippage`, client decision D10 of 2026-11-07).
  Where the platform's own order book is open to every retail customer in the same account, without a separate app or
  extra application, depth and slippage are rated on that book even when the Buy button opens another flow (for
  example an instant-buy quote); cost stays rated on the default flow, and the rationale names both flows. A book in a
  separate app is a separate product (assumption A10). Bit2Me: the Pro book, in the same app and account with a
  separate Pro balance, counts (client: A, 2026-11-07).
- _Stated maximum for onboarding_ (`usability.onboarding`, client decision D11 of 2026-11-07). Without a test, a review
  time stated with a typical value and a maximum ("usually 1 business day, up to 7") is rated on the stated maximum.
- _Provider quotes._ A fee shown before login by the payment provider's public price calculator, for a EUR 1,000 BTC
  purchase or the nearest amount it offers, counts as disclosed.
- _Typical spread._ A spread the platform publishes as typical counts as the median.
- _Subscriptions._ A subscription or plan fee is not counted in the trading fee; the rationale states it.
- _Closed to new customers._ A platform closed to new retail customers has no default buy flow: the cost
  sub-criteria are not applicable (na), and so is `usability.onboarding`.

**No crypto withdrawals.** On a platform on which crypto-assets cannot be withdrawn on-chain (customers can only
sell), or only through a manual return procedure, the absence is rated once: `control.on-chain-withdrawal` is 0 (25
for a manual return to a wallet in the customer's name), and `control.limits`, `control.waiting-times` and
`security.protection-mechanisms` are not applicable (na). Under 1.3.0 these were either 0 (limits) or not rated,
which counted the same absence up to three times or left security and control without a score.

**Withdrawal protections (`security.protection-mechanisms`).** The 25 anchor is the floor for a platform that offers a
second factor for withdrawals without documenting more: "a second factor is available for withdrawals and 50 is not
met", for example SMS or e-mail only, or a factor not shown to be required by default without a switchable allowlist or
new-address delay. Under 1.3.0, 25 required an SMS-only or off-by-default factor to be shown, so a platform offering an
authenticator without stating its default or an allowlist fitted no anchor and was not rated.

**Unnamed contracting entity (`regulatory.jurisdiction`).** Terms that do not identify the contracting entity (no legal
name, only a brand or "the Platform", or a group without the entity that serves the rated jurisdiction) are the 0
fault in themselves. Under 1.3.0 such terms fitted no anchor: 25 required an identified entity, and 0 required an
entity shown to be established abroad.

**Warnings (`regulatory.warnings`).** A current entry on a supervisor's list of websites or firms that offer
crypto-asset services to the public without authorisation (such as the AMF black lists) is the 0 case ("a current
warning says the platform serves customers there without authorisation"); a supervisor's ban on taking new customers
counts as "barred from operating" (0); a formal reprimand or order counts as a penalty even without a fine (25 for AML
or sanctions failings, 50 for other breaches). Under 1.3.0 assessors graded black-list entries by age (25) and left
reprimands without a fine unrated.

The confidence pass of 2026-11-05 added four warnings and withdrawal rules (client decisions of 2026-11-05 and
2026-11-06; `committee/minutes/2026-11-02.md`, items 27 to 31):

- _Warnings outside the covered jurisdictions._ A warning by a supervisor outside the covered jurisdictions that named
  the platform, the contracting entity or its parent within the last 36 months gives 50 and rules out 75; it never
  lowers a score that a covered warning or action decides. Clones and impostors do not count, as for every warning.
- _Group as it is today._ For actions against other group companies, the group is taken as it is on the assessment
  date: a company that joined since its action counts, one that has left does not. The incidents rule (an incident
  counts whatever the owner was at the time) is unchanged.
- _Who imposed it._ Fines, penalties and settlements count when a financial supervisor, a public prosecutor or a court
  imposed them for breaches of financial-services, AML or sanctions law; actions of other authorities (competition,
  tax or employment cases) do not count.
- _Conversion is not withdrawal (`control.on-chain-withdrawal`)._ An asset that can leave only by conversion into
  another asset, including as a pegged token on another network, counts as not withdrawable. The 25 anchor no longer
  rates a whole platform 25 because one asset leaves only by conversion.

**Incidents (`security.incidents`).** Customers count as made whole only where completed compensation is documented;
a loss in a product the platform offered under its own brand counts even where a partner ran it; an incident of the
group counts for a subsidiary on the same platform or systems; an incident of the same legal entity counts whatever its
owner was; a failed migration that leaves balances unavailable is a withdrawal suspension; an absence of crypto
withdrawals rated under `control.on-chain-withdrawal` is not counted again.

**Licence (`regulatory.licence`).** Licences for some but not all of the US states served are partial (50) unless the
others are shown to need none; a host supervisor's own list of notified firms is evidence for that host country only.
Whether a foreign platform serving Swiss or Canadian residents cross-border needs a local authorisation or
registration is a legal question for counsel (TODO(legal), research backlog L1 and L2); until answered those
sub-criteria are not rated.

**KYC scope (`privacy.kyc-scope`).** Data the law of the rated jurisdiction requires from every customer is not
counted as data beyond identity verification, and a legally recognised identification method (video identification,
a bank or national electronic ID) counts as the identity document and liveness check, as the criterion's description
("beyond what the law requires") already said.

**Non-custodial products.** Where the platform holds no customer crypto-assets, `security.custody-model` and
`security.proof-of-reserves` are not applicable, and so are `control.limits` and `control.waiting-times` for sends
the customer signs from the own wallet (the platform's delivery of purchases is still rated). The key handling belongs
to the mobile-wallet programme.

**Single cases (question 10).** Withdrawals that exist with the list coverage not established are floored at 25
(`control.on-chain-withdrawal`); review times in business days count as calendar time including a weekend
(`usability.onboarding`); undated customer terms count as partly published (`usability.transparency`, at most 25);
contradictory card fees without binding terms count at the higher figure (`fiat-access.cards`); only the platform's own
withdrawal fee counts, not a network fee it passes on (`cost.deposit-withdrawal-fees`); only a refusal the platform
itself offers counts, and a policy read in full without one counts as none (`privacy.data-use`); a controller without
seat or registration is not identified (`privacy.data-jurisdiction`); outside the euro area SEPA is not applicable where
the domestic rail is rated under local-rails, gateway-only SEPA and SEPA withdrawals without deposits are 25
(`fiat-access.sepa`); a counterparty price ladder served publicly and stated to be executable is measured like a book
(`liquidity-execution.depth-slippage`); the default flow applies to `liquidity-execution.execution-model`. Where the
terms in force are no longer served, the last archived terms are rated with confidence low and the archive date named.

**On-ramp anchors (added 2026-11-06; the on-ramp desk's draft r3, approved by the committee on 2026-11-07).** Adds
sub-criterion weights, `min_rated_weight` and five anchors to every sub-criterion of the `on-ramps` catalogue, and
methodology rules 15 to 17 (the rated flow; integrators and partners; delivery, not custody). Criterion weights for
on-ramps are unchanged. They were drafted as a method 1.6.0; because 1.5.0 is not yet released, the client decided on
2026-11-06 that they go into 1.5.0. Reasons, calibration and the first assessment round:
`business/strategy/2026-11-06_WhatTheChain-On-Ramp-Anchors-Committee-Draft_EN.md` (platform repository) and
`research/on-ramps/runs/2026-11-04/` (desks repository). Decided by the committee (chair) on 2026-11-07
(`committee/minutes/2026-11-07.md`): approved as drafted, with three wording additions: the MiCA 0 case and the missing
passport (50) under `regulatory.licence`, the search a clean `regulatory.warnings` needs, and a sentence in rule 17 for
services that require an account but deliver to the customer's address. An on-ramp is ranked only when its rated
criteria carry at least 70 % of the applicable weight ("Missing values"). Counsel's review of the licence rule is open
(`LEGAL_REVIEW(onramp-licence)`).

**Broker anchors (added 2026-11-07; the broker desk's draft r3, approved by the committee on 2026-12-04, `committee/minutes/2026-12-04.md`).** Adds the
`brokers` catalogue for securities brokers, a new category (`categories/brokers.yaml`, "Securities brokers"): eight
criteria (the six common ones, execution and crypto-asset access) with default weights (security 25, control 15, cost
20, regulatory 15, privacy 10, usability 5, execution 5, crypto-asset access 5), provisional until the sensitivity
report of the first assessment round; 30 sub-criteria with their weights, `min_rated_weight` (60, and 50 for
usability) and five anchors each; and methodology rules 18 to 25 (the rated offer; the reference order; tied agents
and white labels; cash and securities as separate layers; crypto-asset access; spread and depth; recorded, not
scored; publication). The `exchanges` category is renamed "Exchanges and crypto brokers"; its id, catalogue and
weights are unchanged. Every other catalogue is unchanged. The catalogue was approved on 2026-11-04 and changed by
the client's decisions of 2026-11-07; like the on-ramp anchors, the broker anchors go into 1.5.0 because 1.5.0 is not
yet released. `LEGAL_REVIEW(method-v1.5)`, `LEGAL_REVIEW(tradfi-instruments)`. Reasons, calibration and the first
assessment round: `business/strategy/2026-11-07_WhatTheChain-Broker-Anchors-Committee-Draft_EN.md` (platform
repository) and `research/brokers/runs/2026-11-04/` (desks repository).

**Minimum weight and `na` (all categories; methodology rule 8 and "Anchors and sub-scores").** A sub-criterion
that does not apply is recorded as `na` in `sub_scores`, apart from `null` (not rated). It leaves the mean and the
weight the minimum is measured against: a criterion is scored when the rated sub-criteria carry at least 60 % (50 %
for usability) of the weight that applies, so `ratedWeight × 100 ≥ min_rated_weight × applicableWeight`. A criterion
none of whose sub-criteria apply is not applicable. Under 1.4.0 a sub-criterion that did not apply counted as missing,
so fiat access in the euro area (local rails do not apply, 40 of 100) needed every other part rated. Needs the
scoring core and the assessment schema to accept `na` (platform change). A criterion that is not applicable is
recorded as `applicable: false` (no score, no confidence) and left out of the overall score without a gap marker
(methodology, "Missing values"); the rule applies by the assessment's method version, with no new key in the method
version file.

**Verified LEI records (all categories; methodology rule 26, added 2026-11-10).** Rule 26: an LEI record that is fully
corroborated against the official company or securities register, issued and active, and matches the named entity
counts as a read of that register (decided by the client on 2026-11-06; proposal
`business/strategy/2026-11-06_WhatTheChain-Verified-LEI-Ruling-Proposal_EN.md`). Drafted as rule 15 for 1.6.0; it goes
into 1.5.0 and is numbered 26 because rules 15 to 25 are the on-ramp and broker rules of 1.5.0.

### Mobile wallets

The client's rulings of 2026-11-02 and 2026-11-03 on the method questions of the mobile-wallet T1 round (desks
repository, `research/wallets/runs/2026-10-30-mobile-assessment/R/*.yaml`, `method_questions`; rulings in
`research/wallets/runs/2026-11-02-method-rulings/decisions.md`), in the `mobile-wallets` anchors and methodology rules
5, 10, 11, 13 and 14. Affected apps are re-scored once all rulings are in.

1. **What the app offers decides** (rule 5; `built-in-services-compliance`, `in-app-fees`). A partner counts as offered
   where the app offers it in the reference jurisdiction, as the app, its code or its help pages show; the partner's
   own exclusion counts only where the app does not offer it there either, and if that is not known, not rated.
2. **Warnings** (`built-in-services-compliance` 0). A warning counts, whatever its age, while the supervisor publishes
   it, unless the group has since been authorised in the EU/EEA for that service; a brand warning counts when the app
   names no other, authorised entity; a sister company's only if it provides a built-in service; clones never.
3. **Named providers** (`built-in-services-compliance` 25). Named means the legal entity, in the app, its terms or
   the partner's terms; a brand alone is not. An aggregator that contracts with the user is the provider; sellers it
   does not name are not named.
4. **Licences and built-in services** (`built-in-services-compliance` 75, 100). A FinCEN MSB registration alone is 50;
   state money-transmitter licences covering virtual currency, a BitLicense and supervised crypto registrations (FCA)
   count for 75. Derivatives reached from the app and custodial staking are built-in services; a protocol without an
   entity is not named; non-custodial staking is named only.
5. **The provider** (rule 13; `provider-jurisdiction`). Terms that name no entity: the store seller identifies it, at
   most 25. Several entities: the one contracting for the wallet, otherwise the weakest. No public register in the
   entity's jurisdiction: searched for and not found (25).
6. **In-app fees.** Group companies' fees are the provider's own; a reserved share of unpublished size is not found
   (25) unless the provider disclaims one; a general integrator commission counts only if stated for this provider;
   with no aggregator named, the search of the provider's pages is complete; bands at a EUR 100 reference order (fixed
   fees as a percentage); unique NFTs, governance protocol fees and the spreads of a custodial account created at
   login are named, not banded.
7. **Track record.** A published pentest the provider commissioned from a named third party is independent research
   and may also be the audit; a disclosure policy with discretionary rewards is a positive source for 75, while 100
   needs published rewards; customer-data incidents count anywhere at the provider; incidents in the same app count
   even before the rated wallet type; a flaw in the provider's own library is the app's, fixed with the app release;
   incidents without shown fund loss or data exposure are named, not scored.
8. **Audits.** An auditor's summary with finding categories is 50; a black-box pentest is at most 75, and 100 needs
   a review that included the source code; a per-version security test with a published method is the 50 case.
9. **Login and key-management wallets** (`exportability`, `key-control`, rule 10). An in-app standard-seed export for
   every default wallet counts as a standard seed for 75 and 100; in a multi-network app the default network's own
   documented mnemonic, restorable elsewhere, counts for 50; a provider enclave without in-app key export is custody.
10. **Minimum weight and `na`.** Confirmed for mobile wallets as decided for all categories (rule 8); assessments
    keep writing `null` until the scoring core supports `na`.
11. **Secure element.** A key derivable from data readable without the passcode is 25; the weakest unlock path decides
    (rule 14) and the less documented platform; 75 needs device limitation and passcode binding on the same key or
    one chain of keys; a finding unresolved at the auditor's last fix review is the 0 fault until a fix is shown.
12. **Smaller cases.** An unrecorded feature-flag state: the documented path is rated (rule 11). Error tolerance:
    showing no data counts as without decoding, the current store version's code counts as evidence, the weakest
    network decides (rule 14). An opt-out is an in-app or self-service setting, not an e-mail objection. A network
    family counts only on both Android and iOS. Address-handling 100 also needs no third-party service learning the
    addresses by default (else 75). Recovery counts only schemes the setup offers. A sending restriction with seed
    export available does not block the balance. A self-opening, postponable backup sheet without a check is a setup
    backup step, not a reminder.
13. **Track-record window for losses of user funds** (`track-record` 25, 75; open question Q4 of the 1.4.0 committee
    draft). A flaw in the app, its update channel, the provider's backend or a built-in service that caused documented
    loss of user funds counts at the 25 level within 60 months while its cause is not shown fixed (no published
    post-mortem with a fix); where the provider published the cause and a fix, 36 months apply. Other faults keep 36
    months.

### Hardware wallets

The client's score-review decisions of 2026-11-10 (desks repository,
`research/wallets/runs/2026-11-10-score-review/decisions.md`), in the `hardware-wallets` anchors and methodology rule 9.
They were drafted for 1.6.0; because 1.5.0 is not yet released, they go into 1.5.0.

1. **The floor** (rule 9). Rule 9 applies to hardware wallets as well (OneKey Classic 1S and Pro, SafePal S1 and X1:
   exportability and recovery stay 50, a standard seed whose external restore is not documented).
2. **Maker servers** (`provider-dependence` 50). A maker server that the default setup needs to unlock or sign caps the
   score at 50, unless the setup itself offers an alternative without it (Blockstream Jade and Jade Plus: the default
   PIN unlock needs Blockstream's oracle server).
3. **Device-level certificates** (`secure-element` 100). The device-level certificate must be valid; an expired
   certificate whose evaluation results are published counts as published independent attack research; a valid
   certificate for the device model counts although it covers older firmware, which the rationale names.
4. **Device-side seed export** (`exportability` 50, 75 and 100). As mobile-wallet ruling 9, a device-side export of a
   standard seed for every wallet of the default setup counts as a standard-seed backup; recovery still rates the
   schemes the setup offers (Cypherock X1: exportability 25 to 50).

The review's point on compatibility (the 100 anchor's platforms and families may be met with any software, including
the maker's; independent programs are needed at 75 only) confirms the anchor as written and changes no text.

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
