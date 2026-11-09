# @whatthechain/scoring

The reference implementation of every number in a WhatTheChain Rating. Given the criterion scores
of a set of products, a weighting and the rules of a method version, it computes the overall score,
the frontier, the ranking and the overall confidence label.

It is deliberately small, so that anyone can check a published rating by hand:

- **Integers only.** Scores, weights and results are integers. Division and rounding are done with
  exact integer quotient and remainder, never with floating point.
- **Deterministic.** The same inputs give the same output in every runtime, language and locale.
- **No runtime dependencies.** The main entry imports nothing, not even Node built-ins, and runs
  unchanged in a browser.
- **Missing is not zero.** A criterion that has not been rated is `null` and is never counted as 0.

The optional subpath `@whatthechain/scoring/schemas` holds Zod schemas and parsers for the YAML and
JSON inputs of the reference repository. It needs `zod` as a peer dependency; the main entry does
not.

## Inputs

```ts
import type { ProductInput, ScoringRules, Weights } from '@whatthechain/scoring';

const rules: ScoringRules = {
  criteria: ['security', 'control', 'cost'], // every criterion of the category, in method order
  rounding: 'half_even',
  tieBreak: 'product_id_ascii',
  nullPolicy: 'ranked_with_gap', // or 'not_fully_rated'
  overallConfidence: 'lowest_weighted',
  // publication: { minRatedShare: 70, requiredCriteria: [] }, // method 1.5.0, see below
};

const product: ProductInput = {
  id: 'hardware-wallets/example-a',
  scores: { security: 94, control: 96, cost: null }, // integers 0..100, or null = not rated
  confidence: { security: 'high', control: 'high', cost: null },
  // retired: true, // retired products are left out of the frontier and the ranking
};

const weights: Weights = { security: 2, control: 1 }; // non-negative integers; absent = 0
```

The rules come from the method version. A criterion missing from `scores` or `confidence` is
treated as `null`. Confidence labels, strongest first, are `high`, `medium`, `low` and `estimate`.

## Functions

### `overall(product, weights, rules): number | null`

The overall score is the weighted mean of the criteria that have a score, rounded half to even:

```
overall = round_half_even( Σ wᵢ·sᵢ / Σ wᵢ )     over criteria with wᵢ > 0 and sᵢ not null
```

A criterion without a score is left out of **both** sums: the mean is taken over what has been
rated, so the remaining weights are effectively rescaled. It is never counted as 0.

The result is `null` when no weighted criterion has a score, and, under the `not_fully_rated`
policy, when any weighted criterion is `null` (see [null policy](#null-policy)).

The weights are used as given. Multiplying every weight by the same factor never changes a result.
If you display normalised weights to readers, pass the normalised weights (see
`normaliseWeights`), so that a reader recomputing with the displayed weights gets the same number.

### `roundHalfEven(numerator, denominator): number`

Integer division rounded to the nearest integer; an exact half goes to the even neighbour
(`2.5 → 2`, `3.5 → 4`, `90.5 → 90`, `-2.5 → -2`). Both arguments must be safe integers and the
denominator must not be 0, otherwise it throws a `RangeError`. It computes the remainder `r` and
the quotient `q` exactly and compares `r` with `denominator − r`: no step can lose precision.

### `normaliseWeights(weights, rules): Record<CriterionId, number>`

Scales a weighting to integers that sum to exactly 100, for display and for canonical URLs:

1. Each criterion gets `floor(100·wᵢ / Σw)`, and remembers the remainder `100·wᵢ mod Σw`.
2. The points still missing to reach 100 go, one each, to the criteria with the largest
   remainders. Equal remainders are broken by method order (the earlier criterion wins).

Every criterion of the method appears in the result, in method order. A weight of 0 stays 0. A
weighting that already sums to 100 is returned unchanged, so the function is idempotent. Example:
`{ security: 1, control: 1, cost: 1 }` gives `{ security: 34, control: 33, cost: 33 }`.

### `frontier(products, rules): Record<CriterionId, number | null>`

Per criterion, the highest score among non-retired products, or `null` when none of them has a
score. The frontier is what a single value is shown against ("82 / 96").

### `rank(products, weights, rules): { ranked, notFullyRated }`

Ranks the non-retired products under a weighting:

- `ranked`: entries `{ id, overall, gaps }`, ordered by `overall` descending, then by product id.
  `gaps` lists the weighted criteria that have no score, in method order; a front end shows them
  as a visible gap marker ("not tested").
- `notFullyRated`: the products that cannot be ranked under this weighting (see below), ordered by
  product id. They are the input objects, unchanged.

Retired products appear in neither list.

**Tie-break.** Equal overall scores are ordered by product id, compared by UTF-16 code units
(JavaScript's `<` on strings). Product ids are ASCII, where this is plain byte order: `-` before
digits, digits before uppercase, uppercase before lowercase, and `a10` before `a9`. The comparison
never uses `localeCompare` or `Intl`, so every reader sees the same order in every language. The
comparator is exported as `compareProductIds`.

### `nullPolicy(product, weights, rules)`

How a product is treated under a weighting:

| Result            | When                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `complete`        | every criterion with weight > 0 has a score                                                                                                                                          |
| `ranked_with_gap` | some weighted criteria are `null`, the method's rule is `ranked_with_gap`, and at least one weighted criterion has a score                                                           |
| `not_fully_rated` | some weighted criteria are `null` and the method's rule is `not_fully_rated`; or no weighted criterion has a score at all, under either rule; or the publication threshold is missed |

**Publication threshold (method 1.5.0).** With `rules.publication` (a catalogue's `publication`
block: on-ramps, and brokers under rule 25), a product is ranked only when every
`requiredCriteria` entry has a score, whatever its weight, and the weighted criteria with a score
carry at least `minRatedShare` percent of the weight of the weighted criteria that apply:
`scoredWeight × 100 ≥ minRatedShare × applicableWeight`, in integers, on the weights in use. A
criterion that does not apply (rule 8) leaves both sums. Otherwise the product is
`not_fully_rated`, its `overall` is `null`, and `rank` lists it in `notFullyRated`. Above the
threshold the method's null policy applies unchanged. `publication(product, weights, rules)`
returns `{ scoredWeight, applicableWeight, minRatedShare, missingRequired, meets }`, or `null`
without a threshold, so a page can say why a product left the ranking under a reader's weights.
Without the block every result is exactly that of 1.4.0.

A `null` on a criterion with weight 0 does not matter: the reader has chosen to ignore that
criterion. So the same product can be `complete` under one weighting and have a gap under another.

### `overallConfidence(product, weights, rules): Confidence | null`

The `lowest_weighted` rule: the lowest label among the criteria with weight > 0 and a score
(`high` > `medium` > `low` > `estimate`). Criteria with weight 0 and gaps do not count. The result
is `null` whenever `overall` is `null`. A weighted criterion that has a score but no label is
rejected (`invalid_confidence`): a label is never guessed.

### Errors

Every rejected input throws a `ScoringError` with a stable `code` and, where it applies, the
offending criterion or product id in `subject`:

| Code                 | Cause                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `zero_weights`       | every weight is 0 (or no weight is given)                                                      |
| `unknown_criterion`  | a weight, score or label names a criterion the method does not have                            |
| `invalid_weight`     | a weight is not a non-negative safe integer, or the weights sum above `MAX_WEIGHT_SUM`         |
| `invalid_score`      | a score is not an integer 0..100 or `null`, or a product has no string id                      |
| `invalid_confidence` | a label is not `high`, `medium`, `low`, `estimate` or `null`; or a weighted score has no label |
| `duplicate_product`  | two products share an id                                                                       |
| `invalid_rules`      | the rules list no criteria or a criterion twice, or name an unsupported rule                   |

`MAX_WEIGHT_SUM` is `floor(Number.MAX_SAFE_INTEGER / 100)` = 90 071 992 547 409. Because scores are
at most 100, it keeps every intermediate value (`Σ wᵢ·sᵢ`, `100·wᵢ`) a safe integer. A larger
weighting is rejected rather than approximated.

## Worked example

The fictional wallet scorecard from Appendix A of the WhatTheChain concept paper, with the fixture
default weights (they sum to 100):

| Criterion     | Weight | Hardware A | Hardware B | Mobile C | Mobile D | Frontier |
| ------------- | -----: | ---------: | ---------: | -------: | -------: | -------: |
| security      |     20 |         94 |         88 |       71 |       76 |       94 |
| control       |     15 |         96 |         92 |       90 |       35 |       96 |
| cost          |     10 |         61 |         74 |       88 |       85 |       88 |
| regulatory    |     10 |         85 |         90 |       80 |       88 |       90 |
| privacy       |     15 |         78 |         66 |       91 |       40 |       91 |
| usability     |     10 |         72 |         89 |       84 |       86 |       89 |
| recovery      |      5 |         90 |         92 |       75 |       60 |       92 |
| compatibility |     15 |         70 |         95 |       60 |       55 |       95 |
| **Σ wᵢ·sᵢ**   |    100 |       8170 |       8545 |     7930 |     6360 |          |
| **overall**   |        |     **82** |     **85** |   **79** |   **64** |          |

Hardware A: 94·20 + 96·15 + 61·10 + 85·10 + 78·15 + 72·10 + 90·5 + 70·15 = 8170, and 8170 / 100
= 81.70, which rounds to **82**. Hardware B: 8545 / 100 = 85.45 → **85**. The ranking under the
default weights is Hardware B (85), Hardware A (82), Mobile C (79), Mobile D (64).

The reader's own weighting re-sorts the list:

- **Control and privacy only** (`{ control: 1, privacy: 1 }`): Mobile C (90 + 91) / 2 = 90.5,
  which rounds half to even to **90**; Hardware A (96 + 78) / 2 = **87**; Hardware B **79**; Mobile
  D 37.5 → **38**. Mobile C and Hardware A move to the top.
- **Usability and compatibility only**: Hardware B (89 + 95) / 2 = **92** comes first.

Overall confidence under the default weights: Hardware A and B are `medium` (their lowest weighted
labels), Mobile C is `low` (regulatory) and Mobile D is `low` (recovery).

```ts
import { overall, rank } from '@whatthechain/scoring';

overall(hardwareA, defaultWeights, rules); // 82
rank([hardwareA, hardwareB, mobileC, mobileD], { control: 1, privacy: 1 }, rules).ranked;
// [{ id: '…/mobile-c', overall: 90, gaps: [] }, { id: '…/hardware-a', overall: 87, gaps: [] }, …]
```

These products are fictional and exist only as test fixtures; they are never part of a release.

## Also exported

- `VERSION`: this package's version (equal to `package.json`), for consumers that record which
  scoring code computed their numbers next to a bundle's `scoring_version`.
- `compareProductIds(a, b)`: the tie-break comparator.
- `MAX_WEIGHT_SUM`: the largest accepted sum of weights.
- `CONFIDENCE_LEVELS`, `ROUNDING_MODES`, `TIE_BREAKS`, `NULL_POLICIES`,
  `OVERALL_CONFIDENCE_RULES`, `SCORING_ERROR_CODES`: the allowed values, as readonly tuples.

## Development

```sh
pnpm --filter @whatthechain/scoring typecheck
pnpm --filter @whatthechain/scoring test     # Vitest with coverage; the core must stay ≥ 95 %
```

Tests include table tests for every function and error, property tests (fast-check) for
determinism, independence from weight key order and product order, invariance under scaling the
weights, the null policy, the total order and `normaliseWeights`, a test that reproduces Appendix
A, and a test that fails if the main entry imports anything outside `src/core` or uses
floating-point, locale or host APIs.

## Licence

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0); full text in `LICENSE`.
