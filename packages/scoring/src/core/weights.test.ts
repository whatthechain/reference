import { describe, expect, it } from 'vitest';
import { MAX_WEIGHT_SUM } from './arithmetic.ts';
import { ScoringError } from './errors.ts';
import type { ScoringRules, Weights } from './types.ts';
import { normaliseWeights } from './weights.ts';

const rules: ScoringRules = {
  criteria: ['security', 'control', 'cost', 'privacy'],
  rounding: 'half_even',
  tieBreak: 'product_id_ascii',
  nullPolicy: 'ranked_with_gap',
  overallConfidence: 'lowest_weighted',
};

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (error) {
    if (error instanceof ScoringError) return error.code;
    throw error;
  }
  return undefined;
};

describe('normaliseWeights', () => {
  it.each<[Weights, Record<string, number>]>([
    [
      { security: 40, control: 30, cost: 20, privacy: 10 },
      { security: 40, control: 30, cost: 20, privacy: 10 },
    ],
    [
      { security: 4, control: 3, cost: 2, privacy: 1 },
      { security: 40, control: 30, cost: 20, privacy: 10 },
    ],
    // 100/3 = 33.33 each: the one missing point goes to the first criterion in method order.
    [
      { security: 1, control: 1, cost: 1 },
      { security: 34, control: 33, cost: 33, privacy: 0 },
    ],
    // Ties go by method order, not by key order in the input.
    [
      { cost: 1, control: 1, security: 1 },
      { security: 34, control: 33, cost: 33, privacy: 0 },
    ],
    // Remainders 2/3 beat 1/3: 1/6 → 16.67, 2/6 → 33.33, 3/6 → 50.
    [
      { security: 1, control: 2, cost: 3 },
      { security: 17, control: 33, cost: 50, privacy: 0 },
    ],
    // 100/7 = 14.29 and 600/7 = 85.71: the larger remainder gets the point.
    [
      { security: 1, privacy: 6 },
      { security: 14, control: 0, cost: 0, privacy: 86 },
    ],
    [
      { security: 1, control: 1, cost: 1, privacy: 1 },
      { security: 25, control: 25, cost: 25, privacy: 25 },
    ],
    [{ privacy: 7 }, { security: 0, control: 0, cost: 0, privacy: 100 }],
    [
      { security: 1, control: 1, cost: 1, privacy: 0 },
      { security: 34, control: 33, cost: 33, privacy: 0 },
    ],
    [
      { security: MAX_WEIGHT_SUM - 2, control: 1, cost: 1 },
      { security: 100, control: 0, cost: 0, privacy: 0 },
    ],
  ])('%j → %j', (weights, expected) => {
    const result = normaliseWeights(weights, rules);
    expect(result).toEqual(expected);
    expect(Object.keys(result)).toEqual(rules.criteria); // method order
  });

  it('never gives a bonus point to a zero weight', () => {
    const result = normaliseWeights({ security: 1, control: 1, cost: 1, privacy: 0 }, rules);
    expect(result['privacy']).toBe(0);
  });

  it.each<[string, Weights]>([
    ['zero_weights', {}],
    ['zero_weights', { security: 0, control: 0 }],
    ['unknown_criterion', { security: 10, fees: 5 }],
    ['invalid_weight', { security: -1, control: 5 }],
    ['invalid_weight', { security: 1.5 }],
    ['invalid_weight', { security: Number.NaN }],
    ['invalid_weight', { security: Number.POSITIVE_INFINITY }],
    ['invalid_weight', { security: '10' as unknown as number }],
    ['invalid_weight', { security: null as unknown as number }],
    ['invalid_weight', { security: undefined as unknown as number, control: 1 }],
    ['invalid_weight', { security: MAX_WEIGHT_SUM, control: 1 }],
    ['invalid_weight', { security: Number.MAX_SAFE_INTEGER + 1 }],
    ['invalid_weight', [] as unknown as Weights],
    ['invalid_weight', null as unknown as Weights],
  ])('throws %s for %j', (expected, weights) => {
    expect(code(() => normaliseWeights(weights, rules))).toBe(expected);
  });

  it('reads own properties only', () => {
    const inherited = Object.create({ security: 50 }) as Weights;
    expect(code(() => normaliseWeights(inherited, rules))).toBe('zero_weights');
    const constructorRules = { ...rules, criteria: ['constructor', 'toString'] };
    expect(normaliseWeights({ toString: 3 }, constructorRules)).toEqual({
      constructor: 0,
      toString: 100,
    });
  });

  it('accepts -0 as 0', () => {
    expect(Object.is(normaliseWeights({ security: -0, control: 1 }, rules)['security'], 0)).toBe(
      true,
    );
  });
});
