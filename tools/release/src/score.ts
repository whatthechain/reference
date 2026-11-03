// Recomputes every category of the active method version with @whatthechain/scoring: frontier,
// overall and overall confidence under the default weights, and the default ranking.
import { readFileSync } from 'node:fs';
import {
  frontier,
  nullPolicy,
  overall,
  overallConfidence,
  rank,
  type Confidence,
  type NullPolicyResult,
  type Score,
} from '@whatthechain/scoring';
import { defaultWeights, toScoringRules, type MethodRules } from '@whatthechain/scoring/schemas';
import { compareText, productInputs, type Content } from './content.ts';

/** The version of @whatthechain/scoring in this repository: the code that computes the numbers. */
export function scoringVersion(): string {
  const url = new URL('../../../packages/scoring/package.json', import.meta.url);
  const { version } = JSON.parse(readFileSync(url, 'utf8')) as { version: string };
  return version;
}

export interface ProductScores {
  readonly scores: Record<string, Score>;
  readonly confidence: Record<string, Confidence | null>;
  readonly overall_default: number | null;
  readonly overall_confidence: Confidence | null;
  readonly null_policy: NullPolicyResult;
  readonly retired: boolean;
  /** Criteria that do not apply, in method order; absent when none. */
  readonly not_applicable?: string[];
}

export interface CategoryScores {
  readonly default_weights: Record<string, number>;
  readonly frontier: Record<string, number | null>;
  readonly products: Record<string, ProductScores>;
  readonly ranking: { id: string; overall: number; gaps: string[] }[];
  readonly not_fully_rated: string[];
}

export interface ScoreReport {
  readonly method_version: string;
  readonly scoring_version: string;
  readonly rules: MethodRules;
  readonly categories: Record<string, CategoryScores>;
}

/** Scores of a valid tree. Keys are in a fixed order: categories and products by code units. */
export function scoreContent(content: Content): ScoreReport {
  const method = content.active?.data;
  if (method === undefined) throw new Error('no method version to score with');
  const categories: Record<string, CategoryScores> = {};
  for (const category of Object.keys(method.catalogues).sort(compareText)) {
    const rules = toScoringRules(method, category);
    const weights = defaultWeights(method, category);
    const inputs = productInputs(content, category);
    const products: Record<string, ProductScores> = {};
    for (const input of inputs) {
      const pick = <T>(value: (criterion: string) => T) =>
        Object.fromEntries(rules.criteria.map((criterion) => [criterion, value(criterion)]));
      products[input.id] = {
        scores: pick((criterion) => input.scores[criterion] ?? null),
        confidence: pick((criterion) => input.confidence[criterion] ?? null),
        overall_default: overall(input, weights, rules),
        overall_confidence: overallConfidence(input, weights, rules),
        null_policy: nullPolicy(input, weights, rules),
        retired: input.retired === true,
        ...(input.notApplicable === undefined
          ? {}
          : {
              not_applicable: rules.criteria.filter((criterion) =>
                input.notApplicable?.includes(criterion),
              ),
            }),
      };
    }
    const ranking = rank(inputs, weights, rules);
    categories[category] = {
      default_weights: { ...weights },
      frontier: frontier(inputs, rules),
      products,
      ranking: ranking.ranked.map((entry) => ({
        id: entry.id,
        overall: entry.overall,
        gaps: [...entry.gaps],
      })),
      not_fully_rated: ranking.notFullyRated.map((product) => product.id),
    };
  }
  return {
    method_version: method.version,
    scoring_version: scoringVersion(),
    rules: { ...method.rules },
    categories,
  };
}

/** Two-space JSON with one trailing newline: the format of every file these tools write. */
export const serialise = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
