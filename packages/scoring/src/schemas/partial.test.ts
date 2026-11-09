// Method 1.5.0 catalogue keys: the publication threshold and weak partial criteria (on-ramps,
// decisions of 2026-11-07 and 2026-11-08; brokers, rule 25).
import { describe, expect, it } from 'vitest';
import { aggregateSubScores, toProductInput, toScoringRules, type SubScore } from './adapters.ts';
import { SchemaError } from './errors.ts';
import { parseAssessment, parseMethodVersion, parseProduct } from './index.ts';

const anchors = [0, 25, 50, 75, 100].map((score) => ({ score, description: 'Anchor.' }));
const control = {
  scale: 100,
  aggregation: 'weighted_mean' as const,
  min_rated_weight: 60,
  items: (
    [
      ['on-chain-withdrawal', 35],
      ['limits', 20],
      ['waiting-times', 20],
      ['freeze-policy', 25],
    ] as const
  ).map(([id, weight]) => ({ id, name: id, description: 'Sub.', weight, anchors })),
};

const RULES = {
  rounding: 'half_even',
  tie_break: 'product_id_ascii',
  null_policy: 'ranked_with_gap',
  overall_confidence: 'lowest_weighted',
} as const;

const catalogue = (extra: object = {}) => ({
  criteria: [
    { id: 'control', name: 'Control', description: 'Criterion.', sub_criteria: control },
    { id: 'security', name: 'Security', description: 'No sub-criteria.' },
    { id: 'crypto-access', name: 'Crypto access', description: 'No sub-criteria.' },
  ],
  default_weights: { control: 40, security: 40, 'crypto-access': 20 },
  ...extra,
});

const ON_RAMPS = {
  publication: { min_rated_share: 70 },
  partial_low_scores_count_up_to: 50,
};

const methodWith = (extra: object, version = '1.5.0') =>
  parseMethodVersion({ version, rules: RULES, catalogues: { 'on-ramps': catalogue(extra) } });

const issuesOfMethod = (extra: object, version = '1.5.0') => {
  try {
    methodWith(extra, version);
  } catch (error) {
    if (error instanceof SchemaError) return error.issues;
    throw error;
  }
  return [];
};

const v15 = methodWith(ON_RAMPS);
const plain = methodWith({});
const product = parseProduct({ id: 'on-ramps/x', category: 'on-ramps', name: 'X' });
const assess = (entry: object) =>
  parseAssessment({
    product_id: 'on-ramps/x',
    method_version: '1.5.0',
    criteria: { control: entry, security: { score: 50, confidence: 'low', rationale: 'R.' } },
  });
const issuesOf = (entry: object, method = v15) => {
  try {
    toProductInput(product, assess(entry), method);
  } catch (error) {
    if (error instanceof SchemaError) return error.issues;
    throw error;
  }
  return [];
};

const subs = (
  onChain: SubScore,
  limits: SubScore,
  waiting: SubScore = null,
  freeze: SubScore = null,
) => ({
  'on-chain-withdrawal': onChain,
  limits,
  'waiting-times': waiting,
  'freeze-policy': freeze,
});

describe('catalogue keys', () => {
  it('accepts both keys in 1.5.0 and passes the threshold to the core', () => {
    expect(toScoringRules(v15, 'on-ramps').publication).toEqual({
      minRatedShare: 70,
      requiredCriteria: [],
    });
    const brokers = methodWith({
      publication: { min_rated_share: 70, required_criteria: ['crypto-access'] },
    });
    expect(toScoringRules(brokers, 'on-ramps').publication).toEqual({
      minRatedShare: 70,
      requiredCriteria: ['crypto-access'],
    });
  });

  it('leaves a catalogue without the keys exactly as before', () => {
    const rules = toScoringRules(plain, 'on-ramps');
    expect(Object.hasOwn(rules, 'publication')).toBe(false);
    expect(Object.keys(rules)).toEqual([
      'criteria',
      'rounding',
      'tieBreak',
      'nullPolicy',
      'overallConfidence',
    ]);
  });

  it('rejects the keys before 1.5.0', () => {
    expect(issuesOfMethod(ON_RAMPS, '1.4.0').map((issue) => issue.path)).toEqual([
      'catalogues.on-ramps.publication',
      'catalogues.on-ramps.partial_low_scores_count_up_to',
    ]);
  });

  it('rejects unknown, repeated and out-of-range values', () => {
    const messages = (extra: object) => issuesOfMethod(extra).map((issue) => issue.message);
    expect(messages({ publication: { min_rated_share: 70, required_criteria: ['nope'] } })).toEqual(
      ['unknown criterion "nope"'],
    );
    expect(
      messages({ publication: { min_rated_share: 70, required_criteria: ['control', 'control'] } }),
    ).toEqual(['listed twice']);
    expect(issuesOfMethod({ publication: { min_rated_share: 0 } })).not.toEqual([]);
    expect(issuesOfMethod({ publication: { min_rated_share: 101 } })).not.toEqual([]);
    expect(issuesOfMethod({ publication: { min_rated_share: 70, extra: 1 } })).not.toEqual([]);
    expect(messages({ partial_low_scores_count_up_to: 100 })).toEqual([
      'must be below the sub-criterion scale of control (100)',
    ]);
  });

  it('rejects a cap in a catalogue without aggregated sub-criteria', () => {
    const issues = (() => {
      try {
        parseMethodVersion({
          version: '1.5.0',
          rules: RULES,
          catalogues: {
            flat: {
              criteria: [{ id: 'security', name: 'S', description: 'D.' }],
              default_weights: { security: 100 },
              partial_low_scores_count_up_to: 50,
            },
          },
        });
      } catch (error) {
        if (error instanceof SchemaError) return error.issues;
        throw error;
      }
      return [];
    })();
    expect(issues.map((issue) => issue.message)).toEqual([
      'only for a catalogue with aggregated sub-criteria (aggregation: weighted_mean)',
    ]);
  });
});

describe('weak partial criteria (aggregateSubScores)', () => {
  const sub = v15.catalogues['on-ramps']?.criteria[0]?.sub_criteria;
  if (sub === undefined) throw new Error('no sub-criteria');

  it.each([
    ['weak partial control (Push): 55 of 100 below 60', subs(25, 25), 25, true],
    ['strong partial: a rated sub-score above 50', subs(75, 25), null, false],
    ['partial with a 50', subs(50, 50), 50, true],
    ['minimum met: 75 of 100', subs(25, 25, 25), 25, false],
    ['nothing rated', subs(null, null), null, false],
  ] as const)('%s', (_, values, score, partial) => {
    expect(aggregateSubScores(sub, values, 50)).toMatchObject({ score, partial });
  });

  it('rounds half even like the full aggregation: (35·0 + 20·25) / 55 = 9.09', () => {
    expect(aggregateSubScores(sub, subs(0, 25), 50)).toMatchObject({ score: 9, partial: true });
  });

  it('scores nothing below the minimum without a cap', () => {
    expect(aggregateSubScores(sub, subs(25, 25))).toMatchObject({ score: null, partial: false });
  });

  it('leaves na out of the applicable weight', () => {
    // 35 of the 75 that apply is below 60 %; the rated sub-score is at most 50.
    expect(aggregateSubScores(sub, subs(25, null, null, 'na'), 50)).toMatchObject({
      score: 25,
      partial: true,
      ratedWeight: 35,
      applicableWeight: 75,
    });
  });
});

describe('weak partial criteria (release check)', () => {
  const partial = { sub_scores: subs(25, 25), rationale: 'R.' };

  it('accepts the weighted mean at confidence low with partial: true', () => {
    expect(issuesOf({ ...partial, score: 25, confidence: 'low', partial: true })).toEqual([]);
    const input = toProductInput(
      product,
      assess({ ...partial, score: 25, confidence: 'low', partial: true }),
      v15,
    );
    expect(input.scores['control']).toBe(25);
    expect(input.confidence['control']).toBe('low');
  });

  it('names the case when the score is left null', () => {
    expect(issuesOf({ ...partial, score: null, confidence: null })).toEqual([
      {
        path: 'criteria.control.score',
        message:
          'is null, but the criterion is scored below the minimum share: every rated sub-score is at most 50 (the rated sub-criteria carry weight 55, less than 60): the score is 25, confidence low, partial: true',
      },
    ]);
  });

  it('requires confidence low and the marker', () => {
    expect(issuesOf({ ...partial, score: 25, confidence: 'medium' })).toEqual([
      {
        path: 'criteria.control.partial',
        message:
          'required: the criterion is scored below the minimum share: every rated sub-score is at most 50',
      },
      {
        path: 'criteria.control.confidence',
        message:
          'must be low: the criterion is scored below the minimum share: every rated sub-score is at most 50',
      },
    ]);
  });

  it('checks the weighted mean', () => {
    expect(issuesOf({ ...partial, score: 50, confidence: 'low', partial: true })).toEqual([
      {
        path: 'criteria.control.score',
        message: 'is 50, but the weighted mean of the sub-scores is 25',
      },
    ]);
  });

  it('keeps a strong partial result null and says why', () => {
    const strong = { sub_scores: subs(75, 25), rationale: 'R.' };
    expect(issuesOf({ ...strong, score: null, confidence: null })).toEqual([]);
    expect(issuesOf({ ...strong, score: 59, confidence: 'low', partial: true })).toEqual([
      {
        path: 'criteria.control.score',
        message:
          'must be null: the rated sub-criteria carry weight 55, less than 60 and the rated sub-score 75 is above 50',
      },
    ]);
  });

  it('rejects the marker where the minimum share is met', () => {
    expect(
      issuesOf({
        sub_scores: subs(25, 25, 25),
        rationale: 'R.',
        score: 25,
        confidence: 'low',
        partial: true,
      }),
    ).toEqual([
      {
        path: 'criteria.control.partial',
        message:
          'only for a criterion scored below the minimum share (partial_low_scores_count_up_to)',
      },
    ]);
  });

  it('rejects the marker on a criterion without aggregated sub-scores', () => {
    const input = parseAssessment({
      product_id: 'on-ramps/x',
      method_version: '1.5.0',
      criteria: {
        security: { score: 50, confidence: 'low', rationale: 'R.', partial: true },
      },
    });
    expect(() => toProductInput(product, input, v15)).toThrow(/partial_low_scores_count_up_to/);
  });

  it('rejects a weak partial score in a catalogue without the cap, as in 1.4.0', () => {
    expect(
      issuesOf({ ...partial, score: 25, confidence: 'low', partial: true }, plain).map(
        (issue) => issue.path,
      ),
    ).toEqual(['criteria.control.score']);
    expect(issuesOf({ ...partial, score: null, confidence: null }, plain)).toEqual([]);
  });

  it('rejects partial: false', () => {
    expect(() => assess({ ...partial, score: 25, confidence: 'low', partial: false })).toThrow(
      SchemaError,
    );
  });
});
