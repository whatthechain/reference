import { divmod } from './arithmetic.ts';
import { checkWeights } from './validate.ts';
import type { CriterionId, ScoringRules, Weights } from './types.ts';

/**
 * Scales a weighting to integers that sum to exactly 100 (largest remainder method).
 *
 * Every criterion of the method appears in the result, in method order; a missing weight is 0.
 * Each criterion first gets floor(100·wᵢ / Σw). The points still missing to reach 100 go, one
 * each, to the criteria with the largest remainders; equal remainders go to the criterion that
 * comes first in method order. A weighting that already sums to 100 is returned unchanged.
 */
export function normaliseWeights(
  weights: Weights,
  rules: ScoringRules,
): Record<CriterionId, number> {
  const { byCriterion, sum } = checkWeights(weights, rules);
  const shares = [...byCriterion].map(([criterion, weight], order) => {
    const [base, remainder] = divmod(weight * 100, sum);
    return { criterion, order, base, remainder };
  });
  let missing = 100;
  for (const share of shares) missing -= share.base;
  const byRemainder = [...shares].sort((a, b) => b.remainder - a.remainder || a.order - b.order);
  const bonus = new Set(byRemainder.slice(0, missing).map((share) => share.criterion));
  return Object.fromEntries(
    shares.map(({ criterion, base }) => [criterion, bonus.has(criterion) ? base + 1 : base]),
  );
}
