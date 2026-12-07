# Fixtures

Test data for `@whatthechain/scoring`. **Fixtures are never part of a release:** the release bundle is built from `method/`, `categories/` and `products/` only, and nothing under `fixtures/` is read by it.

## `appendix-a/`

The fictional wallet scorecard from concept paper Appendix A, with its scores and confidence labels transcribed exactly.

| Product id                    | Appendix A row           | Overall (default weights) |
| ----------------------------- | ------------------------ | ------------------------- |
| `hardware-wallets/hardware-a` | Hardware A               | 82                        |
| `hardware-wallets/hardware-b` | Hardware B               | 85                        |
| `hardware-wallets/mobile-c`   | Mobile C (non-custodial) | 79                        |
| `hardware-wallets/mobile-d`   | Mobile D (custodial)     | 64                        |
| `hardware-wallets/hardware-e` | not in Appendix A        | 82 (recovery `null`)      |
| `hardware-wallets/hardware-f` | not in Appendix A        | retired, not ranked       |

- **Method version `0.0.0-fixture`:** the eight wallet criteria in Appendix A order, rules `half_even`, `product_id_ascii`, `ranked_with_gap` and `lowest_weighted`. The default weights (20/15/10/10/15/10/5/15) reproduce Appendix A exactly. The architecture's example weights (25/20/10/10/15/10/5/5) give 84/85/81/64 and are a recorded deviation.
- **One category for all four rows:** Appendix A compares hardware and mobile wallets against a single frontier (for example the cost frontier 88 is Mobile C's value). To keep that frontier, the fixture places all of them in the category `hardware-wallets`, so the mobile rows get the ids `hardware-wallets/mobile-c` and `hardware-wallets/mobile-d`. Real mobile wallets belong to `mobile-wallets` (P1-M2).
- **Hardware E** is an extra fictional product with `recovery: null`. It exercises the null policy: it is ranked with a gap under `ranked_with_gap` and listed as not fully rated under `not_fully_rated`. Every score stays below the Appendix A frontier, so the frontier matches the table. Its default overall ties Hardware A at 82, which exercises the product id tie-break.
- **Hardware F** is retired and scores 99 on every criterion: it must stay out of the frontier and the ranking.

The golden files in `golden/<method-version>/` are computed from these fixtures (`pnpm golden`).

## `exchanges/`, `on-ramps/` and `privacy-assets/`

Fictional products for the method v1.1.0 categories (P2-M2) and for the `information_only` flag. Each directory holds one category with its own fixture method file. All fixture method files carry the version `0.0.0-fixture` and the same rules as Appendix A, so the platform's fixture bundle can merge their catalogues into one method version (`apps/web/src/server/reference/testing/fixtures/regenerate.sh` in the platform repository).

The exchange and on-ramp fixtures use the eight criteria of method v1.1.0 and its draft default weights (exchanges 25/20/15/15/10/5/5/5, on-ramps 20/15/20/15/10/5/5/10). If the committee changes the real weights, these fixtures keep theirs: they pin the scoring, not the method.

| Product id               | Case                                                                                       | Overall (default weights)                         |
| ------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `exchanges/exchange-a`   | Custodial exchange with a MiCA registration. Exactly 78.5, rounds half even to 78          | 78                                                |
| `exchanges/exchange-b`   | Low-cost broker                                                                            | 77                                                |
| `exchanges/exchange-c`   | `liquidity-execution` not rated: ranked with a gap, ties Exchange A (product id tie-break) | 78 (gap), not fully rated under `not_fully_rated` |
| `exchanges/exchange-d`   | No licence in the EU (low regulatory score)                                                | 63                                                |
| `on-ramps/on-ramp-a`     | Delivers to the customer's own address                                                     | 76                                                |
| `on-ramps/on-ramp-b`     | Low cost, custodial balance first                                                          | 73                                                |
| `privacy-assets/asset-a` | Product in the information-only category                                                   | 74                                                |
| `privacy-assets/asset-b` | Product in the information-only category                                                   | 70                                                |

- **`privacy-assets`** is the information-only fixture category (`information_only: true`, architecture risk 7, concept question 8). Its three-criterion catalogue (security 40, privacy 40, usability 20) is neutral test data, not a method draft. The platform uses it to check that an information-only category shows no availability block and no access-route or commercial markup.
- These fixtures are computed under the generic golden cases (`default`, `equal`, `default-not-fully-rated`); Appendix A keeps its own cases.
- The sensitivity report (`pnpm sensitivity`) scores these products under the real method versions in `method/versions/`, per category.

## `not-applicable/`

Fictional exchanges for rule 8 of method 1.5.0 (sub-criteria that do not apply). The fixture method version is `1.5.0+fixture`: build metadata does not count in semver precedence, so the rule of 1.5.0 applies while the name still says fixture. Its catalogue is the exchanges fixture catalogue with weighted sub-criteria on security, cost, usability and fiat access (the weights of method 1.5.0). It is not merged into the platform's fixture bundle, whose method version is `0.0.0-fixture`.

| Product id                  | Case                                                                                                                                                                 | Overall (default weights) |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `exchanges/exchange-euro`   | Fiat access 40 of the 60 that apply (75); security without crypto withdrawals, 55 of 85 (14); cost not applicable; usability 20 of 75, below 50 % (not rated, a gap) | 58 (gap: usability)       |
| `exchanges/exchange-closed` | Closed to new customers: cost not applicable, everything else rated. Not a gap: `complete`, and ranked under `not_fully_rated` too                                   | 77                        |
| `exchanges/exchange-rated`  | Fiat access with nothing rated on SEPA and cards and local rails `na`: not rated (a gap)                                                                             | 73 (gap: fiat-access)     |

The release tests derive a 1.4.0 copy of this tree and check that the release refuses every `na` and `applicable: false` in it.

## `publication/` and `publication-brokers/`

Fictional on-ramps and brokers for the method 1.5.0 catalogue keys `publication` (decision of 2026-11-07 for on-ramps; rule 25 for brokers) and `partial_low_scores_count_up_to` (decision of 2026-11-08, on-ramps). Method version `1.5.0+fixture`, like `not-applicable/`, and not merged into the platform's `0.0.0-fixture` bundle. The on-ramp catalogue has the on-ramp default weights (20/15/20/15/10/5/5/10), control with the sub-criteria of method 1.5.0 (35/20/20/25, minimum 60) and fiat access with three; `publication: { min_rated_share: 70 }` and `partial_low_scores_count_up_to: 50`. The broker catalogue has eight flat criteria and `publication: { min_rated_share: 70, required_criteria: [crypto-access] }`.

| Product id                 | Case                                                                                              | Overall (default weights)            |
| -------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `on-ramps/ramp-weak`       | Control on 55 of 100 (below 60), sub-scores 25 and 25: scored 25, confidence low, `partial: true` | 64                                   |
| `on-ramps/ramp-strong`     | Control on 55 of 100 with a sub-score of 75: not rated (strong partial). 85 % rated               | 64 (gap: control), ties Ramp Weak    |
| `on-ramps/ramp-at-seventy` | Rated on exactly 70 of 100                                                                        | 63 (gaps: cost, fiat-access)         |
| `on-ramps/ramp-euro`       | Fiat access not applicable: rated on 65 of the 90 that apply (72 %)                               | 59 (gaps: cost, liquidity-execution) |
| `on-ramps/ramp-sixty-five` | Rated on 65 of 100                                                                                | not fully rated yet, no overall      |
| `brokers/broker-full`      | Every criterion rated                                                                             | 67                                   |
| `brokers/broker-gap`       | Cost not rated: 80 % with crypto access                                                           | 60 (gap: cost)                       |
| `brokers/broker-no-crypto` | 85 % rated, crypto access not rated (rule 25)                                                     | not fully rated yet, no overall      |

## `committee/`

Fictional committee documents (P2-M3) for the platform's fixture bundles: `minutes/2026-10-01.md` (minutes of a fixture session) and `disputes/D-2026-FX0001.md` (an upheld dispute decision on `hardware-wallets/hardware-a`). The platform's `regenerate.sh` puts the minutes into every fixture bundle and the decision into the next release (`ratings-2026-11-15`), whose change entry it explains. The front matter format is the one of `committee/minutes/*.md` and `committee/disputes/*.md` (schema `committee-front-matter`).

## `research-data/`

Fictional products for the research data beyond the ranking (RD-M1 of the platform): access per jurisdiction,
entities, the basis of each fact, events, measurement series and a traffic test (`products/README.md`). Method
version `1.5.0+fixture`: the exchanges catalogue of `not-applicable/` and a hardware-wallets catalogue with two flat
criteria (security 50, privacy 50). It carries its own fixture sources (`src-example-provider`,
`src-example-register`, and `src-example-tracker`, the only one with a stated licence, for a tracker amount). The platform's `regenerate.sh` builds a separate bundle from it; it is not merged into the
`0.0.0-fixture` bundle.

| Product id                        | Case                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exchanges/exchange-full`         | Every block: access in six markets (available, `side: buy`, excluded with `store_disagrees`, unknown), contracting entities for `all` with an LEI and register key, a DE/AT override and a fiat-funds role, Exchange Partial as infrastructure provider, a custodian entity, basis on every sub-criterion (and on flat criteria), events with per-kind coverage (every kind but vulnerability; amounts with a currency, in US dollars alone and from a tracker; compensation; ongoing events; a partner subject; enforcement by one authority and by two, with the actions fine, settlement, reprimand, deferred-prosecution, prosecution and order; partial dates: a year start with a year end, a year start on the first day of the enforcement coverage, a month start with a month end sorted before a day start in the same month, a month start ongoing at the last day of the coverage), slippage and depth series |
| `exchanges/exchange-partial`      | Access in two markets, one contracting entity, basis on two sub-criteria, an events file with coverage and no events (searched, nothing found), a series whose order never filled (`median: null`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `exchanges/exchange-bare`         | None of the new files: the empty state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `hardware-wallets/wallet-traffic` | A traffic test with an empty phase and analytics off and on; basis on flat criteria; an events file without coverage: a vulnerability reported, fixed and then disclosed, and one unfixed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

The scores are those of `not-applicable/exchange-closed` (exchanges) and fictional values (the wallet). The release
tests (`tools/release/src/research.test.ts`) break copies of this tree and expect each refusal by message.

## `product-facts/`

Fictional exchanges for the product facts (PF-M1 of the platform): offer files (`offer.yaml`, schema `offer/1`) and
the measurements beyond order-book depth: reported volume, reserves, asset-list and web-security snapshots
(`products/README.md`). Method version `1.5.0+fixture` with only the exchanges catalogue of `research-data/`, so the
products are scored like there; the scores are fictional, every assessment is rated for `DE`. It carries the fixture
sources of `research-data/` and copies of the four new protocol files (`order-book-depth` is a fixture protocol with its
four order sizes). Every period and snapshot is closed for a release of 2026-12-07; the platform's `regenerate.sh`
builds `bundle-product-facts.json` from it (`ratings-2026-12-07`).

| Product id                | Case                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exchanges/facts-full`    | An order-book exchange with every offer section (fees, rails, products, the API, account security, trust with proof of reserves) and a `by_market.GB` override; all four depth sizes (the largest never filled), reported volume (total and one pair), reserves (BTC and ETH, report and on-chain, and the total), an asset-list snapshot pair with its `listed_assets` series and two web-security snapshots |
| `exchanges/facts-partial` | Some sections, `scope: region` (EEA) and `global` values, a count `null` with the provider's claim, a `claimed` pen test, an asset-list snapshot from the provider's list with no networks                                                                                                                                                                                                                    |
| `exchanges/facts-broker`  | `form: broker`, no pairs (`spot_pairs` left out), no order-book series, a web-security snapshot with empty `checks` (everything unknown)                                                                                                                                                                                                                                                                      |
| `exchanges/facts-bank`    | `form: bank-app`, `custodial: no`, an account guarantee with an amount, `proof_of_reserves: no` with evidence, `by_market.US.offered: no`                                                                                                                                                                                                                                                                     |
| `exchanges/facts-unknown` | Only `unknown` and `not-found` facts, each with a `reason`                                                                                                                                                                                                                                                                                                                                                    |
| `exchanges/facts-none`    | No offer and no measurement file: the empty states                                                                                                                                                                                                                                                                                                                                                            |

It is not a golden fixture. The release tests (`tools/release/src/facts.test.ts`) break copies of this tree and expect
each refusal by message, and run the Python checker on a bundle with planted problems.
