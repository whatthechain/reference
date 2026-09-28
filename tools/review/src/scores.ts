// Recomputes what a reader sees per category with @whatthechain/scoring: criterion scores, overall
// under the default weights, the frontier and the default ranking.
import {
  frontier,
  overall,
  rank,
  type CriterionId,
  type ProductId,
  type Score,
  type ScoringRules,
  type Weights,
} from '@whatthechain/scoring';
import { defaultWeights, toScoringRules } from '@whatthechain/scoring/schemas';
import { compareText, type ReferenceTree } from './load.ts';

export interface ProductSnapshot {
  readonly scores: Readonly<Record<CriterionId, Score>>;
  /** Overall under the category's default weights. */
  readonly overall: number | null;
  readonly retired: boolean;
}

export interface CategorySnapshot {
  readonly id: string;
  /** Criteria in method order. */
  readonly criteria: readonly CriterionId[];
  readonly defaultWeights: Weights;
  readonly rules: ScoringRules;
  readonly products: ReadonlyMap<ProductId, ProductSnapshot>;
  readonly frontier: Readonly<Record<CriterionId, number | null>>;
  /** The default ranking, best first. */
  readonly ranking: readonly { id: ProductId; overall: number; gaps: readonly CriterionId[] }[];
  readonly notFullyRated: readonly ProductId[];
}

export interface Snapshot {
  readonly methodVersion: string | null;
  readonly categories: ReadonlyMap<string, CategorySnapshot>;
}

/** Scores every category of the tree: the active method's catalogues plus any category rated. */
export function snapshot(tree: ReferenceTree): Snapshot {
  const categories = new Map<string, CategorySnapshot>();
  // Without a method version there is nothing to score: loadTree rejects rated products then.
  const { active } = tree;
  if (active === null) return { methodVersion: null, categories };
  const ids = new Set(tree.products.map((product) => product.category));
  for (const id of Object.keys(active.catalogues)) ids.add(id);
  for (const id of [...ids].sort(compareText)) {
    const rules = toScoringRules(active, id);
    const weights = defaultWeights(active, id);
    const inputs = tree.products
      .filter((product) => product.category === id)
      .map((product) => product.input);
    const ranking = rank(inputs, weights, rules);
    categories.set(id, {
      id,
      criteria: rules.criteria,
      defaultWeights: weights,
      rules,
      products: new Map(
        inputs.map((input) => [
          input.id,
          {
            scores: input.scores,
            overall: overall(input, weights, rules),
            retired: input.retired === true,
          },
        ]),
      ),
      frontier: frontier(inputs, rules),
      ranking: ranking.ranked.map((entry) => ({ ...entry, gaps: [...entry.gaps] })),
      notFullyRated: ranking.notFullyRated.map((product) => product.id),
    });
  }
  return { methodVersion: active.version, categories };
}

/** Every rated or unrated criterion of every product: `product` → `criterion` → score. */
export function criterionScores(tree: ReferenceTree): Map<ProductId, Map<CriterionId, Score>> {
  const scores = new Map<ProductId, Map<CriterionId, Score>>();
  for (const product of tree.products) {
    scores.set(product.input.id, new Map(Object.entries(product.input.scores)));
  }
  return scores;
}

/** One changed criterion score. `null` is "not rated" (also for an added or removed product). */
export interface ScoreChange {
  readonly product: ProductId;
  readonly criterion: CriterionId;
  readonly old: Score;
  readonly new: Score;
}

/** Changed criterion scores between two trees, by product id, then criterion id. */
export function scoreChanges(base: ReferenceTree, head: ReferenceTree): ScoreChange[] {
  const before = criterionScores(base);
  const after = criterionScores(head);
  const products = new Set([...before.keys(), ...after.keys()]);
  const changes: ScoreChange[] = [];
  for (const product of [...products].sort(compareText)) {
    const old = before.get(product) ?? new Map<CriterionId, Score>();
    const now = after.get(product) ?? new Map<CriterionId, Score>();
    const criteria = new Set([...old.keys(), ...now.keys()]);
    for (const criterion of [...criteria].sort(compareText)) {
      const [a, b] = [old.get(criterion) ?? null, now.get(criterion) ?? null];
      if (a !== b) changes.push({ product, criterion, old: a, new: b });
    }
  }
  return changes;
}
