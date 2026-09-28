import { describe, expect, it } from 'vitest';
import { ScoringError } from './errors.ts';
import { compareProductIds, rank } from './rank.ts';
import type { NullPolicyRule, ProductInput, ScoringRules } from './types.ts';

const rulesWith = (nullPolicy: NullPolicyRule): ScoringRules => ({
  criteria: ['security', 'control'],
  rounding: 'half_even',
  tieBreak: 'product_id_ascii',
  nullPolicy,
  overallConfidence: 'lowest_weighted',
});

const p = (
  id: string,
  security: number | null,
  control: number | null,
  retired = false,
): ProductInput => ({
  id,
  scores: { security, control },
  confidence: {
    security: security === null ? null : 'high',
    control: control === null ? null : 'high',
  },
  retired,
});

const products = [
  p('w/delta', 80, 80),
  p('w/alpha', 70, 90), // 80, ties with delta
  p('w/gap', 90, null), // 90 under ranked_with_gap
  p('w/empty', null, null),
  p('w/old', 100, 100, true),
  p('w/low', 10, 20),
];

describe('compareProductIds', () => {
  it.each([
    ['a', 'b', -1],
    ['b', 'a', 1],
    ['a', 'a', 0],
    ['Z', 'a', -1], // code units: uppercase before lowercase
    ['hardware-wallets/B', 'hardware-wallets/a', -1],
    ['a-b', 'a_b', -1], // '-' (0x2d) before '_' (0x5f)
    ['a', 'a-b', -1],
    ['a10', 'a9', -1], // no numeric collation
    ['é', 'f', 1], // U+00E9 after U+0066, unlike most locales
    ['\u{1F600}', 'ﬀ', -1], // code units (0xD83D) before code points (0x1F600)
  ])('%s vs %s → %i', (a, b, expected) => {
    expect(Math.sign(compareProductIds(a, b))).toBe(expected);
  });
});

describe('rank', () => {
  it('ranks by overall descending, then id; gaps are ranked and marked', () => {
    const result = rank(products, { security: 1, control: 1 }, rulesWith('ranked_with_gap'));
    expect(result.ranked).toEqual([
      { id: 'w/gap', overall: 90, gaps: ['control'] },
      { id: 'w/alpha', overall: 80, gaps: [] },
      { id: 'w/delta', overall: 80, gaps: [] },
      { id: 'w/low', overall: 15, gaps: [] },
    ]);
    expect(result.notFullyRated.map((product) => product.id)).toEqual(['w/empty']);
  });

  it('lists products with a weighted null separately under not_fully_rated', () => {
    const result = rank(products, { security: 1, control: 1 }, rulesWith('not_fully_rated'));
    expect(result.ranked.map((entry) => entry.id)).toEqual(['w/alpha', 'w/delta', 'w/low']);
    expect(result.notFullyRated.map((product) => product.id)).toEqual(['w/empty', 'w/gap']);
    expect(result.notFullyRated[1]).toBe(products[2]); // the input object itself
  });

  it('ignores a null on a zero-weight criterion', () => {
    const result = rank(products, { security: 1 }, rulesWith('not_fully_rated'));
    expect(result.ranked).toEqual([
      { id: 'w/gap', overall: 90, gaps: [] },
      { id: 'w/delta', overall: 80, gaps: [] },
      { id: 'w/alpha', overall: 70, gaps: [] },
      { id: 'w/low', overall: 10, gaps: [] },
    ]);
    expect(result.notFullyRated.map((product) => product.id)).toEqual(['w/empty']);
  });

  it('never lists a retired product', () => {
    const result = rank(products, { security: 1, control: 1 }, rulesWith('ranked_with_gap'));
    const ids = [
      ...result.ranked.map((entry) => entry.id),
      ...result.notFullyRated.map((x) => x.id),
    ];
    expect(ids).not.toContain('w/old');
  });

  it('breaks ties by code units, not by locale', () => {
    const ids = ['w/b', 'w/B', 'w/a', 'w/_', 'w/-', 'w/é', 'w/10', 'w/9'];
    const result = rank(
      ids.map((id) => p(id, 50, 50)),
      { security: 1 },
      rulesWith('ranked_with_gap'),
    );
    expect(result.ranked.map((entry) => entry.id)).toEqual([
      'w/-',
      'w/10',
      'w/9',
      'w/B',
      'w/_',
      'w/a',
      'w/b',
      'w/é',
    ]);
  });

  it('returns empty lists for no products', () => {
    expect(rank([], { security: 1 }, rulesWith('ranked_with_gap'))).toEqual({
      ranked: [],
      notFullyRated: [],
    });
  });

  it.each<[string, () => unknown]>([
    ['zero_weights', () => rank(products, {}, rulesWith('ranked_with_gap'))],
    ['unknown_criterion', () => rank(products, { cost: 1 }, rulesWith('ranked_with_gap'))],
    ['invalid_weight', () => rank(products, { security: -1 }, rulesWith('ranked_with_gap'))],
    [
      'duplicate_product',
      () => rank([p('w/a', 1, 1), p('w/a', 2, 2)], { security: 1 }, rulesWith('ranked_with_gap')),
    ],
    [
      'duplicate_product',
      // A retired duplicate is still a duplicate: the input is inconsistent.
      () =>
        rank([p('w/a', 1, 1), p('w/a', 2, 2, true)], { security: 1 }, rulesWith('ranked_with_gap')),
    ],
    [
      'invalid_score',
      () => rank([p('w/a', 101, 1)], { security: 1 }, rulesWith('ranked_with_gap')),
    ],
  ])('throws %s', (expected, fn) => {
    expect(fn).toThrow(ScoringError);
    try {
      fn();
    } catch (error) {
      expect((error as ScoringError).code).toBe(expected);
    }
  });
});
