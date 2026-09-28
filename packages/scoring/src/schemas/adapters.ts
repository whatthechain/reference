import type {
  Confidence,
  CriterionId,
  ProductInput,
  Score,
  ScoringRules,
  Weights,
} from '../core/types.ts';
import { SchemaError, type SchemaIssue } from './errors.ts';
import type { Catalogue, MethodVersion } from './method.ts';
import type { Assessment, Product } from './product.ts';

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

/**
 * Converts a parsed product and its assessment to the core's input. With `method`, the assessment
 * is also checked against the product's catalogue: same method version, no unknown criteria,
 * sub-scores within the catalogue's scale, and every criterion the assessment omits becomes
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
