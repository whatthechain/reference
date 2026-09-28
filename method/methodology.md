<!--
LEGAL_REVIEW(method-v1): draft, pending committee approval and counsel review (advice boundary,
concept paper §15). Items marked "to be set by the committee" are open.
-->

# WhatTheChain Rating methodology

Method version: **1.0.0 (draft, pending committee approval)**. The machine-readable catalogue is
[`versions/1.0.0.yaml`](versions/1.0.0.yaml); changes and their reasoning are in
[`CHANGELOG.md`](CHANGELOG.md).

WhatTheChain rates products, not people. A rating describes measurable, documented properties of a
product against published criteria. It does not say which product a particular reader ought to
choose: the reader sets the weighting, and the list shows how products rank under it.

## What is rated

Products are grouped into categories (in version 1.0.0: hardware wallets and mobile wallets). Each
category has a criteria catalogue. All wallet catalogues share eight criteria, so the same logic
applies across categories:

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

The catalogue lists, for each criterion, what counts as evidence. Some criteria also list
sub-criteria. They document how an assessor arrives at the criterion score; the published value is
the criterion score.

## Scale

Every criterion score is a whole number from 0 to 100. The overall score is also a whole number
from 0 to 100. Finer numbers would suggest a precision that qualitative criteria cannot deliver.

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

In version 1.0.0, a product with a weighted criterion that is not rated stays in the ranking, with a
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

The **default weighting** of version 1.0.0 for hardware and mobile wallets:

| Security | Control | Cost | Regulatory | Privacy | Usability | Recovery | Compatibility |
| -------: | ------: | ---: | ---------: | ------: | --------: | -------: | ------------: |
|       25 |      20 |   10 |         10 |      15 |        10 |        5 |             5 |

The default weighting produces the standard overall score and the list shown as "highest rated
under the default weighting". It is a published convention, not a judgement of what matters to a
particular reader.

## Ranking by your weighting

Readers can set their own weights for each criterion; the list then shows the **ranking by your
weighting**. Any whole-number weights are accepted and scaled to sum to 100 (largest remainder
method: each criterion first gets its whole share, and the points still missing go to the largest
remainders, ties in method order). The weighting is part of the page address, so two readers with
the same weights see the same list, in every language, and every weighting can be shared as a link.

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
