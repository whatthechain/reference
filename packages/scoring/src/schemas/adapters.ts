import type {
  Confidence,
  CriterionId,
  ProductInput,
  PublicationRule,
  Score,
  ScoringRules,
  Weights,
} from '../core/types.ts';
import { roundHalfEven } from '../core/arithmetic.ts';
import { SchemaError, type SchemaIssue } from './errors.ts';
import { compareSemver } from './semver.ts';
import type {
  Anchor,
  Catalogue,
  Criterion,
  MethodVersion,
  Publication,
  SubCriteria,
} from './method.ts';
import {
  NOT_APPLICABLE,
  type Assessment,
  type AssessmentCriterion,
  type Product,
} from './product.ts';

/** One value of `sub_scores`: an integer, `null` (not rated) or `"na"` (does not apply). */
export type SubScore = number | typeof NOT_APPLICABLE | null;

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
    ...(catalogue.publication === undefined
      ? {}
      : { publication: toPublicationRule(catalogue, catalogue.publication) }),
  };
}

/** The core's publication rule from a catalogue's `publication` block, required criteria in method order. */
export function toPublicationRule(catalogue: Catalogue, publication: Publication): PublicationRule {
  const required = new Set(publication.required_criteria ?? []);
  return {
    minRatedShare: publication.min_rated_share,
    requiredCriteria: catalogue.criteria
      .map((criterion) => criterion.id)
      .filter((id) => required.has(id)),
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

/** The criterion score that `weighted_mean` derives from sub-scores, and the weights behind it. */
export interface Aggregate {
  /**
   * `null` when the rated weight is below the minimum share of the weight that applies, unless
   * the weak partial rule scores it (`partial`).
   */
  readonly score: number | null;
  /**
   * The rated weight is below the minimum share, but every rated sub-score is at most the
   * catalogue's `partial_low_scores_count_up_to`, so the criterion is scored anyway (method 1.5.0):
   * confidence low, marked `partial` in the assessment.
   */
  readonly partial: boolean;
  /** The highest rated sub-score (null when none is rated), for the messages. */
  readonly highest: number | null;
  /** Sum of the weights of the sub-criteria with a sub-score (0..100). */
  readonly ratedWeight: number;
  /** Sum of the weights of the sub-criteria that are not `na` (0..100; 100 without `na`). */
  readonly applicableWeight: number;
}

/** The method version from which `na` sub-scores and `applicable: false` exist (rule 8). */
export const NOT_APPLICABLE_SINCE = '1.5.0';

/** Whether `version` may record sub-criteria and criteria that do not apply. */
export const allowsNotApplicable = (version: string): boolean =>
  compareSemver(version, NOT_APPLICABLE_SINCE) >= 0;

/**
 * Method 1.2.0 `weighted_mean`: round_half_even(Σ weight·sub-score / Σ weight) over the rated
 * sub-criteria, rescaled from the sub-criterion scale to 0..100, and only when the rated weight
 * reaches `min_rated_weight` percent of the weight that applies: ratedWeight × 100 ≥
 * min_rated_weight × applicableWeight. A sub-criterion that does not apply (`na`, method 1.5.0)
 * leaves the mean and the applicable weight; without `na` the applicable weight is 100 and the
 * rule is that of 1.2.0. Integer arithmetic throughout, so the value is reproducible with a
 * calculator. Sub-criteria without a weight count as 0 (a catalogue without aggregation).
 *
 * With `partialCap` (the catalogue's `partial_low_scores_count_up_to`, method 1.5.0), a criterion
 * below the minimum share still gets the same weighted mean when at least one sub-criterion is
 * rated and every rated sub-score is at most the cap (`partial: true`): a shown weakness counts as
 * soon as it is found, while a strong partial result waits for the minimum share.
 */
export function aggregateSubScores(
  sub: SubCriteria,
  subScores: Readonly<Record<string, SubScore>>,
  partialCap?: number,
): Aggregate {
  let numerator = 0;
  let ratedWeight = 0;
  let applicableWeight = 0;
  let highest: number | null = null;
  for (const item of sub.items) {
    const value = Object.hasOwn(subScores, item.id) ? subScores[item.id] : null;
    if (item.weight === undefined || value === NOT_APPLICABLE) continue;
    applicableWeight += item.weight;
    if (value === null || value === undefined) continue;
    numerator += item.weight * value;
    ratedWeight += item.weight;
    if (highest === null || value > highest) highest = value;
  }
  const facts = { ratedWeight, applicableWeight, highest };
  if (ratedWeight === 0) return { score: null, partial: false, ...facts };
  const score = roundHalfEven(numerator * 100, ratedWeight * sub.scale);
  const minimum = sub.min_rated_weight ?? 1;
  if (ratedWeight * 100 >= minimum * applicableWeight) return { score, partial: false, ...facts };
  if (partialCap !== undefined && highest !== null && highest <= partialCap) {
    return { score, partial: true, ...facts };
  }
  return { score: null, partial: false, ...facts };
}

const anchorScores = (anchors: readonly Anchor[]) =>
  anchors.map((anchor) => anchor.score).join(', ');

/** "weight 40" before 1.5.0, "40 of the 60 that apply" when a sub-criterion is `na`. */
function carried({ ratedWeight, applicableWeight }: Aggregate, withNa: boolean): string {
  return withNa
    ? `${String(ratedWeight)} of the ${String(applicableWeight)} that apply`
    : `weight ${String(ratedWeight)}`;
}

/** Checks one criterion entry against its anchors and aggregation (method 1.2.0 and later). */
function checkAnchored(
  criterion: string,
  definition: Criterion,
  entry: AssessmentCriterion,
  issues: SchemaIssue[],
  partialCap?: number,
): void {
  const path = `criteria.${criterion}`;
  const markedPartial = entry.confidence !== null && entry.partial === true;
  const rejectMarker = () => {
    if (markedPartial) {
      issues.push({
        path: `${path}.partial`,
        message:
          'only for a criterion scored below the minimum share (partial_low_scores_count_up_to)',
      });
    }
  };
  const notApplicable = entry.confidence === null && entry.applicable === false;
  if (definition.anchors !== undefined && entry.score !== null) {
    if (!definition.anchors.some((anchor) => anchor.score === entry.score)) {
      issues.push({
        path: `${path}.score`,
        message: `must be one of the anchor scores (${anchorScores(definition.anchors)})`,
      });
    }
  }
  const sub = definition.sub_criteria;
  if (sub === undefined) {
    rejectMarker();
    if (notApplicable) {
      issues.push({
        path: `${path}.applicable`,
        message: 'only a criterion with sub-criteria can be not applicable (rule 8)',
      });
    }
    return;
  }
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
  if (sub.aggregation !== 'weighted_mean') {
    rejectMarker();
    if (notApplicable) {
      issues.push({
        path: `${path}.applicable`,
        message: 'only a criterion whose sub-scores are aggregated can be not applicable (rule 8)',
      });
    }
    return;
  }
  if (entry.sub_scores === undefined) {
    rejectMarker();
    if (entry.score !== null) {
      issues.push({
        path: `${path}.sub_scores`,
        message: 'required: the score is the weighted mean of the sub-scores',
      });
    } else if (notApplicable) {
      issues.push({
        path: `${path}.sub_scores`,
        message: 'required: applicable: false needs every sub-criterion to be na',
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
  const aggregate = aggregateSubScores(sub, entry.sub_scores, partialCap);
  const { score, ratedWeight, applicableWeight } = aggregate;
  const weak = (cap: number) =>
    `scored below the minimum share: every rated sub-score is at most ${String(cap)}`;
  const withNa = applicableWeight < 100;
  if (applicableWeight === 0) {
    if (!notApplicable) {
      issues.push({
        path: `${path}.applicable`,
        message: 'no sub-criterion applies: the criterion must be applicable: false',
      });
    }
    return;
  }
  if (notApplicable) {
    issues.push({
      path: `${path}.applicable`,
      message: 'applicable: false needs every sub-criterion to be na',
    });
    return;
  }
  const share = `${String(sub.min_rated_weight)}${withNa ? ' %' : ''}`;
  if (entry.score === null) {
    if (score !== null) {
      issues.push({
        path: `${path}.score`,
        message:
          partialCap !== undefined && aggregate.partial
            ? `is null, but the criterion is ${weak(partialCap)} (the rated sub-criteria carry ${carried(aggregate, withNa)}, less than ${share}): the score is ${String(score)}, confidence low, partial: true`
            : `is null, but the rated sub-criteria carry ${carried(aggregate, withNa)} (at least ${share}): the score is ${String(score)}`,
      });
    }
    return;
  }
  if (score === null) {
    const strong =
      partialCap !== undefined && aggregate.highest !== null
        ? ` and the rated sub-score ${String(aggregate.highest)} is above ${String(partialCap)}`
        : '';
    issues.push({
      path: `${path}.score`,
      message: `must be null: the rated sub-criteria carry ${carried(aggregate, withNa)}, less than ${share}${strong}`,
    });
    return;
  }
  if (partialCap !== undefined && aggregate.partial) {
    if (!markedPartial) {
      issues.push({
        path: `${path}.partial`,
        message: `required: the criterion is ${weak(partialCap)}`,
      });
    }
    if (entry.confidence !== 'low') {
      issues.push({
        path: `${path}.confidence`,
        message: `must be low: the criterion is ${weak(partialCap)}`,
      });
    }
  } else {
    rejectMarker();
  }
  if (entry.score !== score) {
    issues.push({
      path: `${path}.score`,
      message: `is ${String(entry.score)}, but the weighted mean of the sub-scores is ${String(score)}`,
    });
  }
  if (entry.confidence === 'high' && ratedWeight < applicableWeight) {
    issues.push({
      path: `${path}.confidence`,
      message: withNa
        ? 'cannot be high while a sub-criterion that applies is not rated'
        : 'cannot be high while a sub-criterion is not rated',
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
  const notApplicable: CriterionId[] = [];
  const isNotApplicable = (entry: AssessmentCriterion | undefined) =>
    entry?.confidence === null && entry.applicable === false;

  if (!allowsNotApplicable(assessment.method_version)) {
    const since = `needs method ${NOT_APPLICABLE_SINCE} or later (assessment is ${assessment.method_version})`;
    for (const [criterion, entry] of Object.entries(assessment.criteria)) {
      if (isNotApplicable(entry)) {
        issues.push({ path: `criteria.${criterion}.applicable`, message: since });
      }
      for (const [id, value] of Object.entries(entry.sub_scores ?? {})) {
        if (value === NOT_APPLICABLE) {
          issues.push({
            path: `criteria.${criterion}.sub_scores.${id}`,
            message: `"${NOT_APPLICABLE}" ${since}`,
          });
        }
      }
    }
  }

  if (method === undefined) {
    for (const [criterion, entry] of Object.entries(assessment.criteria)) {
      scores[criterion] = entry.score;
      confidence[criterion] = entry.confidence;
      if (isNotApplicable(entry)) notApplicable.push(criterion);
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
      checkAnchored(criterion, definition, entry, issues, catalogue.partial_low_scores_count_up_to);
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
        } else if (typeof value === 'number' && value > sub.scale) {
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
      if (isNotApplicable(entry)) notApplicable.push(criterion);
    }
  }

  if (issues.length > 0) throw new SchemaError(issues, source);
  return {
    id: product.id,
    scores,
    confidence,
    retired: product.retired,
    ...(notApplicable.length > 0 ? { notApplicable } : {}),
  };
}
