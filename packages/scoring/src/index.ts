// @whatthechain/scoring: deterministic, integer-only scoring. Zero runtime dependencies:
// this file and everything under ./core import nothing else (enforced by core/zero-deps.test.ts).
export {
  CONFIDENCE_LEVELS,
  NULL_POLICIES,
  OVERALL_CONFIDENCE_RULES,
  ROUNDING_MODES,
  TIE_BREAKS,
  type Confidence,
  type CriterionId,
  type NullPolicyResult,
  type NullPolicyRule,
  type OverallConfidenceRule,
  type ProductId,
  type ProductInput,
  type PublicationRule,
  type RankedEntry,
  type Ranking,
  type Rounding,
  type Score,
  type ScoringRules,
  type TieBreak,
  type Weights,
} from './core/types.ts';
export { SCORING_ERROR_CODES, ScoringError, type ScoringErrorCode } from './core/errors.ts';
export { MAX_WEIGHT_SUM, roundHalfEven } from './core/arithmetic.ts';
export { normaliseWeights } from './core/weights.ts';
export {
  frontier,
  nullPolicy,
  overall,
  overallConfidence,
  publication,
  type PublicationStanding,
} from './core/score.ts';
export { compareProductIds, rank } from './core/rank.ts';
export { VERSION } from './core/version.ts';
