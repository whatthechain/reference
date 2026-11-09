import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  aggregateSubScores,
  defaultWeights,
  formatPath,
  parseAssessment,
  parseMethodVersion,
  parseProduct,
  SchemaError,
  toProductInput,
  toScoringRules,
} from './index.ts';
import { APPENDIX_A_ASSESSMENT, CRITERIA, methodSample, PRODUCT_A } from './samples.test-data.ts';

const method = parseMethodVersion(methodSample());
const product = parseProduct(PRODUCT_A);
const assessment = parseAssessment(parse(APPENDIX_A_ASSESSMENT));

function schemaError(run: () => unknown): SchemaError {
  try {
    run();
  } catch (error) {
    if (error instanceof SchemaError) return error;
    throw error;
  }
  throw new Error('expected a SchemaError');
}

describe('toScoringRules and defaultWeights', () => {
  it('maps the method rules to the core', () => {
    expect(toScoringRules(method, 'hardware-wallets')).toEqual({
      criteria: [...CRITERIA],
      rounding: 'half_even',
      tieBreak: 'product_id_ascii',
      nullPolicy: 'ranked_with_gap',
      overallConfidence: 'lowest_weighted',
    });
  });

  it('returns the default weights in method order', () => {
    expect(Object.keys(defaultWeights(method, 'hardware-wallets'))).toEqual([...CRITERIA]);
    expect(defaultWeights(method, 'hardware-wallets')['compatibility']).toBe(15);
  });

  it('names the known categories when one is missing', () => {
    const error = schemaError(() => toScoringRules(method, 'exchanges'));
    expect(error.message).toBe(
      'method 1.0.0: catalogues: method 1.0.0 has no catalogue for "exchanges" (has: hardware-wallets)',
    );
    expect(() => defaultWeights(method, 'toString')).toThrow(SchemaError);
  });
});

describe('toProductInput', () => {
  it('maps an assessment as written without a method', () => {
    expect(toProductInput(product, assessment)).toEqual({
      id: 'hardware-wallets/example-a',
      scores: { security: 94, privacy: 78, recovery: null },
      confidence: { security: 'high', privacy: 'medium', recovery: null },
      retired: false,
    });
  });

  it('fills every criterion the assessment omits with null under a method, in method order', () => {
    const input = toProductInput({ ...product, retired: true }, assessment, method);
    expect(Object.keys(input.scores)).toEqual([...CRITERIA]);
    expect(input.scores).toEqual({
      security: 94,
      control: null,
      cost: null,
      regulatory: null,
      privacy: 78,
      usability: null,
      recovery: null,
      compatibility: null,
    });
    expect(input.confidence['control']).toBeNull();
    expect(input.retired).toBe(true);
  });

  it('keeps a score of 0 as 0', () => {
    const zero = parseAssessment({
      ...assessment,
      criteria: { cost: { score: 0, confidence: 'high', rationale: 'Most expensive.' } },
    });
    expect(toProductInput(product, zero, method).scores['cost']).toBe(0);
  });

  it('accepts sub-scores within the scale', () => {
    const withSub = parseAssessment({
      ...assessment,
      criteria: {
        security: {
          ...assessment.criteria['security'],
          sub_scores: { 'secure-element': 1000, audits: null },
        },
      },
    });
    expect(toProductInput(product, withSub, method).scores['security']).toBe(94);
  });

  it('reports every mismatch with the product, the method and the catalogue', () => {
    const bad = parseAssessment({
      product_id: 'hardware-wallets/example-b',
      method_version: '1.1.0',
      criteria: {
        fees: { score: 50, confidence: 'low', rationale: 'x' },
        cost: { score: 50, confidence: 'low', rationale: 'x', sub_scores: { a: 1 } },
        security: {
          score: 90,
          confidence: 'high',
          rationale: 'x',
          sub_scores: { 'secure-element': 1001, tamper: 5 },
        },
        privacy: { score: 70, confidence: 'medium', rationale: 'x' },
      },
    });
    const error = schemaError(() => toProductInput(product, bad, method));
    expect(error.source).toBe('assessment hardware-wallets/example-b');
    expect(error.issues).toEqual([
      { path: 'product_id', message: 'does not match product "hardware-wallets/example-a"' },
      { path: 'method_version', message: 'is 1.1.0, expected 1.0.0' },
      { path: 'criteria.fees', message: 'unknown criterion for hardware-wallets in method 1.0.0' },
      { path: 'criteria.cost.sub_scores', message: 'criterion cost has no sub-criteria' },
      { path: 'criteria.security.sub_scores.secure-element', message: 'must be at most 1000' },
      { path: 'criteria.security.sub_scores.tamper', message: 'unknown sub-criterion' },
    ]);
    expect(() => toProductInput(product, bad)).toThrow('product_id: does not match product');
  });

  it('rejects a product whose category has no catalogue', () => {
    const mobile = parseProduct({
      id: 'mobile-wallets/example-c',
      category: 'mobile-wallets',
      name: 'Mobile C',
    });
    const forMobile = parseAssessment({ ...assessment, product_id: 'mobile-wallets/example-c' });
    expect(() => toProductInput(mobile, forMobile, method)).toThrow(
      'has no catalogue for "mobile-wallets"',
    );
  });
});

describe('formatPath', () => {
  it('formats document, keys, indexes and keys that need quoting', () => {
    expect(formatPath([])).toBe('(root)');
    expect(formatPath(['criteria', 'recovery', 'score'])).toBe('criteria.recovery.score');
    expect(formatPath(['items', 0, 'id'])).toBe('items[0].id');
    expect(formatPath([0])).toBe('[0]');
    expect(formatPath(['products', 'hardware-wallets/example-a'])).toBe(
      'products["hardware-wallets/example-a"]',
    );
    expect(formatPath([Symbol.for('x')])).toBe('["Symbol(x)"]');
  });
});

describe('anchors and weighted_mean (method 1.2.0)', () => {
  const anchors = [
    { score: 0, description: 'None.' },
    { score: 500, description: 'Some.' },
    { score: 1000, description: 'All.' },
  ];
  function anchoredMethod() {
    const raw = methodSample();
    const criteria = raw.catalogues['hardware-wallets']?.criteria ?? [];
    const security = criteria.find((criterion) => criterion.id === 'security');
    if (security?.sub_criteria === undefined)
      throw new Error('fixture has no security sub-criteria');
    Object.assign(security.sub_criteria, { aggregation: 'weighted_mean', min_rated_weight: 50 });
    security.sub_criteria.items = security.sub_criteria.items.map((item, i) => ({
      ...item,
      weight: i === 0 ? 60 : 40,
      anchors,
    }));
    const recovery = criteria.find((criterion) => criterion.id === 'recovery');
    Object.assign(recovery ?? {}, {
      anchors: [
        { score: 0, description: 'No backup.' },
        { score: 50, description: 'Seed only.' },
        { score: 100, description: 'Seed and Shamir.' },
      ],
    });
    return parseMethodVersion(raw);
  }
  const anchored = anchoredMethod();
  const assess = (security: object, recovery: object = { score: null, confidence: null }) =>
    parseAssessment({
      product_id: 'hardware-wallets/example-a',
      method_version: '1.0.0',
      criteria: {
        security: { rationale: 'R.', ...security },
        recovery: { rationale: 'R.', ...recovery },
      },
    });
  const issues = (a: ReturnType<typeof assess>) =>
    schemaError(() => toProductInput(product, a, anchored)).issues;

  it('computes the weighted mean with integer arithmetic and half-even rounding', () => {
    const sub = anchored.catalogues['hardware-wallets']?.criteria[0]?.sub_criteria;
    if (sub === undefined) throw new Error('no sub-criteria');
    expect(aggregateSubScores(sub, { 'secure-element': 1000, audits: 500 })).toEqual({
      score: 80,
      partial: false,
      highest: 1000,
      ratedWeight: 100,
      applicableWeight: 100,
    });
    expect(aggregateSubScores(sub, { 'secure-element': 500, audits: null })).toEqual({
      score: 50,
      partial: false,
      highest: 500,
      ratedWeight: 60,
      applicableWeight: 100,
    });
    expect(aggregateSubScores(sub, { 'secure-element': null, audits: 1000 })).toEqual({
      score: null,
      partial: false,
      highest: 1000,
      ratedWeight: 40,
      applicableWeight: 100,
    });
  });

  it('accepts a score that equals the weighted mean of anchored sub-scores', () => {
    const ok = assess(
      { score: 80, confidence: 'high', sub_scores: { 'secure-element': 1000, audits: 500 } },
      { score: 50, confidence: 'medium' },
    );
    expect(toProductInput(product, ok, anchored).scores).toMatchObject({
      security: 80,
      recovery: 50,
    });
  });

  it('rejects a score that differs from the weighted mean', () => {
    expect(
      issues(
        assess({
          score: 81,
          confidence: 'high',
          sub_scores: { 'secure-element': 1000, audits: 500 },
        }),
      ),
    ).toEqual([
      {
        path: 'criteria.security.score',
        message: 'is 81, but the weighted mean of the sub-scores is 80',
      },
    ]);
  });

  it('rejects sub-scores and criterion scores off the anchors', () => {
    expect(
      issues(
        assess(
          { score: 82, confidence: 'high', sub_scores: { 'secure-element': 1000, audits: 550 } },
          { score: 60, confidence: 'medium' },
        ),
      ).map((issue) => issue.path),
    ).toEqual(['criteria.security.sub_scores.audits', 'criteria.recovery.score']);
  });

  it('requires every sub-criterion to be listed and sub-scores for a score', () => {
    expect(
      issues(assess({ score: 100, confidence: 'high', sub_scores: { 'secure-element': 1000 } }))[0]
        ?.message,
    ).toBe('list every sub-criterion, null when not rated (missing: audits)');
    expect(issues(assess({ score: 100, confidence: 'high' }))[0]?.path).toBe(
      'criteria.security.sub_scores',
    );
  });

  it('applies the minimum rated weight in both directions', () => {
    expect(
      issues(
        assess({
          score: 100,
          confidence: 'low',
          sub_scores: { 'secure-element': null, audits: 1000 },
        }),
      )[0]?.message,
    ).toBe('must be null: the rated sub-criteria carry weight 40, less than 50');
    expect(
      issues(
        assess({
          score: null,
          confidence: null,
          sub_scores: { 'secure-element': 500, audits: null },
        }),
      )[0]?.message,
    ).toBe('is null, but the rated sub-criteria carry weight 60 (at least 50): the score is 50');
  });

  it('caps the confidence below high while a sub-criterion is not rated', () => {
    expect(
      issues(
        assess({
          score: 50,
          confidence: 'high',
          sub_scores: { 'secure-element': 500, audits: null },
        }),
      ),
    ).toEqual([
      {
        path: 'criteria.security.confidence',
        message: 'cannot be high while a sub-criterion is not rated',
      },
    ]);
  });
});

describe('not applicable (method 1.5.0, rule 8)', () => {
  const anchors = [0, 25, 50, 75, 100].map((score) => ({ score, description: 'Anchor.' }));
  const sub = (min: number, items: readonly (readonly [string, number])[]) => ({
    scale: 100,
    aggregation: 'weighted_mean' as const,
    min_rated_weight: min,
    items: items.map(([id, weight]) => ({ id, name: id, description: 'Sub.', weight, anchors })),
  });
  const SUBS = {
    'fiat-access': sub(60, [
      ['sepa', 40],
      ['cards', 20],
      ['local-rails', 40],
    ]),
    security: sub(60, [
      ['custody-model', 30],
      ['proof-of-reserves', 25],
      ['incidents', 30],
      ['protection-mechanisms', 15],
    ]),
    cost: sub(60, [
      ['trading-fees', 45],
      ['deposit-withdrawal-fees', 20],
      ['spread', 35],
    ]),
    usability: sub(50, [
      ['onboarding', 25],
      ['interface', 30],
      ['support', 25],
      ['transparency', 20],
    ]),
  };
  const methodAt = (version: string) =>
    parseMethodVersion({
      version,
      rules: method.rules,
      catalogues: {
        exchanges: {
          criteria: [
            ...Object.entries(SUBS).map(([id, sub_criteria]) => ({
              id,
              name: id,
              description: 'Criterion.',
              sub_criteria,
            })),
            { id: 'regulatory', name: 'Regulatory', description: 'No sub-criteria.' },
          ],
          default_weights: {
            'fiat-access': 20,
            security: 40,
            cost: 20,
            usability: 10,
            regulatory: 10,
          },
        },
      },
    });
  const v15 = methodAt('1.5.0');
  const v14 = methodAt('1.4.0');
  const exchange = parseProduct({ id: 'exchanges/x', category: 'exchanges', name: 'X' });
  const assess = (criteria: object, version = '1.5.0') =>
    parseAssessment({ product_id: 'exchanges/x', method_version: version, criteria });
  const issuesOf = (criteria: object, m = v15) =>
    schemaError(() => toProductInput(exchange, assess(criteria, m.version), m)).issues;
  const ofSub = (id: keyof typeof SUBS) =>
    SUBS[id] as unknown as Parameters<typeof aggregateSubScores>[0];

  it.each([
    [
      'fiat access in the euro area',
      'fiat-access',
      { sepa: 75, cards: null, 'local-rails': 'na' },
      75,
      40,
      60,
    ],
    [
      'nothing on cards and SEPA',
      'fiat-access',
      { sepa: null, cards: null, 'local-rails': 'na' },
      null,
      0,
      60,
    ],
    [
      'security without crypto withdrawals',
      'security',
      {
        'custody-model': 25,
        'proof-of-reserves': 0,
        incidents: null,
        'protection-mechanisms': 'na',
      },
      14,
      55,
      85,
    ],
    [
      'cost, closed to new customers',
      'cost',
      { 'trading-fees': 'na', 'deposit-withdrawal-fees': 'na', spread: 'na' },
      null,
      0,
      0,
    ],
    [
      'usability below 50 %',
      'usability',
      { onboarding: 'na', interface: null, support: null, transparency: 25 },
      null,
      20,
      75,
    ],
  ] as const)('%s', (_, criterion, subScores, score, ratedWeight, applicableWeight) => {
    const rated = Object.values(subScores).filter((value) => typeof value === 'number');
    expect(aggregateSubScores(ofSub(criterion), subScores)).toEqual({
      score,
      partial: false,
      highest: rated.length === 0 ? null : Math.max(...rated),
      ratedWeight,
      applicableWeight,
    });
  });

  it('keeps the 1.4.0 arithmetic without na', () => {
    expect(
      aggregateSubScores(ofSub('fiat-access'), { sepa: 75, cards: null, 'local-rails': 50 }),
    ).toEqual({
      score: 62, // 5000 / 80 = 62.5, half even
      partial: false,
      highest: 75,
      ratedWeight: 80,
      applicableWeight: 100,
    });
  });

  const closed = {
    applicable: false,
    score: null,
    confidence: null,
    rationale: 'Closed to new retail customers.',
    sub_scores: { 'trading-fees': 'na', 'deposit-withdrawal-fees': 'na', spread: 'na' },
  };

  it('maps a 1.5.0 assessment with na and a criterion that does not apply', () => {
    const input = toProductInput(
      exchange,
      assess({
        'fiat-access': {
          score: 75,
          confidence: 'medium',
          rationale: 'R.',
          sub_scores: { sepa: 75, cards: null, 'local-rails': 'na' },
        },
        security: {
          score: 14,
          confidence: 'medium',
          rationale: 'R.',
          sub_scores: {
            'custody-model': 25,
            'proof-of-reserves': 0,
            incidents: null,
            'protection-mechanisms': 'na',
          },
        },
        cost: closed,
        usability: {
          score: null,
          confidence: null,
          sub_scores: { onboarding: 'na', interface: null, support: null, transparency: 25 },
        },
      }),
      v15,
    );
    expect(input.scores).toEqual({
      'fiat-access': 75,
      security: 14,
      cost: null,
      usability: null,
      regulatory: null,
    });
    expect(input.notApplicable).toEqual(['cost']);
  });

  it('leaves notApplicable out when every criterion applies, also without a method', () => {
    const plain = assess({ regulatory: { score: 50, confidence: 'low', rationale: 'R.' } });
    expect(toProductInput(exchange, plain, v15)).not.toHaveProperty('notApplicable');
    expect(toProductInput(exchange, assess({ cost: closed })).notApplicable).toEqual(['cost']);
  });

  it('measures the minimum against the weight that applies, in both directions', () => {
    expect(
      issuesOf({
        usability: {
          score: 25,
          confidence: 'low',
          rationale: 'R.',
          sub_scores: { onboarding: 'na', interface: null, support: null, transparency: 25 },
        },
      }),
    ).toEqual([
      {
        path: 'criteria.usability.score',
        message:
          'must be null: the rated sub-criteria carry 20 of the 75 that apply, less than 50 %',
      },
    ]);
    expect(
      issuesOf({
        'fiat-access': {
          score: null,
          confidence: null,
          sub_scores: { sepa: 75, cards: null, 'local-rails': 'na' },
        },
      }),
    ).toEqual([
      {
        path: 'criteria.fiat-access.score',
        message:
          'is null, but the rated sub-criteria carry 40 of the 60 that apply (at least 60 %): the score is 75',
      },
    ]);
  });

  it('caps the confidence below high only while a sub-criterion that applies is not rated', () => {
    const fiat = (cards: number | null) => ({
      'fiat-access': {
        score: cards === null ? 75 : 75,
        confidence: 'high',
        rationale: 'R.',
        sub_scores: { sepa: 75, cards, 'local-rails': 'na' },
      },
    });
    expect(issuesOf(fiat(null))).toEqual([
      {
        path: 'criteria.fiat-access.confidence',
        message: 'cannot be high while a sub-criterion that applies is not rated',
      },
    ]);
    expect(toProductInput(exchange, assess(fiat(75)), v15).scores['fiat-access']).toBe(75);
  });

  it('requires applicable: false exactly when no sub-criterion applies', () => {
    expect(issuesOf({ cost: { ...closed, applicable: undefined, rationale: 'R.' } })).toEqual([
      {
        path: 'criteria.cost.applicable',
        message: 'no sub-criterion applies: the criterion must be applicable: false',
      },
    ]);
    expect(
      issuesOf({
        cost: {
          ...closed,
          sub_scores: { 'trading-fees': 'na', 'deposit-withdrawal-fees': null, spread: 'na' },
        },
      }),
    ).toEqual([
      {
        path: 'criteria.cost.applicable',
        message: 'applicable: false needs every sub-criterion to be na',
      },
    ]);
    expect(issuesOf({ cost: { ...closed, sub_scores: undefined } })).toEqual([
      {
        path: 'criteria.cost.sub_scores',
        message: 'required: applicable: false needs every sub-criterion to be na',
      },
    ]);
    expect(issuesOf({ regulatory: { ...closed, sub_scores: undefined } })).toEqual([
      {
        path: 'criteria.regulatory.applicable',
        message: 'only a criterion with sub-criteria can be not applicable (rule 8)',
      },
    ]);
  });

  it('refuses applicable: false where the sub-scores are not aggregated', () => {
    const judged = parseAssessment({
      ...assessment,
      method_version: '1.5.0',
      criteria: { security: { ...closed, sub_scores: { 'secure-element': 'na', audits: 'na' } } },
    });
    expect(schemaError(() => toProductInput(product, judged, method)).issues).toContainEqual({
      path: 'criteria.security.applicable',
      message: 'only a criterion whose sub-scores are aggregated can be not applicable (rule 8)',
    });
  });

  it('refuses na and applicable: false before method 1.5.0', () => {
    expect(
      issuesOf(
        {
          'fiat-access': {
            score: 75,
            confidence: 'medium',
            rationale: 'R.',
            sub_scores: { sepa: 75, cards: null, 'local-rails': 'na' },
          },
          cost: closed,
        },
        v14,
      ).filter((issue) => issue.message.includes('needs method')),
    ).toEqual([
      {
        path: 'criteria.fiat-access.sub_scores.local-rails',
        message: '"na" needs method 1.5.0 or later (assessment is 1.4.0)',
      },
      {
        path: 'criteria.cost.applicable',
        message: 'needs method 1.5.0 or later (assessment is 1.4.0)',
      },
      {
        path: 'criteria.cost.sub_scores.trading-fees',
        message: '"na" needs method 1.5.0 or later (assessment is 1.4.0)',
      },
      {
        path: 'criteria.cost.sub_scores.deposit-withdrawal-fees',
        message: '"na" needs method 1.5.0 or later (assessment is 1.4.0)',
      },
      {
        path: 'criteria.cost.sub_scores.spread',
        message: '"na" needs method 1.5.0 or later (assessment is 1.4.0)',
      },
    ]);
    expect(() => toProductInput(exchange, assess({ cost: closed }, '1.4.0'))).toThrow(
      'needs method 1.5.0 or later',
    );
  });

  it('accepts a 1.5.0 pre-release build only from the release on', () => {
    expect(() => toProductInput(exchange, assess({ cost: closed }, '1.5.0-rc.1'))).toThrow(
      'needs method 1.5.0 or later (assessment is 1.5.0-rc.1)',
    );
    expect(
      toProductInput(exchange, assess({ cost: closed }, '1.5.0+fixture')).notApplicable,
    ).toEqual(['cost']);
  });
});
