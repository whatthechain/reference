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

### Exchanges, brokers and on-ramps

Exchanges and brokers (platforms with an account where customers buy, sell and hold assets) and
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

The catalogue lists, for each criterion, what counts as evidence. Some criteria also list
sub-criteria. They document how an assessor arrives at the criterion score; the published value is
the criterion score. For hardware wallets, mobile wallets and exchanges the catalogue also fixes how the sub-criteria combine
(see "Anchors and sub-scores").

## Scale

Every criterion score is a whole number from 0 to 100. The overall score is also a whole number
from 0 to 100. Finer numbers would suggest a precision that qualitative criteria cannot deliver.

## Anchors and sub-scores

For hardware wallets, mobile wallets and exchanges, every sub-criterion has five **anchors**: the scores 0, 25, 50, 75 and 100,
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
   area, local rails in the euro area), it is not rated and drops out of the mean.
9. **The floor.** When an anchor is met in full and the facts that would decide the next level up
   are missing (the page was silent, was not read, or the fact needs a test), the anchor that is met
   is the score; if those facts were not read or not tested, the criterion's confidence is at most
   low. A fault caps the score only when it is shown; when a lower fault depends on a page that was
   not read, the sub-criterion is not rated.

For mobile wallets, rules 5, 6, 8 and 9 apply as well; for an app, a country is served where the app
is offered in that country's app stores. Three further rules apply to mobile wallets:

10. **Custodial accounts.** A wallet is custodial when, in the default configuration, the provider
    (or a custodian or a provider-operated enclave acting for it) holds all the keys or shares, or
    can sign without the user (key-control 0). A wallet in which the user holds a share or a signing
    key (two-party MPC, a key-management service authorised from the phone) is not custodial; this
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
    research on its date decides, and the other is named in the rationale. Where setup asks for a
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

The rationale names the facts that decided each anchor.

The criterion score is then computed, not chosen. It is the weighted mean of the rated sub-scores,
with the sub-criterion weights the catalogue publishes:

```
criterion = round_half_even( Σ(wᵢ · sᵢ) / Σwᵢ )     over the rated sub-criteria
```

A sub-criterion that cannot be rated yet, for example because it needs a test that has not taken
place, is not rated and drops out of the mean. The criterion is scored only when the rated
sub-criteria carry at least the catalogue's minimum weight (60 of 100, or 50 for usability);
otherwise it is not rated. While a sub-criterion is not rated, the criterion's confidence is at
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

For exchanges and brokers, and for on-ramps:

| Category              | Security | Control | Cost | Regulatory | Privacy | Usability | Liquidity | Fiat access |
| --------------------- | -------: | ------: | ---: | ---------: | ------: | --------: | --------: | ----------: |
| Exchanges and brokers |       25 |      20 |   15 |         15 |      10 |         5 |         5 |           5 |
| On-ramps              |       20 |      15 |   20 |         15 |      10 |         5 |         5 |          10 |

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
