<!--
LEGAL_REVIEW(method-v1): draft, pending committee approval and counsel review (advice boundary,
concept paper §15). Items marked "to be set by the committee" are open.
LEGAL_REVIEW(method-v1.1): the exchange and on-ramp criteria, their default weights and the use of
the MiCA register as evidence, approved by the committee, pending counsel review.
LEGAL_REVIEW(method-v1.2): the hardware-wallet anchors, approved by the committee, pending
counsel review.
-->

# WhatTheChain Rating methodology

Method version: **1.2.0 (approved 2026-10-14, not yet released)**. The machine-readable catalogue is
[`versions/1.2.0.yaml`](versions/1.2.0.yaml); changes and their reasoning are in
[`CHANGELOG.md`](CHANGELOG.md).

WhatTheChain rates products, not people. A rating describes measurable, documented properties of a
product against published criteria. It does not say which product a particular reader ought to
choose: the reader sets the weighting, and the list shows how products rank under it.

## What is rated

Products are grouped into categories (in version 1.1.0: hardware wallets, mobile wallets, exchanges
and brokers, and on-ramps). Each category has a criteria catalogue. Every catalogue shares six
common criteria, so the same logic applies across categories, and adds two criteria specific to
its kind of product.

### Wallets

Hardware and mobile wallets share eight criteria:

| Criterion               | What it measures                                                       |
| ----------------------- | ---------------------------------------------------------------------- |
| Security                | Protection of keys and funds against extraction, tampering and faults  |
| Control and sovereignty | Who holds ultimate power over the assets: the user, a provider, others |
| Cost                    | Device or subscription prices and in-app fees                          |
| Regulatory status       | Jurisdiction of the maker and licence status of built-in services      |
| Privacy and data        | What the product reveals about its user                                |
| Usability and support   | Setup, error tolerance, recovery flow and documentation                |
| Recovery options        | Ways to restore access after loss or failure                           |
| Compatibility           | Supported assets, networks and software                                |

### Exchanges, crypto brokers and on-ramps

Exchanges and crypto brokers (platforms with an account where customers buy, sell and hold assets) and
on-ramps (services that convert a national currency into crypto assets, or back) share eight
criteria:

| Criterion               | What it measures                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Security                | Custody model, proof of reserves, incidents and protection mechanisms              |
| Control and sovereignty | On-chain withdrawal or delivery, limits, waiting times and freeze policy           |
| Cost                    | Trading fees, deposit and withdrawal fees, and the hidden spread                   |
| Regulatory status       | Licence or registration (for the EU, the MiCA register), warnings and jurisdiction |
| Privacy and data        | Scope of identity checks (KYC), data use and data jurisdiction                     |
| Usability and support   | Onboarding, interface, support quality and transparency                            |
| Liquidity and execution | Depth, slippage and how orders are executed                                        |
| Fiat access             | Payment rails for the national currency: SEPA, cards and local rails               |

The ESMA MiCA register is evidence for the regulatory criterion, next to national registers and
supervisory warnings. It is not a rating: a register entry does not set a score by itself. Whether
a product may serve a given country is shown next to the rating as availability, with the register
reference and date, and never changes a score or the order of a list.

### Securities brokers

Securities brokers (securities accounts in which retail customers buy, sell and hold securities,
including exchange-traded products on crypto-assets, through an investment firm or bank that
executes their orders and keeps the securities in custody for them) share eight criteria:

| Criterion               | What it measures                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Security                | Custody of the securities, protection of uninvested cash, investor compensation, securities lending, incidents and account protection |
| Control and sovereignty | Transfer of securities to another custodian, cash transfers on the domestic rail, and the freeze and termination policy               |
| Cost                    | Order fees, the spread, account and custody fees, currency conversion and savings-plan fees                                           |
| Regulatory status       | Authorisation of each entity the customer terms name, supervisory warnings and jurisdiction                                           |
| Privacy and data        | Scope of identity and appropriateness checks, data use and data jurisdiction                                                          |
| Usability and support   | Onboarding, the order ticket, support quality and transparency                                                                        |
| Execution               | Venues and order routing, depth, order types and trading hours                                                                        |
| Crypto-asset access     | The crypto-assets available as exchange-traded products, savings-plan eligibility and the information shown                           |

Cash and securities are rated as separate layers (rule 21). A broker rating counts which
exchange-traded products on crypto-assets are offered and never assesses a product, its issuer or
its terms (rule 22); broker and exchange scores are never shown in one ranking (rule 24).

The catalogue lists, for each criterion, what counts as evidence. Some criteria also list
sub-criteria. They document how an assessor arrives at the criterion score; the published value is
the criterion score. For hardware wallets, mobile wallets, exchanges, on-ramps and securities brokers the catalogue also fixes how the sub-criteria combine
(see "Anchors and sub-scores").

## Scale

Every criterion score is a whole number from 0 to 100. The overall score is also a whole number
from 0 to 100. Finer numbers would suggest a precision that qualitative criteria cannot deliver.

## Anchors and sub-scores

For hardware wallets, mobile wallets, exchanges, on-ramps and securities brokers, every sub-criterion has five **anchors**: the scores 0, 25, 50, 75 and 100,
each described by facts the evidence records, for example a certificate level, a published audit
or a documented restore in another maker's wallet. Recovery and compatibility have no
sub-criteria; their anchors apply to the criterion itself. Four rules decide the anchor:

1. **Faults cap.** The lower anchors name faults (a published attack, a missing backup check). If
   the evidence shows a fault named in an anchor, the score is at most that anchor; if it shows
   several, the lowest of them. Otherwise the score is the highest anchor whose conditions the
   evidence meets in full, where every condition of an anchor must hold and "as for 75, and …"
   includes all conditions of 75.
2. **The default configuration is rated.** The rating describes the product as a newcomer gets it
   from the maker's own setup, with the maker's companion software. Better optional modes are named
   in the rationale, not scored. A product without companion software is rated with the
   coordinator its setup guide names first. Recovery is the exception: it measures the ways to
   restore access, so every backup scheme the maker's software offers at setup counts.
3. **Not found is not the same as not checked.** An anchor that rests on something not being found
   (no audit, no register entry) needs the research to have searched for it, with the places
   recorded. If it was not checked, the sub-criterion is not rated.
4. **No record is not a clean record.** An anchor that rewards the absence of incidents needs a
   positive source, for example the maker's security advisories, a bug-bounty programme or
   independent research on the device.

For exchanges, brokers and other platforms in the `exchanges` catalogue, five further rules apply:

5. **One offer is rated.** The rating describes the offer to a consumer resident in Germany where
   the platform serves Germany; otherwise the first of Great Britain, Switzerland, the United
   States, Canada and Australia that it serves; otherwise the covered jurisdiction in which the
   contracting entity is established, or, if it serves none of these, the covered jurisdiction it
   serves with the most customers by its own statement. The rating names the jurisdiction it
   describes, and the rationale names material differences elsewhere.
6. **Not read is not "not found".** A page the research could not open (for example behind a bot
   check) is not read. A sub-criterion that depends on it is not rated, rather than rated as absent.
7. **Bands are absolute.** Cost, depth and limit bands are fixed numbers in the catalogue, not
   relative to the other platforms, so a later run cannot move a score without a new method version.
8. **Not applicable.** Where an anchor says a sub-criterion does not apply (SEPA outside the SEPA
   area, local rails in the euro area), it is recorded as `na` and drops out of the mean and out of the
   weight the minimum is measured against: the criterion is scored when the rated sub-criteria carry at
   least the minimum share of the weight that applies. When no sub-criterion of a criterion applies,
   the criterion is not applicable (from method 1.5.0).
9. **The floor.** When an anchor is met in full and the facts that would decide the next level up
   are missing (the page was silent, was not read, or the fact needs a test), the anchor that is met
   is the score; if those facts were not read or not tested, the criterion's confidence is at most
   low. A fault caps the score only when it is shown; when a lower fault depends on a page that was
   not read, the sub-criterion is not rated.

For hardware wallets, rule 9 applies as well (from method 1.5.0). For mobile wallets, rules 5, 6, 8
and 9 apply as well; for an app, a country is served where the app
is offered in that country's app stores. What the app offers decides: a built-in service or partner
counts as offered where the app offers it to a user in the reference jurisdiction, as the app, its
code or its help pages show. A partner's own exclusion of that jurisdiction counts only where the app
also does not offer the partner there; where it is not known whether the app hides it, the
sub-criterion is not rated (rule 6). Five further rules apply to mobile wallets:

10. **Custodial accounts.** A wallet is custodial when, in the default configuration, the provider
    (or a custodian or a provider-operated enclave acting for it) holds all the keys or shares, or
    can sign without the user (key-control 0). A wallet in which the user holds a share or a signing
    key (two-party MPC, a key-management service authorised from the phone whose keys the user can
    export in the app) is not custodial; this
    rule does not apply to it and every sub-criterion is rated. For a custodial wallet only:
    1. `secure-element` and `multisig-support` do not apply (rule 8);
    2. `recovery-flow` does not apply when the user holds no backup;
    3. `key-control`, `exportability`, `provider-dependence`, `address-handling` and `recovery` are
       rated at their anchors, whose lowest bands name custody;
    4. `telemetry` and `network-connections` are rated as for any app;
    5. `built-in-services-compliance` includes the provider's own authorisation for custody.
11. **Several wallet types in one app.** The default configuration (rule 2) is the wallet type a new
    user gets by following the first-run setup's path to create a new wallet: the highlighted
    option, otherwise the first one listed, including options on a sheet that opens from "Create a
    new wallet". An option the app itself marks as its preferred choice counts as highlighted. If the research did not
    record the first-run screen, the provider's help-centre guide to setting up a new wallet
    decides. An option that needs a separate device (a hardware wallet, card or ring, whether the
    provider's or another's) is skipped; the first option that works with the phone alone decides.
    Where the provider switches the setup remotely (a feature flag), the variant recorded by the
    research on its date decides, and the other is named in the rationale; if the research did not
    record the variant, the path documented in the code or the help centre is rated and the flag is
    named. Where setup asks for a
    network or currency, the first one listed decides which network features (for example a
    Lightning balance) belong to the default wallet; where several networks are chosen together, all
    of them belong to it. If setup creates a custodial account and a self-custody wallet together,
    both are described: the self-custody wallet is rated and the custodial account is named in the
    rationale. Recovery counts every backup scheme the setup offers for the default wallet; schemes
    of other wallet types are named in the rationale.
12. **Retired wallet functions.** An app whose wallet functions the provider has retired everywhere
    (no sending or receiving any more) is not assessed; its research stays as a record. An app that
    limits sending or receiving in the reference jurisdiction (for example to named partners) is
    assessed, and the limit is named under provider-dependence.
13. **The provider.** The entity behind the app is the one named in the terms that govern the app.
    Where they name none, the seller shown in the App Store or Google Play identifies it, and
    `provider-jurisdiction` is at most 25. Where they name several, the entity that contracts with the
    user for the wallet (the account holder or custodian, as the terms state) is rated; if the terms
    do not say, the weakest named entity.
14. **The weakest path decides.** Where the default setup has several unlock paths, the weakest
    decides `secure-element`; where the default wallet has several networks, the weakest decides
    `error-tolerance`.

For on-ramps (services that convert a national currency into crypto-assets, or back, in the `on-ramps` catalogue), rules 5, 6, 7, 8
and 9 apply as well. Three further rules apply to on-ramps:

15. **The rated flow.** The rated jurisdiction follows rule 5. Where the evidence on whether the service serves a jurisdiction
    conflicts, the dated customer terms decide over undated pages. The rated flow is the service's own checkout for consumers (its
    website or app) where it offers one in the rated jurisdiction; otherwise its checkout as embedded in an integrating app. The
    rated payment method is bank transfer (SEPA, or the domestic rail of the rated jurisdiction) where the rated flow offers it,
    otherwise card; `fiat-access.cards` rates the card route, and `liquidity-execution.quote-reliability` the instant payment
    method (card where offered). The reference purchase is EUR 1,000 of BTC (or the equivalent in the rated jurisdiction's
    currency, converted at the assessment date); the rationale names the flow and the payment method.
16. **Integrators and partners.** A partner fee that the integrating app adds is not the service's fee; the rationale names it
    and its published range. The entity that delivers the crypto-assets, and the payment partner, count where the terms or the
    checkout name them: for the licence, for incidents that affected the service's customers, and for warnings as the anchors
    say. Support or disputes that the terms leave to the integrating app are not the service's support.
17. **Delivery, not custody.** A service that sends purchased crypto-assets directly to the customer's address and keeps no
    crypto balance is rated on delivery: `security.custody-model` at its 75 or 100 anchor, and `security.proof-of-reserves`
    not applicable (rule 8). A service that credits purchases to an account first is rated at the custody-model anchors for a
    held balance, and its transfers out are protected and limited as the anchors for account-based services say. A safeguarded fiat or e-money balance does not make proof of reserves applicable. A service that requires an account but sends the purchase to the customer's address by default is rated on delivery; the account is named in the rationale.

For securities brokers (securities accounts in the `brokers` catalogue), rules 5, 6, 7, 8 and 9 apply as well, with rule 5 as rule
18 changes it. Rule 9 applies to every broker sub-criterion: an anchor whose conditions are met in full stands when the facts that
would decide the next rung up were not read or not tested, with confidence at most low; the sub-criterion is not rated only when a
lower fault depends on a page that was not read. Eight further rules apply to securities brokers:

18. **The rated offer.** The rating describes the offer to a consumer resident in the first of Germany, Great Britain,
    Switzerland, the United States, Canada and Australia that the broker serves and in which access to crypto-asset ETPs is shown;
    after these six, the other covered jurisdictions the broker serves in which access is shown, in the order of rule 5 (the seat
    of the contracting entity, then the most customers by the broker's own statement). Access is shown when the broker's own
    public pages, its instrument search or a WhatTheChain account read show at least one ETP, ETN or ETF on a crypto-asset that a
    retail client resident there can buy; an access gate does not prevent it (rule 24), and an issuer's list of where its products
    can be bought is discovery only. If access is shown in no covered jurisdiction that the broker serves, the rated jurisdiction
    follows rule 5, crypto-access is not rated, and the product is marked as not fully rated (whether it is ranked follows rule
    25); the rationale names any jurisdiction where access is shown. Where the evidence on whether the broker serves a
    jurisdiction conflicts, the dated customer terms decide over undated pages.
19. **The reference order.** Cost is rated on fixed amounts, converted into the rated jurisdiction's currency at the ECB reference
    rate on the assessment date: buy orders of EUR 1,000 and EUR 10,000 of the run's reference instrument (the BTC ETP of the
    run's fixture, a measurement device that is never shown as a choice); a reference holding of EUR 10,000 in it for one year,
    with one deposit and one payout of EUR 1,000 by the domestic rail; a reference transfer of three positions; a savings-plan
    execution of EUR 100; and a cash balance of EUR 10,000. The rated route is the venue or counterparty that the order ticket
    presets for a new retail client; where the research did not record a preset or there is none, the cheapest venue offered for
    the reference order (an over-the-counter route with an issuer or market maker that the ticket offers counts as a venue). The
    fee is the standard fee: the fee schedule's row for the reference instrument's product type on the rated route, for a new
    retail client at the entry tier of the default tariff. An order-fee waiver or reduction tied to a named issuer's products,
    promotions, new-client campaigns, waivers with an end date, free orders per period and turnover tiers above the entry tier are
    set aside and named in the rationale; where the price class is chosen or depends on the amount held, the class a new client
    gets without choosing, at the reference holding, applies. A surcharge per order that the fee schedule states is part of the
    order fee, also when the schedule calls it a spread surcharge. A plan or subscription that the default tariff needs to buy or
    hold the reference instrument is part of the default tariff, and its fee counts under `cost.account-fees`, not in the order
    fee. Where the broker does not offer the reference instrument, the row for the same product type applies; no product is chosen
    for its price.
20. **Tied agents and white labels.** The customer terms decide whose licence and custody count. For a tied agent, the liability
    umbrella's authorisation counts under `regulatory.licence` (at most 75, because the agent itself is not a prudentially
    supervised institution), and actions against the umbrella count under `regulatory.warnings` like actions against the
    contracting entity's parent. Where a brand runs on another firm's licence or custody (a white label), each service is rated
    with the entity the terms name for it: the contracting entity for licence, jurisdiction and privacy, the custodian for
    `custody-chain` and, for the cash it holds, `cash-protection`, and the scheme member for `investor-compensation`. An incident
    of the custodian or partner counts where it affected the brand's clients, and an action against the custodian counts under
    `warnings` capped at 50. A venue operator's own retail brand (a venue-broker) is rated like any broker; its link to the venue
    is rated under `execution.venues-routing`.
21. **Cash and securities are separate layers.** Uninvested cash is rated under `security.cash-protection`; securities under
    `security.custody-chain` and `security.investor-compensation`. No anchor, rationale or page adds the limits of the two layers
    or gives one figure for both: each limit is named with its scheme and the layer it covers. Cash swept into money-market fund
    units by default is rated as cash outside deposit cover; the units are securities, and the deposit guarantee does not apply to
    them.
22. **Crypto-asset access.** For a broker in the category, `crypto-access` is never not applicable: a broker that states that it
    offers no crypto-asset ETP in any covered jurisdiction is out of the category (census `no-crypto-access`), not rated with
    `na`. The criterion is not rated where rule 18 says so, and a sub-criterion is not rated where its facts are only in the app
    or on a page that was not read (rule 6); where access is shown but the number of underlyings is not established,
    `underlying-coverage` is 25 (rule 9). The anchors count underlyings of the run's 20-asset list (products that track one asset
    alone), savings-plan eligibility and the information shown; the number of products per underlying is recorded and not scored.
    No anchor, rationale or page compares, ranks or assesses an ETP, its issuer, its costs, its collateral, its tracking or its
    terms. A direct crypto-asset offer of the same brand earns nothing here; it is rated in the exchange programme and
    cross-referenced.
23. **Spread and depth.** The spread is the half-spread or markup against the instrument's own mid that a EUR 1,000 buy on the
    rated route pays on the quote of the market maker or venue (never a surcharge the fee schedule states, which is an order fee,
    rule 19); depth is the effective cost of a EUR 10,000 buy minus that of a EUR 100 buy on the rated route, with the commission
    and fixed fees left out. They are measured from: the venue-quote measurement of the rated route's venue (route 1, on venues
    whose terms allow the capture); the broker's own quotes before login at the reference sizes in the same slot (route 2);
    WhatTheChain test orders; for the spread, a figure the broker publishes for the quote spread of its market maker or venue (a
    typical spread, or the spread in its ex-ante cost information for the reference order; a typical figure counts as the median
    and a range at its midpoint); for depth, published pricing that fixes the all-in cost at both sizes, or quotes of a market
    maker that states they are executable for the size shown. Where the broker does not offer the reference instrument, the spread
    is measured on the largest crypto-asset ETP by assets under management on the same underlying that the broker offers on the
    rated route (from the issuers' dated figures), and the choice is recorded; it is a measurement device, not a judgement of the
    product. A measurement on a venue that is not the rated route's venue does not count for the broker. The premium or discount
    of an instrument against its underlying is never a broker measurement; it appears only in the report's per-venue summary.
    Without one of these sources the sub-criterion is not rated (`null`, never `na`).
24. **Recorded, not scored.** In-kind redemption and access gates (appropriateness tests, product-governance target markets, plans
    or advisers a product requires, residence rules, exclusions from tax wrappers) are recorded with the product's facts and named
    in the rationale; they never raise or lower a score. Warnings and incidents that concern clones or firms that impersonate a
    broker never count against the genuine firm. Broker scores and exchange scores are never shown in one ranking or list, and the
    category states what a broker rating does not cover: the ongoing cost of a product, the issuer and collateral risk of a
    product, and its tracking and premium or discount to the underlying.
25. **Publication.** A broker is ranked only when crypto-asset access is rated and the criteria with a score carry at least 70 %
    of the weight of the criteria that apply to it under the weighting in use (criteria that are not applicable leave that
    weight). The other brokers are listed below the ranking as "not fully rated yet", with their rated criteria shown and no
    overall position. For brokers this rule replaces `ranked_with_gap` below that threshold; above it, a criterion without a score
    keeps its gap marker.

For every category, one further rule applies (from method 1.5.0):

26. **Verified LEI records.** Where an anchor needs an entity verified in an official register (the provider, the maker,
    the contracting entity, or the provider of a built-in service), a record in the Global LEI System counts as a read of
    that register when all of the following hold: (a) its corroboration level is "fully corroborated"; (b) its
    registration authority is the official company register or the securities regulator's register of the entity's
    jurisdiction, as named in GLEIF's list of registration authorities; (c) the LEI's registration status is "issued"
    (not lapsed, retired or annulled) and the entity status is "active"; (d) its legal name and jurisdiction match the
    entity the terms name, or the store seller under rule 13. The record is cited with its registration authority and
    number. A record that does not meet (a) to (d), including a partially corroborated or entity-supplied record, is
    named in the rationale as a pointer and verifies nothing. A verified LEI record verifies the entity's existence and
    jurisdiction only: it is not a licence and not proof of good standing beyond its entity status.

The rationale names the facts that decided each anchor.

The criterion score is then computed, not chosen. It is the weighted mean of the rated sub-scores,
with the sub-criterion weights the catalogue publishes:

```
criterion = round_half_even( Σ(wᵢ · sᵢ) / Σwᵢ )     over the rated sub-criteria
```

A sub-criterion that cannot be rated yet, for example because it needs a test that has not taken
place, is not rated and drops out of the mean. The criterion is scored only when the rated
sub-criteria carry at least the catalogue's minimum share (60 %, or 50 % for usability) of the weight
of the sub-criteria that apply; sub-criteria that do not apply (`na`, rule 8) leave both the mean and
that weight, and a criterion none of whose sub-criteria apply is not applicable. Otherwise it is not
rated. While a sub-criterion is not rated, the criterion's confidence is at
most medium. Anyone can recompute a criterion score from the published sub-scores with a
calculator, and the release check refuses a score that does not follow from them.

## Evidence and rationale

Every criterion score has a written rationale and cites evidence items. Each evidence item is a
fact with its source and retrieval date: maker documentation, official registers, audit reports,
release notes, or a test by WhatTheChain. Where WhatTheChain has not tested something, the
rationale says so.

## Confidence labels

Every criterion score carries a confidence label that states how well the value is supported by
sources. The assessor assigns it, and the committee reviews it with the score:

| Label        | Assigned when                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **high**     | The value rests on primary sources checked at the assessment date and is confirmed by a WhatTheChain test or a second independent source.                    |
| **medium**   | The value rests on primary sources that could not be confirmed independently, or some of them are older than the last scheduled review.                      |
| **low**      | Only secondary sources are available, or the sources conflict and the rationale explains which one the value follows.                                        |
| **estimate** | No direct source exists for this product. The value is derived from documented properties of the product and comparable designs, and the rationale says how. |

The overall confidence is the lowest label among the criteria that have a weight above 0 and a
score. It changes with the weighting: a criterion with weight 0 does not lower it.

## Missing values

A criterion without a score is **not rated**. It is `null` in the data and shown as "not rated",
never as 0. The overall score is computed over the rated criteria only, so a missing value neither
lowers nor raises it by being counted as 0.

In version 1.1.0, a product with a weighted criterion that is not rated stays in the ranking, with a
visible gap marker on that criterion (rule `ranked_with_gap`). A product with no rated criterion
under the current weighting is not ranked; it is listed below the ranking as not fully rated.

From version 1.5.0, a criterion that is **not applicable** to a product (rule 8) is different from one
that is not rated. It is recorded as `applicable: false`, with no score and no confidence, and shown
as "not applicable" with its rationale. It is left out of the overall score like a criterion without
a score, but it carries no gap marker and does not make the product "not fully rated".

For on-ramps (from version 1.5.0), a product is ranked only when its rated criteria carry at least 70 % of the
weight of the criteria that apply under the current weighting; otherwise it is listed below the ranking as not fully
rated, with the criterion scores it has (catalogue key `publication: { min_rated_share: 70 }`; decided 2026-11-07, reviewed
when the quote week and the test purchases have reported).

For on-ramps (from version 1.5.0), a criterion whose rated sub-criteria carry less than its minimum share of the weight
is still scored when every rated sub-score is 50 or lower (catalogue key `partial_low_scores_count_up_to: 50`): its
score is the weighted mean of the rated sub-scores, its confidence is low and the assessment marks it `partial: true`. A shown weakness counts as soon as it is
found, while a strong partial result still waits for the minimum share. The criterion counts towards the 70 % ranking
threshold like any other scored criterion (decided 2026-11-08).

## Overall score and rounding

The overall score is the weighted mean of the rated criteria:

```
overall = round_half_even( Σ(wᵢ · sᵢ) / Σwᵢ )     over the criteria with a score
```

Weights are whole numbers that sum to 100. Rounding is half to even (rule `half_even`): a result
of exactly .5 rounds to the nearest even whole number, so 82.5 becomes 82 and 83.5 becomes 84.
All arithmetic is on whole numbers, so anyone can reproduce a published overall score with a
calculator.

## Frontier

Each criterion score is shown against the **frontier**: the highest score for that criterion among
the rated, current products in the same category in the same release (shown as "82 / 96"). The
frontier shows whether a value is high in absolute terms or only relative to a weak field. Retired
products do not count towards the frontier.

## Weighting

The **default weighting** of version 1.1.0 for hardware and mobile wallets:

| Security | Control | Cost | Regulatory | Privacy | Usability | Recovery | Compatibility |
| -------: | ------: | ---: | ---------: | ------: | --------: | -------: | ------------: |
|       25 |      20 |   10 |         10 |      15 |        10 |        5 |             5 |

For exchanges and crypto brokers, and for on-ramps:

| Category                     | Security | Control | Cost | Regulatory | Privacy | Usability | Liquidity | Fiat access |
| ---------------------------- | -------: | ------: | ---: | ---------: | ------: | --------: | --------: | ----------: |
| Exchanges and crypto brokers |       25 |      20 |   15 |         15 |      10 |         5 |         5 |           5 |
| On-ramps                     |       20 |      15 |   20 |         15 |      10 |         5 |         5 |          10 |

For securities brokers (provisional, until the sensitivity report of the first assessment round):

| Category           | Security | Control | Cost | Regulatory | Privacy | Usability | Execution | Crypto-asset access |
| ------------------ | -------: | ------: | ---: | ---------: | ------: | --------: | --------: | ------------------: |
| Securities brokers |       25 |      15 |   20 |         15 |      10 |         5 |         5 |                   5 |

The reasoning behind each weighting is in the [changelog](CHANGELOG.md). With every method change,
a sensitivity report shows on the test data how far each default weight has to move before the
first place of a list changes.

The default weighting produces the standard overall score and the list shown as "highest rated
under the default weighting". It is a published convention, not a judgement of what matters to a
particular reader.

## Ranking by your weighting

Readers can set their own weights for each criterion; the list then shows the **ranking by your
weighting**. Any whole-number weights are accepted and scaled to sum to 100 (largest remainder
method: each criterion first gets its whole share, and the points still missing go to the largest
remainders, ties in method order). The weighting is part of the page address, so two readers with
the same weights see the same list, in every language, and every weighting can be shared as a link.

## Information-only categories

A category can be marked as information only. Its products are rated and ranked by the same rules,
but its pages never show availability, access routes or any commercial link. The mark is a
presentation rule; it changes no score, weight or order.

## Order and ties

Products are ordered by overall score, highest first. Equal scores are ordered by product id,
compared character by character in ASCII (rule `product_id_ascii`). The order never depends on
language settings and never on commercial relationships: partner status, commissions and
sponsorships are not inputs to any score or ranking.

## Reassessment

Ratings are reviewed:

- **On schedule:** product features, fees and availability are fully reviewed at least quarterly;
  regulatory status is checked monthly and on change.
- **On events:** a security incident or hack, an insolvency, a licence withdrawal or grant, or a
  major product release opens a reassessment. The product page shows "under reassessment since …"
  until the release that closes it. The response deadline per event type is to be set by the
  committee.

Every changed score is recorded in the public changelog with the old and new value, the reason, the
sources and the event type (scheduled review, event-driven reassessment, dispute decision or method
change).

## Disputes

Anyone, including a product's maker, can challenge a rating with evidence through the public dispute
form; no account is needed. The dispute receives a public id and a status page with the dates of
receipt, review and decision. The committee decides, and the decision with its reasoning is
published in this repository. Nobody, including the submitter, sees a draft of a new rating before
it is released. Response times are to be set by the committee.

## Versions

The method is versioned with semantic versions. A change to criteria, evidence rules, default weights
or scoring rules is a new method version with a changelog entry that explains the reasoning; a
method change recomputes every category. Every rating names the method version it was produced
under, and published version files are never edited.

## Scope

A rating covers the properties listed in its category's catalogue at the assessment date. It does
not cover the value or price development of any asset, and it is not investment, legal or tax
advice.
