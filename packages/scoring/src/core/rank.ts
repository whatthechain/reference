import { gapsOf, overallOf } from './score.ts';
import { checkProducts, checkWeights } from './validate.ts';
import type {
  ProductId,
  ProductInput,
  RankedEntry,
  Ranking,
  ScoringRules,
  Weights,
} from './types.ts';

/**
 * Orders product ids by UTF-16 code units (the `product_id_ascii` tie-break). Never uses
 * localeCompare or Intl, so the order is the same in every language and runtime.
 */
export function compareProductIds(a: ProductId, b: ProductId): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Ranks the non-retired products under a weighting. Ranked products are ordered by overall score
 * descending, then by product id; products the null policy excludes (see `nullPolicy`) are listed
 * separately in `notFullyRated`, ordered by product id. Retired products appear in neither list.
 */
export function rank(
  products: readonly ProductInput[],
  weights: Weights,
  rules: ScoringRules,
): Ranking {
  const checkedWeights = checkWeights(weights, rules);
  const ranked: RankedEntry[] = [];
  const notFullyRated: ProductInput[] = [];
  for (const product of checkProducts(products, rules)) {
    if (product.input.retired === true) continue;
    const score = overallOf(product, checkedWeights, rules);
    if (score === null) notFullyRated.push(product.input);
    else
      ranked.push({ id: product.input.id, overall: score, gaps: gapsOf(product, checkedWeights) });
  }
  ranked.sort((a, b) => b.overall - a.overall || compareProductIds(a.id, b.id));
  notFullyRated.sort((a, b) => compareProductIds(a.id, b.id));
  return { ranked, notFullyRated };
}
