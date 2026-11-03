import { describe, expect, it } from 'vitest';
import { ScoringError } from './errors.ts';
import { rank } from './rank.ts';
import { frontier, nullPolicy, overall, overallConfidence } from './score.ts';
import type { NullPolicyRule, ProductInput, ScoringRules, Weights } from './types.ts';

const rulesWith = (nullPolicy: NullPolicyRule): ScoringRules => ({
  criteria: ['security', 'control', 'cost'],
  rounding: 'half_even',
  tieBreak: 'product_id_ascii',
  nullPolicy,
  overallConfidence: 'lowest_weighted',
});
const gapRules = rulesWith('ranked_with_gap');
const strictRules = rulesWith('not_fully_rated');

const product = (
  scores: ProductInput['scores'],
  confidence: ProductInput['confidence'] = {},
  extra: Partial<ProductInput> = {},
): ProductInput => ({ id: 'wallets/p', scores, confidence, ...extra });

const equal: Weights = { security: 1, control: 1, cost: 1 };

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (error) {
    if (error instanceof ScoringError) return error.code;
    throw error;
  }
  return undefined;
};

describe('overall', () => {
  it.each<[ProductInput['scores'], Weights, number | null]>([
    [{ security: 90, control: 80, cost: 70 }, equal, 80],
    [{ security: 90, control: 80, cost: 71 }, equal, 80], // 80.33
    [{ security: 90, control: 81, cost: 71 }, equal, 81], // 80.67
    [{ security: 91, control: 90, cost: 0 }, { security: 1, control: 1 }, 90], // 90.5 → 90
    [{ security: 92, control: 91, cost: 0 }, { security: 1, control: 1 }, 92], // 91.5 → 92
    [{ security: 0, control: 0, cost: 0 }, equal, 0], // a real 0 is a score
    [{ security: 100, control: 100, cost: 100 }, equal, 100],
    [{ security: 50, control: 10, cost: 10 }, { security: 3, control: 0, cost: 0 }, 50],
    // Gaps are left out of both sums: (90 + 70) / 2, not (90 + 0 + 70) / 3.
    [{ security: 90, control: null, cost: 70 }, equal, 80],
    [{ security: 90, cost: 70 }, equal, 80], // absent = null
    [{ security: null, control: null, cost: null }, equal, null],
    [{}, equal, null],
    // Only zero-weight criteria have scores: nothing to average.
    [{ security: null, control: 50, cost: 50 }, { security: 1 }, null],
  ])('ranked_with_gap: %j under %j → %s', (scores, weights, expected) => {
    expect(overall(product(scores), weights, gapRules)).toBe(expected);
  });

  it.each<[ProductInput['scores'], Weights, number | null]>([
    [{ security: 90, control: 80, cost: 70 }, equal, 80],
    [{ security: 90, control: null, cost: 70 }, equal, null],
    // A null on a zero-weight criterion does not matter.
    [{ security: 90, control: null, cost: 70 }, { security: 1, cost: 1 }, 80],
    [{}, equal, null],
  ])('not_fully_rated: %j under %j → %s', (scores, weights, expected) => {
    expect(overall(product(scores), weights, strictRules)).toBe(expected);
  });

  it('throws zero_weights for an all-zero weighting', () => {
    expect(code(() => overall(product({ security: 1 }), { security: 0 }, gapRules))).toBe(
      'zero_weights',
    );
  });
});

describe('nullPolicy', () => {
  it.each<[ScoringRules, ProductInput['scores'], Weights, string]>([
    [gapRules, { security: 1, control: 2, cost: 3 }, equal, 'complete'],
    [strictRules, { security: 1, control: 2, cost: 3 }, equal, 'complete'],
    [gapRules, { security: 1, control: null, cost: 3 }, equal, 'ranked_with_gap'],
    [strictRules, { security: 1, control: null, cost: 3 }, equal, 'not_fully_rated'],
    [gapRules, { security: 1, control: null }, { security: 1 }, 'complete'],
    [strictRules, { security: 1, control: null }, { security: 1 }, 'complete'],
    // No weighted criterion has a score: nothing to rank, under either policy.
    [gapRules, {}, equal, 'not_fully_rated'],
    [gapRules, { control: 5 }, { security: 1 }, 'not_fully_rated'],
  ])('%j', (rules, scores, weights, expected) => {
    expect(nullPolicy(product(scores), weights, rules)).toBe(expected);
  });
});

describe('overallConfidence', () => {
  const scores = { security: 90, control: 80, cost: 70 };

  it.each<[ProductInput['confidence'], Weights, string | null]>([
    [{ security: 'high', control: 'high', cost: 'high' }, equal, 'high'],
    [{ security: 'high', control: 'medium', cost: 'high' }, equal, 'medium'],
    [{ security: 'high', control: 'medium', cost: 'low' }, equal, 'low'],
    [{ security: 'estimate', control: 'medium', cost: 'low' }, equal, 'estimate'],
    // A zero weight takes the criterion out of the rule.
    [{ security: 'high', control: 'high', cost: 'estimate' }, { security: 1, control: 1 }, 'high'],
    // An unweighted criterion may lack a label.
    [{ security: 'medium' }, { security: 1 }, 'medium'],
  ])('%j under %j → %s', (confidence, weights, expected) => {
    expect(overallConfidence(product(scores, confidence), weights, gapRules)).toBe(expected);
  });

  it('ignores gaps (they have no score) and uses the remaining labels', () => {
    const p = product(
      { security: 90, control: null, cost: 70 },
      { security: 'high', cost: 'medium' },
    );
    expect(overallConfidence(p, equal, gapRules)).toBe('medium');
  });

  it('is null when the overall score is null', () => {
    const p = product(
      { security: 90, control: null, cost: 70 },
      { security: 'high', cost: 'high' },
    );
    expect(overallConfidence(p, equal, strictRules)).toBeNull();
    expect(overallConfidence(product({}), equal, gapRules)).toBeNull();
  });

  it('rejects a weighted score without a label', () => {
    const p = product(scores, { security: 'high', control: null, cost: 'high' });
    expect(code(() => overallConfidence(p, equal, gapRules))).toBe('invalid_confidence');
  });
});

describe('frontier', () => {
  it('takes the best score per criterion over non-retired products, in method order', () => {
    const result = frontier(
      [
        { id: 'w/a', scores: { security: 90, control: 40, cost: null }, confidence: {} },
        { id: 'w/b', scores: { security: 70, control: 60 }, confidence: {} },
        {
          id: 'w/c',
          scores: { security: 99, control: 99, cost: 99 },
          confidence: {},
          retired: true,
        },
        { id: 'w/d', scores: { security: 0, control: null }, confidence: {}, retired: false },
      ],
      gapRules,
    );
    expect(result).toEqual({ security: 90, control: 60, cost: null });
    expect(Object.keys(result)).toEqual(gapRules.criteria);
  });

  it('is null everywhere for no products', () => {
    expect(frontier([], gapRules)).toEqual({ security: null, control: null, cost: null });
  });

  it('keeps a real 0', () => {
    expect(frontier([{ id: 'w/a', scores: { security: 0 }, confidence: {} }], gapRules)).toEqual({
      security: 0,
      control: null,
      cost: null,
    });
  });

  it('rejects duplicate products', () => {
    const p = product({ security: 1 });
    expect(code(() => frontier([p, p], gapRules))).toBe('duplicate_product');
  });

  it('rejects a non-array', () => {
    expect(code(() => frontier({} as unknown as ProductInput[], gapRules))).toBe('invalid_score');
  });
});

describe('input validation', () => {
  it.each<[string, unknown]>([
    ['invalid_score', { id: 'w/p', scores: { security: 101 }, confidence: {} }],
    ['invalid_score', { id: 'w/p', scores: { security: -1 }, confidence: {} }],
    ['invalid_score', { id: 'w/p', scores: { security: 50.5 }, confidence: {} }],
    ['invalid_score', { id: 'w/p', scores: { security: Number.NaN }, confidence: {} }],
    ['invalid_score', { id: 'w/p', scores: { security: '50' }, confidence: {} }],
    ['invalid_score', { id: 'w/p', scores: null, confidence: {} }],
    ['invalid_score', { id: 'w/p', scores: { security: undefined }, confidence: {} }],
    ['invalid_score', { id: 'w/p', scores: [], confidence: {} }],
    ['invalid_score', { id: '', scores: {}, confidence: {} }],
    ['invalid_score', { id: 7, scores: {}, confidence: {} }],
    ['invalid_score', null],
    ['unknown_criterion', { id: 'w/p', scores: { fees: 50 }, confidence: {} }],
    ['unknown_criterion', { id: 'w/p', scores: {}, confidence: { fees: 'high' } }],
    ['invalid_confidence', { id: 'w/p', scores: {}, confidence: { security: 'certain' } }],
    ['invalid_confidence', { id: 'w/p', scores: {}, confidence: { security: 'HIGH' } }],
    ['invalid_confidence', { id: 'w/p', scores: {}, confidence: null }],
    ['invalid_confidence', { id: 'w/p', scores: {}, confidence: { security: undefined } }],
  ])('throws %s for %j', (expected, input) => {
    expect(code(() => overall(input as ProductInput, equal, gapRules))).toBe(expected);
    expect(code(() => nullPolicy(input as ProductInput, equal, gapRules))).toBe(expected);
    expect(code(() => overallConfidence(input as ProductInput, equal, gapRules))).toBe(expected);
    expect(code(() => frontier([input as ProductInput], gapRules))).toBe(expected);
  });

  it('names the offending criterion', () => {
    try {
      overall(product({ cost: 200 }), equal, gapRules);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ScoringError);
      expect(error).toMatchObject({ name: 'ScoringError', code: 'invalid_score', subject: 'cost' });
    }
  });

  it.each<[string, unknown]>([
    ['empty criteria', { ...gapRules, criteria: [] }],
    ['missing criteria', { ...gapRules, criteria: undefined }],
    ['duplicate criteria', { ...gapRules, criteria: ['security', 'security'] }],
    ['empty criterion id', { ...gapRules, criteria: [''] }],
    ['non-string criterion id', { ...gapRules, criteria: [1] }],
    ['rounding', { ...gapRules, rounding: 'half_up' }],
    ['tie-break', { ...gapRules, tieBreak: 'locale' }],
    ['null policy', { ...gapRules, nullPolicy: 'zero' }],
    ['confidence rule', { ...gapRules, overallConfidence: 'average' }],
    ['not an object', null],
  ])('rejects rules with bad %s', (_what, rules) => {
    expect(code(() => overall(product({}), equal, rules as ScoringRules))).toBe('invalid_rules');
    expect(code(() => frontier([], rules as ScoringRules))).toBe('invalid_rules');
  });
});

describe('not applicable criteria (method 1.5.0, rule 8)', () => {
  const closed = product(
    { security: 80, control: 60, cost: null },
    { security: 'high', control: 'low' },
    {
      notApplicable: ['cost'],
    },
  );
  const unrated = product(
    { security: 80, control: 60, cost: null },
    { security: 'high', control: 'low' },
  );

  it('leaves the weight out like a null, so the number is the same', () => {
    expect(overall(closed, equal, gapRules)).toBe(70);
    expect(overall(unrated, equal, gapRules)).toBe(70);
    expect(overallConfidence(closed, equal, gapRules)).toBe('low');
  });

  it('is not a gap: the product is complete, also under not_fully_rated', () => {
    expect(nullPolicy(closed, equal, gapRules)).toBe('complete');
    expect(nullPolicy(closed, equal, strictRules)).toBe('complete');
    expect(overall(closed, equal, strictRules)).toBe(70);
    expect(nullPolicy(unrated, equal, strictRules)).toBe('not_fully_rated');
    const ranking = rank([closed], equal, strictRules);
    expect(ranking.ranked).toEqual([{ id: 'wallets/p', overall: 70, gaps: [] }]);
  });

  it('gives no overall score when only not-applicable criteria are weighted', () => {
    expect(overall(closed, { cost: 1 }, gapRules)).toBeNull();
    expect(nullPolicy(closed, { cost: 1 }, gapRules)).toBe('not_fully_rated');
  });

  it.each([
    ['not an array', 'cost', 'invalid_score'],
    ['an unknown criterion', ['fees'], 'unknown_criterion'],
    ['a non-string', [1], 'unknown_criterion'],
    ['a criterion twice', ['cost', 'cost'], 'invalid_score'],
    ['a criterion with a score', ['security'], 'invalid_score'],
  ])('rejects %s', (_, notApplicable, expected) => {
    const bad = { ...closed, notApplicable } as unknown as ProductInput;
    expect(code(() => overall(bad, equal, gapRules))).toBe(expected);
  });
});
