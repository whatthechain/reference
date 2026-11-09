// Property tests for the contract in docs/spec/scoring.md §3.
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compareProductIds, rank } from './rank.ts';
import { frontier, nullPolicy, overall, overallConfidence } from './score.ts';
import {
  CONFIDENCE_LEVELS,
  type NullPolicyRule,
  type ProductInput,
  type ScoringRules,
  type Weights,
} from './types.ts';
import { normaliseWeights } from './weights.ts';

const CRITERIA = [
  'security',
  'control',
  'cost',
  'regulatory',
  'privacy',
  'usability',
  'recovery',
  'compatibility',
];

const rulesArb = fc
  .record({
    count: fc.integer({ min: 1, max: CRITERIA.length }),
    nullPolicy: fc.constantFrom<NullPolicyRule>('ranked_with_gap', 'not_fully_rated'),
  })
  .map(({ count, nullPolicy }): ScoringRules => ({
    criteria: CRITERIA.slice(0, count),
    rounding: 'half_even',
    tieBreak: 'product_id_ascii',
    nullPolicy,
    overallConfidence: 'lowest_weighted',
  }));

/** Weights over a subset of the criteria (absent = 0), at least one above 0. */
const weightsArb = (rules: ScoringRules, max = 1000) =>
  fc
    .dictionary(fc.constantFrom(...rules.criteria), fc.integer({ min: 0, max }))
    .filter((weights) => Object.values(weights).some((w) => w > 0));

/** Product ids from all of Unicode, including lone surrogates: the order must not care. */
const idArb = fc.oneof(
  fc.string({ minLength: 1, unit: 'binary' }),
  fc.string({ minLength: 1, unit: 'grapheme-ascii' }).map((s) => `wallets/${s}`),
);

const productArb = (rules: ScoringRules, id: string) =>
  fc
    .record({
      cells: fc.tuple(
        ...rules.criteria.map(() =>
          fc.option(
            fc.record({
              score: fc.integer({ min: 0, max: 100 }),
              label: fc.constantFrom(...CONFIDENCE_LEVELS),
            }),
            { nil: null },
          ),
        ),
      ),
      retired: fc.boolean(),
    })
    .map(({ cells, retired }): ProductInput => {
      const scores: Record<string, number | null> = {};
      const confidence: Record<string, (typeof CONFIDENCE_LEVELS)[number] | null> = {};
      rules.criteria.forEach((criterion, i) => {
        const cell = cells[i] ?? null;
        scores[criterion] = cell === null ? null : cell.score;
        confidence[criterion] = cell === null ? null : cell.label;
      });
      return retired ? { id, scores, confidence, retired } : { id, scores, confidence };
    });

const scenarioArb = rulesArb.chain((rules) =>
  fc.record({
    rules: fc.constant(rules),
    weights: weightsArb(rules),
    products: fc
      .uniqueArray(idArb, { maxLength: 12 })
      .chain((ids) => fc.tuple(...ids.map((id) => productArb(rules, id)))),
    seed: fc.array(fc.nat(), { minLength: 16, maxLength: 16 }),
  }),
);

/** Deterministic Fisher–Yates driven by the generated seed. */
function shuffle<T>(items: readonly T[], seed: readonly number[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = (seed[i % seed.length] ?? 0) % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const reorderKeys = (weights: Weights, seed: readonly number[]): Weights =>
  Object.fromEntries(shuffle(Object.entries(weights), seed));

const scale = (weights: Weights, k: number): Weights =>
  Object.fromEntries(Object.entries(weights).map(([c, w]) => [c, w * k]));

/** Independent reference: exact rational arithmetic in BigInt. */
function referenceOverall(
  product: ProductInput,
  weights: Weights,
  rules: ScoringRules,
): number | null {
  let num = 0n;
  let den = 0n;
  let gap = false;
  for (const c of rules.criteria) {
    const w = BigInt(weights[c] ?? 0);
    const s = product.scores[c] ?? null;
    if (w === 0n) continue;
    if (s === null) {
      gap = true;
      continue;
    }
    num += w * BigInt(s);
    den += w;
  }
  if (den === 0n || (gap && rules.nullPolicy === 'not_fully_rated')) return null;
  let q = num / den;
  const twice = 2n * (num % den);
  if (twice > den || (twice === den && q % 2n === 1n)) q += 1n;
  return Number(q);
}

describe('properties', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('overall matches an independent exact reference', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products }) => {
        for (const product of products) {
          expect(overall(product, weights, rules)).toBe(referenceOverall(product, weights, rules));
        }
      }),
    );
  });

  it('is deterministic', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products }) => {
        const copy = structuredClone(products);
        expect(rank(copy, weights, rules)).toEqual(rank(products, weights, rules));
        expect(frontier(copy, rules)).toEqual(frontier(products, rules));
        expect(normaliseWeights(weights, rules)).toEqual(normaliseWeights(weights, rules));
      }),
    );
  });

  it('does not depend on the key order of the weights', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products, seed }) => {
        const reordered = reorderKeys(weights, seed);
        expect(normaliseWeights(reordered, rules)).toEqual(normaliseWeights(weights, rules));
        expect(rank(products, reordered, rules)).toEqual(rank(products, weights, rules));
        for (const product of products) {
          expect(overall(product, reordered, rules)).toBe(overall(product, weights, rules));
          expect(overallConfidence(product, reordered, rules)).toBe(
            overallConfidence(product, weights, rules),
          );
        }
      }),
    );
  });

  it('does not depend on the order of the products', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products, seed }) => {
        const shuffled = shuffle(products, seed);
        expect(rank(shuffled, weights, rules)).toEqual(rank(products, weights, rules));
        expect(frontier(shuffled, rules)).toEqual(frontier(products, rules));
      }),
    );
  });

  it('is unchanged when all weights are scaled by k', () => {
    fc.assert(
      fc.property(
        scenarioArb,
        fc.integer({ min: 2, max: 1_000_000 }),
        ({ rules, weights, products }, k) => {
          const scaled = scale(weights, k);
          expect(normaliseWeights(scaled, rules)).toEqual(normaliseWeights(weights, rules));
          expect(rank(products, scaled, rules)).toEqual(rank(products, weights, rules));
          for (const product of products) {
            expect(overall(product, scaled, rules)).toBe(overall(product, weights, rules));
          }
        },
      ),
    );
  });

  it('never treats a null as 0', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products }) => {
        for (const product of products) {
          const value = overall(product, weights, rules);
          const weighted = rules.criteria.filter((c) => (weights[c] ?? 0) > 0);
          const gaps = weighted.filter((c) => (product.scores[c] ?? null) === null);
          const scored = weighted.filter((c) => (product.scores[c] ?? null) !== null);
          if (gaps.length > 0 && rules.nullPolicy === 'not_fully_rated') {
            expect(value).toBeNull();
            continue;
          }
          if (scored.length === 0) {
            expect(value).toBeNull();
            continue;
          }
          // The overall stays within the scores that exist: a null counted as 0 would pull it down.
          const present = scored.map((c) => product.scores[c] as number);
          expect(value).toBeGreaterThanOrEqual(Math.min(...present));
          expect(value).toBeLessThanOrEqual(Math.max(...present));
          // A gap behaves exactly like a criterion with weight 0.
          if (gaps.length > 0) {
            const without = Object.fromEntries(
              weighted.filter((c) => !gaps.includes(c)).map((c) => [c, weights[c] as number]),
            );
            expect(value).toBe(overall(product, without, rules));
          }
        }
      }),
    );
  });

  it('ranks in a strict total order by overall desc, then id by code units', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products }) => {
        const { ranked, notFullyRated } = rank(products, weights, rules);
        for (let i = 1; i < ranked.length; i++) {
          const a = ranked[i - 1]!;
          const b = ranked[i]!;
          expect(a.overall > b.overall || (a.overall === b.overall && a.id < b.id)).toBe(true);
        }
        for (let i = 1; i < notFullyRated.length; i++) {
          expect(compareProductIds(notFullyRated[i - 1]!.id, notFullyRated[i]!.id)).toBe(-1);
        }
        // Every non-retired product appears exactly once, in the list its null policy says.
        const active = products.filter((p) => p.retired !== true);
        expect(ranked.length + notFullyRated.length).toBe(active.length);
        for (const entry of ranked) {
          const product = active.find((p) => p.id === entry.id)!;
          expect(entry.overall).toBe(overall(product, weights, rules));
          expect(nullPolicy(product, weights, rules)).toBe(
            entry.gaps.length === 0 ? 'complete' : 'ranked_with_gap',
          );
        }
        for (const product of notFullyRated) {
          expect(nullPolicy(product, weights, rules)).toBe('not_fully_rated');
          expect(overall(product, weights, rules)).toBeNull();
          expect(overallConfidence(product, weights, rules)).toBeNull();
        }
      }),
    );
  });

  it('never consults the locale', () => {
    vi.spyOn(String.prototype, 'localeCompare').mockImplementation(() => {
      throw new Error('localeCompare used');
    });
    vi.spyOn(Intl, 'Collator').mockImplementation(() => {
      throw new Error('Intl.Collator used');
    });
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products }) => {
        rank(products, weights, rules);
      }),
      { numRuns: 50 },
    );
  });

  it('normaliseWeights sums to 100, stays within one point of the exact share and is idempotent', () => {
    fc.assert(
      fc.property(
        rulesArb.chain((rules) => fc.tuple(fc.constant(rules), weightsArb(rules, 1_000_000_000))),
        ([rules, weights]) => {
          const normalised = normaliseWeights(weights, rules);
          const values = Object.values(normalised);
          expect(values.reduce((a, b) => a + b, 0)).toBe(100);
          const sum = Object.values(weights).reduce((a, b) => a + b, 0);
          for (const c of rules.criteria) {
            const w = weights[c] ?? 0;
            const n = normalised[c]!;
            expect(Number.isInteger(n) && n >= 0).toBe(true);
            // |n − 100·w/Σw| < 1, in integers: |n·Σw − 100·w| < Σw.
            expect(Math.abs(n * sum - 100 * w)).toBeLessThan(sum);
            if (w === 0) expect(n).toBe(0);
          }
          expect(normaliseWeights(normalised, rules)).toEqual(normalised);
        },
      ),
    );
  });

  it('overallConfidence is the lowest label among weighted, scored criteria', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products }) => {
        for (const product of products) {
          const label = overallConfidence(product, weights, rules);
          if (overall(product, weights, rules) === null) {
            expect(label).toBeNull();
            continue;
          }
          const labels = rules.criteria
            .filter((c) => (weights[c] ?? 0) > 0 && (product.scores[c] ?? null) !== null)
            .map((c) => CONFIDENCE_LEVELS.indexOf(product.confidence[c]!));
          expect(label).toBe(CONFIDENCE_LEVELS[Math.max(...labels)]);
        }
      }),
    );
  });

  it('a threshold of 0 with nothing required ranks byte-identically to no threshold', () => {
    fc.assert(
      fc.property(scenarioArb, ({ rules, weights, products }) => {
        const zero: ScoringRules = {
          ...rules,
          publication: { minRatedShare: 0, requiredCriteria: [] },
        };
        expect(JSON.stringify(rank(products, weights, zero))).toBe(
          JSON.stringify(rank(products, weights, rules)),
        );
        for (const product of products) {
          expect(nullPolicy(product, weights, zero)).toBe(nullPolicy(product, weights, rules));
        }
      }),
    );
  });

  it('the publication threshold matches an independent exact reference', () => {
    const thresholdArb = scenarioArb.chain((scenario) =>
      fc.record({
        scenario: fc.constant(scenario),
        share: fc.integer({ min: 0, max: 100 }),
        required: fc.subarray([...scenario.rules.criteria], {
          maxLength: Math.min(2, scenario.rules.criteria.length),
        }),
      }),
    );
    fc.assert(
      fc.property(thresholdArb, ({ scenario: { rules, weights, products }, share, required }) => {
        const withThreshold: ScoringRules = {
          ...rules,
          publication: { minRatedShare: share, requiredCriteria: required },
        };
        const ranking = rank(products, weights, withThreshold);
        for (const product of products) {
          let scored = 0n;
          let applicable = 0n;
          for (const c of rules.criteria) {
            const w = BigInt(weights[c] ?? 0);
            if (w === 0n) continue;
            applicable += w;
            if ((product.scores[c] ?? null) !== null) scored += w;
          }
          const meets =
            required.every((c) => (product.scores[c] ?? null) !== null) &&
            scored * 100n >= BigInt(share) * applicable;
          const expected = meets ? referenceOverall(product, weights, rules) : null;
          expect(overall(product, weights, withThreshold)).toBe(expected);
          if (product.retired === true) continue;
          const listed = ranking.ranked.some((entry) => entry.id === product.id);
          expect(listed).toBe(expected !== null);
        }
      }),
    );
  });
});
