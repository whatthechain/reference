import type {
  Confidence,
  CriterionId,
  ProductInput,
  Score,
  ScoringRules,
  Weights,
} from '../core/types.ts';
import { roundHalfEven } from '../core/arithmetic.ts';
import { SchemaError, type SchemaIssue } from './errors.ts';
import type { Anchor, Catalogue, Criterion, MethodVersion, SubCriteria } from './method.ts';
import type { Assessment, AssessmentCriterion, Product } from './product.ts';

/** The catalogue of `category`, or a SchemaError naming the categories the method defines. */
export function catalogueOf(method: MethodVersion, category: string): Catalogue {
  const catalogue = Object.hasOwn(method.catalogues, category)
    ? method.catalogues[category]
    : undefined;
  if (catalogue === undefined) {
    const known = Object.keys(method.catalogues).join(', ');
    throw new SchemaError(
      [
        {
          path: 'catalogues',
          message: `method ${method.version} has no catalogue for ${JSON.stringify(category)} (has: ${known})`,
        },
      ],
      `method ${method.version}`,
    );
  }
  return catalogue;
}

/** The core's scoring rules for one category of a parsed method version. */
export function toScoringRules(method: MethodVersion, category: string): ScoringRules {
  const catalogue = catalogueOf(method, category);
  return {
    criteria: catalogue.criteria.map((criterion) => criterion.id),
    rounding: method.rules.rounding,
    tieBreak: method.rules.tie_break,
    nullPolicy: method.rules.null_policy,
    overallConfidence: method.rules.overall_confidence,
  };
}

/** The default weighting of one category, keys in method order. */
export function defaultWeights(method: MethodVersion, category: string): Weights {
  const catalogue = catalogueOf(method, category);
  const weights: Record<CriterionId, number> = {};
  for (const criterion of catalogue.criteria) {
    weights[criterion.id] = catalogue.default_weights[criterion.id] ?? 0;
  }
  return weights;
}

/** The criterion score that `weighted_mean` derives from sub-scores, and the weight that was rated. */
export interface Aggregate {
  /** `null` when the rated weight is below `min_rated_weight`. */
  readonly score: number | null;
  /** Sum of the weights of the sub-criteria with a sub-score (0..100). */
  readonly ratedWeight: number;
}

/**
 * Method 1.2.0 `weighted_mean`: round_half_even(Σ weight·sub-score / Σ weight) over the rated
 * sub-criteria, rescaled from the sub-criterion scale to 0..100, and only when the rated weight
 * reaches `min_rated_weight`. Integer arithmetic throughout, so the value is reproducible with a
 * calculator. Sub-criteria without a weight count as 0 (a catalogue without aggregation).
 */
export function aggregateSubScores(
  sub: SubCriteria,
  subScores: Readonly<Record<string, number | null>>,
): Aggregate {
  let numerator = 0;
  let ratedWeight = 0;
  for (const item of sub.items) {
    const value = Object.hasOwn(subScores, item.id) ? subScores[item.id] : null;
    if (value === null || value === undefined || item.weight === undefined) continue;
    numerator += item.weight * value;
    ratedWeight += item.weight;
  }
  if (ratedWeight === 0 || ratedWeight < (sub.min_rated_weight ?? 1)) {
    return { score: null, ratedWeight };
  }
  return { score: roundHalfEven(numerator * 100, ratedWeight * sub.scale), ratedWeight };
}

const anchorScores = (anchors: readonly Anchor[]) =>
  anchors.map((anchor) => anchor.score).join(', ');

/** Checks one criterion entry against its anchors and aggregation (method 1.2.0 and later). */
function checkAnchored(
  criterion: string,
  definition: Criterion,
  entry: AssessmentCriterion,
  issues: SchemaIssue[],
): void {
  const path = `criteria.${criterion}`;
  if (definition.anchors !== undefined && entry.score !== null) {
    if (!definition.anchors.some((anchor) => anchor.score === entry.score)) {
      issues.push({
        path: `${path}.score`,
        message: `must be one of the anchor scores (${anchorScores(definition.anchors)})`,
      });
    }
  }
  const sub = definition.sub_criteria;
  if (sub === undefined) return;
  for (const item of sub.items) {
    const value = entry.sub_scores?.[item.id];
    if (item.anchors !== undefined && typeof value === 'number') {
      if (!item.anchors.some((anchor) => anchor.score === value)) {
        issues.push({
          path: `${path}.sub_scores.${item.id}`,
          message: `must be one of the anchor scores (${anchorScores(item.anchors)})`,
        });
      }
    }
  }
  if (sub.aggregation !== 'weighted_mean') return;
  if (entry.sub_scores === undefined) {
    if (entry.score !== null) {
      issues.push({
        path: `${path}.sub_scores`,
        message: 'required: the score is the weighted mean of the sub-scores',
      });
    }
    return;
  }
  const missing = sub.items.filter((item) => !Object.hasOwn(entry.sub_scores ?? {}, item.id));
  if (missing.length > 0) {
    issues.push({
      path: `${path}.sub_scores`,
      message: `list every sub-criterion, null when not rated (missing: ${missing.map((item) => item.id).join(', ')})`,
    });
    return;
  }
  const { score, ratedWeight } = aggregateSubScores(sub, entry.sub_scores);
  if (entry.score === null) {
    if (score !== null) {
      issues.push({
        path: `${path}.score`,
        message: `is null, but the rated sub-criteria carry weight ${String(ratedWeight)} (at least ${String(sub.min_rated_weight)}): the score is ${String(score)}`,
      });
    }
    return;
  }
  if (score === null) {
    issues.push({
      path: `${path}.score`,
      message: `must be null: the rated sub-criteria carry weight ${String(ratedWeight)}, less than ${String(sub.min_rated_weight)}`,
    });
    return;
  }
  if (entry.score !== score) {
    issues.push({
      path: `${path}.score`,
      message: `is ${String(entry.score)}, but the weighted mean of the sub-scores is ${String(score)}`,
    });
  }
  if (entry.confidence === 'high' && ratedWeight < 100) {
    issues.push({
      path: `${path}.confidence`,
      message: 'cannot be high while a sub-criterion is not rated',
    });
  }
}

/**
 * Converts a parsed product and its assessment to the core's input. With `method`, the assessment
 * is also checked against the product's catalogue: same method version, no unknown criteria,
 * sub-scores within the catalogue's scale, scores on the anchors and equal to the weighted mean of
 * the sub-scores where the catalogue defines them (method 1.2.0), and every criterion the assessment omits becomes
 * `null` (not rated), never 0.
 */
export function toProductInput(
  product: Product,
  assessment: Assessment,
  method?: MethodVersion,
): ProductInput {
  const source = `assessment ${assessment.product_id}`;
  const issues: SchemaIssue[] = [];
  if (assessment.product_id !== product.id) {
    issues.push({
      path: 'product_id',
      message: `does not match product ${JSON.stringify(product.id)}`,
    });
  }

  const scores: Record<CriterionId, Score> = {};
  const confidence: Record<CriterionId, Confidence | null> = {};

  if (method === undefined) {
    for (const [criterion, entry] of Object.entries(assessment.criteria)) {
      scores[criterion] = entry.score;
      confidence[criterion] = entry.confidence;
    }
  } else {
    if (assessment.method_version !== method.version) {
      issues.push({
        path: 'method_version',
        message: `is ${assessment.method_version}, expected ${method.version}`,
      });
    }
    const catalogue = catalogueOf(method, product.category);
    const known = new Map(catalogue.criteria.map((criterion) => [criterion.id, criterion]));
    for (const [criterion, entry] of Object.entries(assessment.criteria)) {
      const definition = known.get(criterion);
      if (definition === undefined) {
        issues.push({
          path: `criteria.${criterion}`,
          message: `unknown criterion for ${product.category} in method ${method.version}`,
        });
        continue;
      }
      checkAnchored(criterion, definition, entry, issues);
      if (entry.sub_scores === undefined) continue;
      const sub = definition.sub_criteria;
      if (sub === undefined) {
        issues.push({
          path: `criteria.${criterion}.sub_scores`,
          message: `criterion ${criterion} has no sub-criteria`,
        });
        continue;
      }
      const subIds = new Set(sub.items.map((item) => item.id));
      for (const [id, value] of Object.entries(entry.sub_scores)) {
        if (!subIds.has(id)) {
          issues.push({
            path: `criteria.${criterion}.sub_scores.${id}`,
            message: 'unknown sub-criterion',
          });
        } else if (value !== null && value > sub.scale) {
          issues.push({
            path: `criteria.${criterion}.sub_scores.${id}`,
            message: `must be at most ${String(sub.scale)}`,
          });
        }
      }
    }
    for (const criterion of known.keys()) {
      const entry = Object.hasOwn(assessment.criteria, criterion)
        ? assessment.criteria[criterion]
        : undefined;
      scores[criterion] = entry?.score ?? null;
      confidence[criterion] = entry?.confidence ?? null;
    }
  }

  if (issues.length > 0) throw new SchemaError(issues, source);
  return { id: product.id, scores, confidence, retired: product.retired };
}
