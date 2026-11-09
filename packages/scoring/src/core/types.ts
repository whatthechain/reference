/** Criterion identifier, kebab-case (`security`, `control`). Never renamed. */
export type CriterionId = string;

/** Product identifier, `<category>/<kebab-name>` (`hardware-wallets/example-a`). */
export type ProductId = string;

/** Criterion score: an integer 0..100. `null` means "not rated" and is never read as 0. */
export type Score = number | null;

/** Confidence labels, strongest first. The order is part of the method. */
export const CONFIDENCE_LEVELS = ['high', 'medium', 'low', 'estimate'] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

/** Criterion weights: non-negative integers. A criterion that is absent has weight 0. */
export type Weights = Readonly<Record<CriterionId, number>>;

export const ROUNDING_MODES = ['half_even'] as const;
export const TIE_BREAKS = ['product_id_ascii'] as const;
export const NULL_POLICIES = ['ranked_with_gap', 'not_fully_rated'] as const;
export const OVERALL_CONFIDENCE_RULES = ['lowest_weighted'] as const;

export type Rounding = (typeof ROUNDING_MODES)[number];
export type TieBreak = (typeof TIE_BREAKS)[number];
export type NullPolicyRule = (typeof NULL_POLICIES)[number];
export type OverallConfidenceRule = (typeof OVERALL_CONFIDENCE_RULES)[number];

/**
 * The publication threshold of a category (method 1.5.0: on-ramps, and brokers under rule 25). A
 * product is ranked only when its scored criteria carry at least `minRatedShare` percent of the
 * weight of the criteria that apply under the weighting in use, and every required criterion has a
 * score whatever its weight; otherwise it is `not_fully_rated`. Above the threshold the method's
 * null policy applies as before.
 */
export interface PublicationRule {
  /** Percent of the applicable weight, an integer 0..100. */
  readonly minRatedShare: number;
  /** Criteria that must have a score for the product to be ranked, in method order. */
  readonly requiredCriteria: readonly CriterionId[];
}

/** Scoring rules, taken from the method version. */
export interface ScoringRules {
  /** Every criterion of the category, in method order. */
  readonly criteria: readonly CriterionId[];
  readonly rounding: Rounding;
  readonly tieBreak: TieBreak;
  readonly nullPolicy: NullPolicyRule;
  /** The lowest label among criteria with weight > 0 and a score. */
  readonly overallConfidence: OverallConfidenceRule;
  /** The category's publication threshold; absent: every category ranks as in 1.4.0. */
  readonly publication?: PublicationRule;
}

/** One product's assessment. A criterion absent from `scores` is not rated (`null`). */
export interface ProductInput {
  readonly id: ProductId;
  readonly scores: Readonly<Record<CriterionId, Score>>;
  readonly confidence: Readonly<Record<CriterionId, Confidence | null>>;
  readonly retired?: boolean;
  /**
   * Criteria that do not apply to the product (method 1.5.0, rule 8). Their score is `null`; they
   * leave the overall score like any `null`, but they are not gaps.
   */
  readonly notApplicable?: readonly CriterionId[];
}

/** How a product is treated under a weighting. */
export type NullPolicyResult = 'complete' | NullPolicyRule;

/**
 * One row of a ranked list. `gaps` are the weighted criteria without a score that apply, in method
 * order.
 */
export interface RankedEntry {
  readonly id: ProductId;
  readonly overall: number;
  readonly gaps: readonly CriterionId[];
}

export interface Ranking {
  /** Overall descending, then product id by UTF-16 code units. */
  readonly ranked: RankedEntry[];
  /** Products that cannot be ranked under this weighting, by product id. */
  readonly notFullyRated: ProductInput[];
}
