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

## `committee/`

Fictional committee documents (P2-M3) for the platform's fixture bundles: `minutes/2026-10-01.md` (minutes of a fixture session) and `disputes/D-2026-FX0001.md` (an upheld dispute decision on `hardware-wallets/hardware-a`). The platform's `regenerate.sh` puts the minutes into every fixture bundle and the decision into the next release (`ratings-2026-11-15`), whose change entry it explains. The front matter format is the one of `committee/minutes/*.md` and `committee/disputes/*.md` (schema `committee-front-matter`).

## `incidents/`

One fictional sovereignty incident (P3-M3), `inc-2013-cy-fixture`, for the platform's fixture bundles: its `regenerate.sh` copies `fixtures/incidents/` into the bundle tree so that the bundle's incident list is not empty. It cites a real source register entry only so that referential integrity holds; its text says it is test data.
