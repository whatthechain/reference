import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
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
