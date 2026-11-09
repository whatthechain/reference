import { MAX_WEIGHT_SUM } from './arithmetic.ts';
import { ScoringError } from './errors.ts';
import {
  CONFIDENCE_LEVELS,
  NULL_POLICIES,
  OVERALL_CONFIDENCE_RULES,
  ROUNDING_MODES,
  TIE_BREAKS,
  type Confidence,
  type CriterionId,
  type ProductInput,
  type PublicationRule,
  type ScoringRules,
  type Weights,
} from './types.ts';

/** A validated weighting: one integer per criterion in method order, and their sum (> 0). */
export interface CheckedWeights {
  readonly byCriterion: ReadonlyMap<CriterionId, number>;
  readonly sum: number;
}

/** A validated product: a score (or null) and a label (or null) for every criterion. */
export interface CheckedProduct {
  readonly input: ProductInput;
  readonly scores: ReadonlyMap<CriterionId, number | null>;
  readonly confidence: ReadonlyMap<CriterionId, Confidence | null>;
  /** Criteria that do not apply (rule 8); each has a `null` score. */
  readonly notApplicable: ReadonlySet<CriterionId>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const oneOf = <T extends string>(allowed: readonly T[], value: unknown): value is T =>
  (allowed as readonly unknown[]).includes(value);

export function checkRules(rules: ScoringRules): readonly CriterionId[] {
  if (!isObject(rules) || !Array.isArray(rules.criteria) || rules.criteria.length === 0) {
    throw new ScoringError('invalid_rules', 'rules must list at least one criterion');
  }
  const seen = new Set<CriterionId>();
  for (const criterion of rules.criteria) {
    if (typeof criterion !== 'string' || criterion === '') {
      throw new ScoringError('invalid_rules', 'criterion ids must be non-empty strings');
    }
    if (seen.has(criterion)) {
      throw new ScoringError('invalid_rules', `criterion listed twice: ${criterion}`, criterion);
    }
    seen.add(criterion);
  }
  if (
    !oneOf(ROUNDING_MODES, rules.rounding) ||
    !oneOf(TIE_BREAKS, rules.tieBreak) ||
    !oneOf(NULL_POLICIES, rules.nullPolicy) ||
    !oneOf(OVERALL_CONFIDENCE_RULES, rules.overallConfidence)
  ) {
    throw new ScoringError(
      'invalid_rules',
      'unsupported rounding, tie-break, null or confidence rule',
    );
  }
  if (rules.publication !== undefined) checkPublication(rules.publication, seen);
  return rules.criteria;
}

function checkPublication(publication: PublicationRule, known: ReadonlySet<CriterionId>): void {
  if (!isObject(publication)) {
    throw new ScoringError('invalid_rules', 'publication must be an object');
  }
  const share = publication.minRatedShare;
  if (typeof share !== 'number' || !Number.isSafeInteger(share) || share < 0 || share > 100) {
    throw new ScoringError('invalid_rules', 'publication.minRatedShare must be an integer 0..100');
  }
  if (!Array.isArray(publication.requiredCriteria)) {
    throw new ScoringError('invalid_rules', 'publication.requiredCriteria must be an array');
  }
  const required = new Set<CriterionId>();
  for (const criterion of publication.requiredCriteria as readonly unknown[]) {
    if (typeof criterion !== 'string' || !known.has(criterion)) {
      throw new ScoringError(
        'unknown_criterion',
        `publication.requiredCriteria names an unknown criterion: ${String(criterion)}`,
        typeof criterion === 'string' ? criterion : undefined,
      );
    }
    if (required.has(criterion)) {
      throw new ScoringError(
        'invalid_rules',
        `publication.requiredCriteria lists ${criterion} twice`,
        criterion,
      );
    }
    required.add(criterion);
  }
}

function rejectUnknownKeys(record: object, known: ReadonlySet<CriterionId>, what: string): void {
  for (const key of Object.keys(record)) {
    if (!known.has(key)) {
      throw new ScoringError(
        'unknown_criterion',
        `${what} names an unknown criterion: ${key}`,
        key,
      );
    }
  }
}

/** An own property's value, or `fallback` when the key is absent. A present `undefined` stays. */
const own = (record: object, key: string, fallback: number | null): unknown =>
  Object.hasOwn(record, key) ? (record as Record<string, unknown>)[key] : fallback;

/** Rejects unknown criteria and anything but non-negative safe integers; missing = 0. */
export function checkWeights(weights: Weights, rules: ScoringRules): CheckedWeights {
  const criteria = checkRules(rules);
  if (!isObject(weights)) throw new ScoringError('invalid_weight', 'weights must be an object');
  rejectUnknownKeys(weights, new Set(criteria), 'weights');
  const byCriterion = new Map<CriterionId, number>();
  let sum = 0;
  for (const criterion of criteria) {
    const weight = own(weights, criterion, 0);
    if (typeof weight !== 'number' || !Number.isSafeInteger(weight) || weight < 0) {
      throw new ScoringError(
        'invalid_weight',
        `weight for ${criterion} must be a non-negative integer`,
        criterion,
      );
    }
    if (weight > MAX_WEIGHT_SUM - sum) {
      throw new ScoringError('invalid_weight', `weights must not sum above ${MAX_WEIGHT_SUM}`);
    }
    sum += weight;
    byCriterion.set(criterion, weight === 0 ? 0 : weight); // folds -0 into 0
  }
  if (sum === 0) throw new ScoringError('zero_weights', 'at least one weight must be above 0');
  return { byCriterion, sum };
}

/** Rejects unknown criteria, scores outside the integers 0..100 and unknown confidence labels. */
export function checkProduct(product: ProductInput, rules: ScoringRules): CheckedProduct {
  const criteria = checkRules(rules);
  if (!isObject(product) || typeof product.id !== 'string' || product.id === '') {
    throw new ScoringError('invalid_score', 'a product needs a non-empty string id');
  }
  const id = product.id;
  if (!isObject(product.scores)) {
    throw new ScoringError('invalid_score', `${id}: scores must be an object`, id);
  }
  if (!isObject(product.confidence)) {
    throw new ScoringError('invalid_confidence', `${id}: confidence must be an object`, id);
  }
  const known = new Set(criteria);
  rejectUnknownKeys(product.scores, known, `${id} scores`);
  rejectUnknownKeys(product.confidence, known, `${id} confidence`);
  const scores = new Map<CriterionId, number | null>();
  const confidence = new Map<CriterionId, Confidence | null>();
  for (const criterion of criteria) {
    const score = own(product.scores, criterion, null);
    if (
      score !== null &&
      (typeof score !== 'number' || !Number.isSafeInteger(score) || score < 0 || score > 100)
    ) {
      throw new ScoringError(
        'invalid_score',
        `${id}: score for ${criterion} must be an integer 0..100 or null`,
        criterion,
      );
    }
    const label = own(product.confidence, criterion, null);
    if (label !== null && !oneOf(CONFIDENCE_LEVELS, label)) {
      throw new ScoringError(
        'invalid_confidence',
        `${id}: confidence for ${criterion} must be one of ${CONFIDENCE_LEVELS.join(', ')} or null`,
        criterion,
      );
    }
    scores.set(criterion, score === 0 ? 0 : score);
    confidence.set(criterion, label);
  }
  const notApplicable = new Set<CriterionId>();
  if (product.notApplicable !== undefined) {
    if (!Array.isArray(product.notApplicable)) {
      throw new ScoringError('invalid_score', `${id}: notApplicable must be an array`, id);
    }
    for (const criterion of product.notApplicable as readonly unknown[]) {
      if (typeof criterion !== 'string' || !known.has(criterion)) {
        throw new ScoringError(
          'unknown_criterion',
          `${id} notApplicable names an unknown criterion: ${String(criterion)}`,
          typeof criterion === 'string' ? criterion : undefined,
        );
      }
      if (notApplicable.has(criterion)) {
        throw new ScoringError(
          'invalid_score',
          `${id}: criterion listed twice as not applicable: ${criterion}`,
          criterion,
        );
      }
      if (scores.get(criterion) !== null) {
        throw new ScoringError(
          'invalid_score',
          `${id}: ${criterion} is not applicable and must have a null score`,
          criterion,
        );
      }
      notApplicable.add(criterion);
    }
  }
  return { input: product, scores, confidence, notApplicable };
}

/** Validates every product and rejects duplicate ids. */
export function checkProducts(
  products: readonly ProductInput[],
  rules: ScoringRules,
): CheckedProduct[] {
  if (!Array.isArray(products))
    throw new ScoringError('invalid_score', 'products must be an array');
  const seen = new Set<string>();
  return products.map((product) => {
    const checked = checkProduct(product, rules);
    if (seen.has(product.id)) {
      throw new ScoringError(
        'duplicate_product',
        `product listed twice: ${product.id}`,
        product.id,
      );
    }
    seen.add(product.id);
    return checked;
  });
}
