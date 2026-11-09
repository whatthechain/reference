// The publication threshold (method 1.5.0: on-ramps, and brokers under rule 25). The cases are
// those of the platform prompt of 2026-11-08, on the on-ramp default weights.
import { describe, expect, it } from 'vitest';
import { ScoringError } from './errors.ts';
import { rank } from './rank.ts';
import { nullPolicy, overall, overallConfidence, publication } from './score.ts';
import type { ProductInput, PublicationRule, ScoringRules, Weights } from './types.ts';

const ON_RAMP_CRITERIA = [
  'security',
  'control',
  'cost',
  'regulatory',
  'privacy',
  'usability',
  'liquidity-execution',
  'fiat-access',
];
const ON_RAMP_WEIGHTS: Weights = {
  security: 20,
  control: 15,
  cost: 20,
  regulatory: 15,
  privacy: 10,
  usability: 5,
  'liquidity-execution': 5,
  'fiat-access': 10,
};

const rules = (publication?: PublicationRule, criteria = ON_RAMP_CRITERIA): ScoringRules => ({
  criteria,
  rounding: 'half_even',
  tieBreak: 'product_id_ascii',
  nullPolicy: 'ranked_with_gap',
  overallConfidence: 'lowest_weighted',
  ...(publication === undefined ? {} : { publication }),
});
const onRamps = rules({ minRatedShare: 70, requiredCriteria: [] });
const plain = rules();

/** A product scored 50 (confidence low) on `scored`, not rated elsewhere, `na` on `notApplicable`. */
const product = (
  id: string,
  scored: readonly string[],
  notApplicable: readonly string[] = [],
  criteria = ON_RAMP_CRITERIA,
): ProductInput => ({
  id,
  scores: Object.fromEntries(criteria.map((c) => [c, scored.includes(c) ? 50 : null])),
  confidence: Object.fromEntries(criteria.map((c) => [c, scored.includes(c) ? 'low' : null])),
  ...(notApplicable.length > 0 ? { notApplicable } : {}),
});

const without = (...left: string[]) => ON_RAMP_CRITERIA.filter((c) => !left.includes(c));

describe('publication threshold', () => {
  it('ranks a product whose scored criteria weigh exactly 70 of 100, gaps marked', () => {
    // Not scored: cost 20 and fiat access 10.
    const p = product('on-ramps/at-70', without('cost', 'fiat-access'));
    expect(publication(p, ON_RAMP_WEIGHTS, onRamps)).toEqual({
      scoredWeight: 70,
      applicableWeight: 100,
      minRatedShare: 70,
      missingRequired: [],
      meets: true,
    });
    expect(nullPolicy(p, ON_RAMP_WEIGHTS, onRamps)).toBe('ranked_with_gap');
    expect(rank([p], ON_RAMP_WEIGHTS, onRamps).ranked).toEqual([
      { id: 'on-ramps/at-70', overall: 50, gaps: ['cost', 'fiat-access'] },
    ]);
  });

  it('lists a product at 65 of 100 (Coinbase Onramp) as not fully rated, without an overall', () => {
    // Not scored: control 15, usability 5, liquidity-execution 5, fiat access 10 = 35.
    const p = product(
      'on-ramps/coinbase-onramp',
      without('control', 'usability', 'liquidity-execution', 'fiat-access'),
    );
    expect(publication(p, ON_RAMP_WEIGHTS, onRamps)?.scoredWeight).toBe(65);
    expect(nullPolicy(p, ON_RAMP_WEIGHTS, onRamps)).toBe('not_fully_rated');
    expect(overall(p, ON_RAMP_WEIGHTS, onRamps)).toBeNull();
    expect(overallConfidence(p, ON_RAMP_WEIGHTS, onRamps)).toBeNull();
    expect(rank([p], ON_RAMP_WEIGHTS, onRamps)).toEqual({ ranked: [], notFullyRated: [p] });
    // Without the threshold the same product is ranked with gaps, as in 1.4.0.
    expect(nullPolicy(p, ON_RAMP_WEIGHTS, plain)).toBe('ranked_with_gap');
  });

  it('leaves the weight of a criterion that does not apply: 63 of 90 is 70 %', () => {
    // The default on-ramp weights cannot leave exactly 27 of 90 unscored, so the case uses a
    // reader weighting that moves 2 points from usability to liquidity and execution.
    const custom: Weights = {
      security: 20,
      control: 15,
      cost: 20,
      regulatory: 15,
      privacy: 10,
      usability: 3,
      'liquidity-execution': 7,
      'fiat-access': 10,
    };
    // Applicable 90 (fiat access na); unscored cost 20 + liquidity-execution 7 = 27; scored 63.
    const p = product('on-ramps/euro', without('cost', 'liquidity-execution', 'fiat-access'), [
      'fiat-access',
    ]);
    expect(publication(p, custom, onRamps)).toMatchObject({
      scoredWeight: 63,
      applicableWeight: 90,
      meets: true,
    });
    expect(nullPolicy(p, custom, onRamps)).toBe('ranked_with_gap');
    // One point less and the product drops: 62 × 100 < 70 × 90.
    const lower = { ...custom, usability: 2, 'liquidity-execution': 8 };
    expect(publication(p, lower, onRamps)).toMatchObject({ scoredWeight: 62, meets: false });
    expect(nullPolicy(p, lower, onRamps)).toBe('not_fully_rated');
  });

  it('follows the weighting in use: cost weighted 40 and unscored drops a product below 70 %', () => {
    const p = product('on-ramps/no-cost', without('cost'));
    expect(nullPolicy(p, ON_RAMP_WEIGHTS, onRamps)).toBe('ranked_with_gap'); // 80 of 100
    const costHeavy = { ...ON_RAMP_WEIGHTS, cost: 40 }; // 80 of 120 = 66.7 %
    expect(publication(p, costHeavy, onRamps)).toMatchObject({
      scoredWeight: 80,
      applicableWeight: 120,
      meets: false,
    });
    expect(rank([p], costHeavy, onRamps).notFullyRated).toEqual([p]);
  });

  it('ignores criteria with weight 0 on both sides of the share', () => {
    const p = product('on-ramps/w0', without('cost'));
    const noCost = { ...ON_RAMP_WEIGHTS, cost: 0 };
    expect(publication(p, noCost, onRamps)).toMatchObject({
      scoredWeight: 80,
      applicableWeight: 80,
      meets: true,
    });
    expect(nullPolicy(p, noCost, onRamps)).toBe('complete');
  });

  it('requires a broker to have crypto access scored, whatever its weight (rule 25)', () => {
    const criteria = [
      'security',
      'control',
      'cost',
      'regulatory',
      'privacy',
      'usability',
      'execution',
      'crypto-access',
    ];
    const brokers = rules({ minRatedShare: 70, requiredCriteria: ['crypto-access'] }, criteria);
    const weights: Weights = {
      security: 20,
      control: 10,
      cost: 20,
      regulatory: 15,
      privacy: 10,
      usability: 10,
      execution: 0,
      'crypto-access': 15,
    };
    // 85 % scored: everything but crypto access.
    const p = product(
      'brokers/b',
      criteria.filter((c) => c !== 'crypto-access'),
      [],
      criteria,
    );
    expect(publication(p, weights, brokers)).toEqual({
      scoredWeight: 85,
      applicableWeight: 100,
      minRatedShare: 70,
      missingRequired: ['crypto-access'],
      meets: false,
    });
    expect(nullPolicy(p, weights, brokers)).toBe('not_fully_rated');
    // A reader who weights crypto access 0 does not lift the requirement.
    const zero = { ...weights, 'crypto-access': 0 };
    expect(nullPolicy(p, zero, brokers)).toBe('not_fully_rated');
    // Scored, it ranks.
    const scored = product('brokers/c', criteria, [], criteria);
    expect(nullPolicy(scored, zero, brokers)).toBe('complete');
  });

  it('keeps every other category exactly as before', () => {
    const p = product('on-ramps/sparse', ['security']);
    expect(publication(p, ON_RAMP_WEIGHTS, plain)).toBeNull();
    expect(rank([p], ON_RAMP_WEIGHTS, plain).ranked).toHaveLength(1);
    expect(overall(p, ON_RAMP_WEIGHTS, plain)).toBe(50);
  });

  it('applies on top of not_fully_rated and of a product with nothing scored', () => {
    const strict: ScoringRules = { ...onRamps, nullPolicy: 'not_fully_rated' };
    const p = product('on-ramps/at-70', without('cost', 'fiat-access'));
    expect(nullPolicy(p, ON_RAMP_WEIGHTS, strict)).toBe('not_fully_rated');
    const empty = product('on-ramps/empty', []);
    expect(publication(empty, ON_RAMP_WEIGHTS, onRamps)).toMatchObject({
      scoredWeight: 0,
      meets: false,
    });
    expect(nullPolicy(empty, ON_RAMP_WEIGHTS, onRamps)).toBe('not_fully_rated');
  });

  it('rejects a malformed threshold', () => {
    const code = (publicationRule: unknown): string | undefined => {
      try {
        nullPolicy(product('on-ramps/x', ON_RAMP_CRITERIA), ON_RAMP_WEIGHTS, {
          ...plain,
          publication: publicationRule as PublicationRule,
        });
      } catch (error) {
        if (error instanceof ScoringError) return error.code;
        throw error;
      }
      return undefined;
    };
    expect(code({ minRatedShare: 70, requiredCriteria: [] })).toBeUndefined();
    expect(code(null)).toBe('invalid_rules');
    expect(code({ minRatedShare: 101, requiredCriteria: [] })).toBe('invalid_rules');
    expect(code({ minRatedShare: -1, requiredCriteria: [] })).toBe('invalid_rules');
    expect(code({ minRatedShare: 70.5, requiredCriteria: [] })).toBe('invalid_rules');
    expect(code({ minRatedShare: 70 })).toBe('invalid_rules');
    expect(code({ minRatedShare: 70, requiredCriteria: ['nope'] })).toBe('unknown_criterion');
    expect(code({ minRatedShare: 70, requiredCriteria: [7] })).toBe('unknown_criterion');
    expect(code({ minRatedShare: 70, requiredCriteria: ['cost', 'cost'] })).toBe('invalid_rules');
  });
});
