// Concept paper, Appendix A: the fictional wallet scorecard. Under the fixture default weights
// (20/15/10/10/15/10/5/15) the overall scores are exactly 82/85/79/64.
import { describe, expect, it } from 'vitest';
import { normaliseWeights } from './weights.ts';
import { rank } from './rank.ts';
import { frontier, nullPolicy, overall, overallConfidence } from './score.ts';
import type { Confidence, ProductInput, ScoringRules, Weights } from './types.ts';

const criteria = [
  'security',
  'control',
  'cost',
  'regulatory',
  'privacy',
  'usability',
  'recovery',
  'compatibility',
] as const;

const rules: ScoringRules = {
  criteria,
  rounding: 'half_even',
  tieBreak: 'product_id_ascii',
  nullPolicy: 'ranked_with_gap',
  overallConfidence: 'lowest_weighted',
};

const defaults: Weights = {
  security: 20,
  control: 15,
  cost: 10,
  regulatory: 10,
  privacy: 15,
  usability: 10,
  recovery: 5,
  compatibility: 15,
};

type Row = readonly [number, Confidence][];

const product = (id: string, row: Row): ProductInput => ({
  id,
  scores: Object.fromEntries(criteria.map((c, i) => [c, row[i]![0]])),
  confidence: Object.fromEntries(criteria.map((c, i) => [c, row[i]![1]])),
});

// prettier-ignore
const hardwareA = product('hardware-wallets/hardware-a', [
  [94, 'high'], [96, 'high'], [61, 'high'], [85, 'medium'],
  [78, 'medium'], [72, 'medium'], [90, 'high'], [70, 'high'],
]);
// prettier-ignore
const hardwareB = product('hardware-wallets/hardware-b', [
  [88, 'high'], [92, 'high'], [74, 'high'], [90, 'medium'],
  [66, 'medium'], [89, 'medium'], [92, 'high'], [95, 'high'],
]);
// prettier-ignore
const mobileC = product('hardware-wallets/mobile-c', [
  [71, 'medium'], [90, 'high'], [88, 'high'], [80, 'low'],
  [91, 'medium'], [84, 'medium'], [75, 'medium'], [60, 'high'],
]);
// prettier-ignore
const mobileD = product('hardware-wallets/mobile-d', [
  [76, 'medium'], [35, 'high'], [85, 'high'], [88, 'medium'],
  [40, 'medium'], [86, 'medium'], [60, 'low'], [55, 'high'],
]);
const products = [hardwareA, hardwareB, mobileC, mobileD];

const ids = (weights: Weights) => rank(products, weights, rules).ranked.map((entry) => entry.id);

describe('concept Appendix A', () => {
  it('reproduces 82 / 85 / 79 / 64 under the default weights', () => {
    expect(products.map((p) => overall(p, defaults, rules))).toEqual([82, 85, 79, 64]);
  });

  it('keeps the default weights as they are (they already sum to 100)', () => {
    expect(normaliseWeights(defaults, rules)).toEqual(defaults);
  });

  it('reproduces the frontier printed in the table', () => {
    expect(frontier(products, rules)).toEqual({
      security: 94,
      control: 96,
      cost: 88,
      regulatory: 90,
      privacy: 91,
      usability: 89,
      recovery: 92,
      compatibility: 95,
    });
  });

  it('ranks B, A, C, D under the default weights', () => {
    expect(rank(products, defaults, rules)).toEqual({
      ranked: [
        { id: 'hardware-wallets/hardware-b', overall: 85, gaps: [] },
        { id: 'hardware-wallets/hardware-a', overall: 82, gaps: [] },
        { id: 'hardware-wallets/mobile-c', overall: 79, gaps: [] },
        { id: 'hardware-wallets/mobile-d', overall: 64, gaps: [] },
      ],
      notFullyRated: [],
    });
  });

  it('gives the lowest weighted label as overall confidence', () => {
    expect(products.map((p) => overallConfidence(p, defaults, rules))).toEqual([
      'medium',
      'medium',
      'low',
      'low',
    ]);
    expect(products.map((p) => nullPolicy(p, defaults, rules))).toEqual(
      products.map(() => 'complete'),
    );
  });

  describe('"control and privacy at maximum" puts Mobile C, then Hardware A on top', () => {
    it('with only control and privacy weighted', () => {
      // C: (90 + 91) / 2 = 90.5 → 90 (half even); A: 87; B: 79; D: 37.5 → 38.
      expect(ids({ control: 100, privacy: 100 })).toEqual([
        'hardware-wallets/mobile-c',
        'hardware-wallets/hardware-a',
        'hardware-wallets/hardware-b',
        'hardware-wallets/mobile-d',
      ]);
      expect(overall(mobileC, { control: 1, privacy: 1 }, rules)).toBe(90);
    });

    it('with control and privacy raised to 100 and the rest at default', () => {
      expect(ids({ ...defaults, control: 100, privacy: 100 }).slice(0, 2)).toEqual([
        'hardware-wallets/mobile-c',
        'hardware-wallets/hardware-a',
      ]);
    });
  });

  describe('"usability and compatibility" puts Hardware B first', () => {
    it('with only usability and compatibility weighted', () => {
      expect(ids({ usability: 1, compatibility: 1 })[0]).toBe('hardware-wallets/hardware-b');
    });

    it('with usability and compatibility raised to 100 and the rest at default', () => {
      expect(ids({ ...defaults, usability: 100, compatibility: 100 })[0]).toBe(
        'hardware-wallets/hardware-b',
      );
    });
  });

  it('records the architecture example weights (25/20/10/10/15/10/5/5) as a deviation: 84/85/81/64', () => {
    const architecture: Weights = { ...defaults, security: 25, control: 20, compatibility: 5 };
    expect(products.map((p) => overall(p, architecture, rules))).toEqual([84, 85, 81, 64]);
  });
});
