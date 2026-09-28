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
