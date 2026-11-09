import { roundHalfEven } from './arithmetic.ts';
import { ScoringError } from './errors.ts';
import {
  checkProduct,
  checkProducts,
  checkRules,
  checkWeights,
  type CheckedProduct,
  type CheckedWeights,
} from './validate.ts';
import {
  CONFIDENCE_LEVELS,
  type Confidence,
  type CriterionId,
  type NullPolicyResult,
  type ProductInput,
  type ScoringRules,
  type Weights,
} from './types.ts';

/**
 * Weighted criteria (weight > 0) without a score, in method order. A criterion that does not apply
 * (rule 8) is not a gap: its weight is left out and the others are renormalised.
 */
export function gapsOf(product: CheckedProduct, weights: CheckedWeights): CriterionId[] {
  const gaps: CriterionId[] = [];
  for (const [criterion, weight] of weights.byCriterion) {
    if (
      weight > 0 &&
      product.scores.get(criterion) === null &&
      !product.notApplicable.has(criterion)
    )
      gaps.push(criterion);
  }
  return gaps;
}

/** round_half_even(Σ wᵢ·sᵢ / Σ wᵢ) over the weighted criteria with a score; null if there are none. */
export function weightedMean(product: CheckedProduct, weights: CheckedWeights): number | null {
  let numerator = 0;
  let denominator = 0;
  for (const [criterion, weight] of weights.byCriterion) {
    const score = product.scores.get(criterion) as number | null; // every criterion is present
    if (weight === 0 || score === null) continue;
    // Safe: Σ wᵢ·sᵢ ≤ 100·Σ wᵢ ≤ 100·MAX_WEIGHT_SUM ≤ Number.MAX_SAFE_INTEGER.
    numerator += weight * score;
    denominator += weight;
  }
  return denominator === 0 ? null : roundHalfEven(numerator, denominator);
}

/**
 * Where a product stands against the category's publication threshold under a weighting (method
 * 1.5.0). `scoredWeight` and `applicableWeight` are the raw weights in use of the weighted criteria
 * with a score and of the weighted criteria that apply (not-applicable criteria leave the weight,
 * rule 8). `missingRequired` are the required criteria without a score, whatever their weight.
 * The threshold is met when nothing required is missing and scoredWeight × 100 ≥ minRatedShare ×
 * applicableWeight: integers throughout, both sums at most MAX_WEIGHT_SUM, so every product stays a
 * safe integer. Null when the category has no threshold.
 */
export interface PublicationStanding {
  readonly scoredWeight: number;
  readonly applicableWeight: number;
  readonly minRatedShare: number;
  readonly missingRequired: readonly CriterionId[];
  readonly meets: boolean;
}

export function publicationOf(
  product: CheckedProduct,
  weights: CheckedWeights,
  rules: ScoringRules,
): PublicationStanding | null {
  const publication = rules.publication;
  if (publication === undefined) return null;
  const missingRequired = rules.criteria.filter(
    (criterion) =>
      publication.requiredCriteria.includes(criterion) && product.scores.get(criterion) === null,
  );
  let scoredWeight = 0;
  let applicableWeight = 0;
  for (const [criterion, weight] of weights.byCriterion) {
    if (weight === 0 || product.notApplicable.has(criterion)) continue;
    applicableWeight += weight;
    if (product.scores.get(criterion) !== null) scoredWeight += weight;
  }
  const { minRatedShare } = publication;
  return {
    scoredWeight,
    applicableWeight,
    minRatedShare,
    missingRequired,
    meets: missingRequired.length === 0 && scoredWeight * 100 >= minRatedShare * applicableWeight,
  };
}

export function policyOf(
  product: CheckedProduct,
  weights: CheckedWeights,
  rules: ScoringRules,
): NullPolicyResult {
  if (weightedMean(product, weights) === null) return 'not_fully_rated';
  if (publicationOf(product, weights, rules)?.meets === false) return 'not_fully_rated';
  if (gapsOf(product, weights).length === 0) return 'complete';
  return rules.nullPolicy;
}

export function overallOf(
  product: CheckedProduct,
  weights: CheckedWeights,
  rules: ScoringRules,
): number | null {
  return policyOf(product, weights, rules) === 'not_fully_rated'
    ? null
    : weightedMean(product, weights);
}

/**
 * How a product is treated under a weighting:
 * - `complete`: every weighted criterion that applies has a score;
 * - `ranked_with_gap`: some weighted criteria are null, the method ranks such products, and at
 *   least one weighted criterion has a score;
 * - `not_fully_rated`: some weighted criteria are null and the method does not rank such
 *   products, no weighted criterion has a score at all (under either policy), or the category's
 *   publication threshold is missed (see `publication`).
 */
export function nullPolicy(
  product: ProductInput,
  weights: Weights,
  rules: ScoringRules,
): NullPolicyResult {
  return policyOf(checkProduct(product, rules), checkWeights(weights, rules), rules);
}

/**
 * The overall score, round_half_even(Σ wᵢ·sᵢ / Σ wᵢ) over the criteria with a score.
 * Null criteria are left out of both sums (never counted as 0). Returns null when no weighted
 * criterion has a score, under `not_fully_rated` when any weighted criterion is null, and when the
 * category's publication threshold is missed.
 */
export function overall(
  product: ProductInput,
  weights: Weights,
  rules: ScoringRules,
): number | null {
  return overallOf(checkProduct(product, rules), checkWeights(weights, rules), rules);
}

/**
 * The frontier: per criterion, the highest score among non-retired products, or null when no
 * non-retired product has a score for it. Every criterion appears, in method order.
 */
export function frontier(
  products: readonly ProductInput[],
  rules: ScoringRules,
): Record<CriterionId, number | null> {
  const criteria = checkRules(rules);
  const active = checkProducts(products, rules).filter((product) => product.input.retired !== true);
  return Object.fromEntries(
    criteria.map((criterion) => {
      let best: number | null = null;
      for (const product of active) {
        const score = product.scores.get(criterion) as number | null;
        if (score !== null && (best === null || score > best)) best = score;
      }
      return [criterion, best];
    }),
  );
}

/**
 * The overall confidence (`lowest_weighted`): the lowest label among criteria with weight > 0 and
 * a score. Null when the overall score is null. A scored, weighted criterion without a label is
 * rejected (`invalid_confidence`): the label is never guessed.
 */
export function overallConfidence(
  product: ProductInput,
  weights: Weights,
  rules: ScoringRules,
): Confidence | null {
  const checked = checkProduct(product, rules);
  const checkedWeights = checkWeights(weights, rules);
  if (overallOf(checked, checkedWeights, rules) === null) return null;
  let lowest = 0;
  for (const [criterion, weight] of checkedWeights.byCriterion) {
    if (weight === 0 || checked.scores.get(criterion) === null) continue;
    const label = checked.confidence.get(criterion) as Confidence | null;
    if (label === null) {
      throw new ScoringError(
        'invalid_confidence',
        `${product.id}: ${criterion} has a score but no confidence label`,
        criterion,
      );
    }
    const index = CONFIDENCE_LEVELS.indexOf(label);
    if (index > lowest) lowest = index;
  }
  return CONFIDENCE_LEVELS[lowest] as Confidence;
}

/**
 * Where a product stands against its category's publication threshold under a weighting, for the
 * explanation next to a comparison with the reader's own weights; null without a threshold.
 */
export function publication(
  product: ProductInput,
  weights: Weights,
  rules: ScoringRules,
): PublicationStanding | null {
  return publicationOf(checkProduct(product, rules), checkWeights(weights, rules), rules);
}
