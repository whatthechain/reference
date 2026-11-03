import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  assessmentSchema,
  evidenceFileSchema,
  parseAssessment,
  parseEvidence,
  parseEvidenceItem,
  parseProduct,
  productSchema,
  validate,
} from './index.ts';
import { APPENDIX_A_ASSESSMENT, PRODUCT_A } from './samples.test-data.ts';

const rated = (extra: Record<string, unknown> = {}) => ({
  score: 80,
  confidence: 'medium',
  rationale: 'Documented.',
  ...extra,
});

const assessment = (criteria: Record<string, unknown>) => ({
  product_id: 'hardware-wallets/example-a',
  method_version: '1.0.0',
  criteria,
});

describe('assessment (architecture, Appendix A)', () => {
  it('parses the Appendix A example verbatim', () => {
    const parsed = parseAssessment(parse(APPENDIX_A_ASSESSMENT), 'assessment.yaml');
    expect(parsed).toEqual({
      product_id: 'hardware-wallets/example-a',
      method_version: '1.0.0',
      criteria: {
        security: {
          score: 94,
          confidence: 'high',
          rationale:
            'Secure element, open-source firmware, two independent audits, no known key-extraction incident.',
          evidence: ['ev-001', 'ev-002', 'ev-007'],
        },
        privacy: {
          score: 78,
          confidence: 'medium',
          rationale:
            'Companion app sends telemetry by default; can be disabled; no address reuse warnings.',
          evidence: ['ev-011'],
        },
        recovery: { score: null, confidence: null },
      },
    });
  });

  it('accepts every confidence label, score 0 and an unassessed criterion with a note', () => {
    for (const confidence of ['high', 'medium', 'low', 'estimate']) {
      expect(
        validate(assessmentSchema, assessment({ cost: rated({ confidence, score: 0 }) })),
      ).toEqual([]);
    }
    const unrated = { score: null, confidence: null, rationale: 'Not tested yet.', evidence: [] };
    expect(validate(assessmentSchema, assessment({ recovery: unrated }))).toEqual([]);
  });

  it('accepts sub-scores (checked against the method by toProductInput)', () => {
    const entry = rated({ sub_scores: { 'secure-element': 900, audits: null } });
    expect(validate(assessmentSchema, assessment({ security: entry }))).toEqual([]);
  });

  it('requires score null exactly when confidence is null', () => {
    expect(
      validate(
        assessmentSchema,
        assessment({ recovery: { score: null, confidence: 'high', rationale: 'x' } }),
      ),
    ).toEqual([
      {
        path: 'criteria.recovery.score',
        message: 'must be set when confidence is set (both are null when not assessed)',
      },
    ]);
    expect(
      validate(assessmentSchema, assessment({ recovery: { score: 5, confidence: null } })),
    ).toEqual([
      { path: 'criteria.recovery.score', message: 'must be null when confidence is null' },
    ]);
    expect(validate(assessmentSchema, assessment({ recovery: { score: null } }))).toEqual([
      {
        path: 'criteria.recovery.confidence',
        message: 'confidence must be high, medium, low, estimate, or null when not assessed',
      },
    ]);
  });

  it('rejects scores outside 0..100, fractions, a missing rationale and bad labels', () => {
    const one = (entry: unknown) => validate(assessmentSchema, assessment({ cost: entry }));
    expect(one(rated({ score: 101 }))).toEqual([
      { path: 'criteria.cost.score', message: 'must be at most 100' },
    ]);
    expect(one(rated({ score: -1 }))).toEqual([
      { path: 'criteria.cost.score', message: 'must be at least 0' },
    ]);
    expect(one(rated({ score: 82.5 }))).toEqual([
      { path: 'criteria.cost.score', message: 'must be an integer' },
    ]);
    expect(one(rated({ score: '82' }))).toEqual([
      { path: 'criteria.cost.score', message: 'must be an integer' },
    ]);
    expect(one({ score: 80, confidence: 'high' })[0]?.path).toBe('criteria.cost.rationale');
    expect(one(rated({ confidence: 'certain' }))[0]?.path).toBe('criteria.cost.confidence');
    expect(one(rated({ evidence: ['ev-1', 'ev-1'] }))).toEqual([
      { path: 'criteria.cost.evidence[1]', message: 'duplicate "ev-1"' },
    ]);
    expect(one(rated({ evidence: ['src-x-y'] }))[0]?.message).toBe('must be ev-<slug>');
    expect(one(rated({ weight: 5 }))).toEqual([
      { path: 'criteria.cost', message: 'unknown key "weight"' },
    ]);
  });

  it('rejects bad ids, a bad method version and an empty criteria map', () => {
    const issues = validate(assessmentSchema, {
      product_id: 'example-a',
      method_version: '1.0',
      criteria: {},
    });
    expect(issues.map((issue) => issue.path)).toEqual(['product_id', 'method_version', 'criteria']);
    expect(validate(assessmentSchema, assessment({ Security: rated() }))[0]?.path).toBe(
      'criteria.Security',
    );
  });
});

describe('product', () => {
  it('parses a product and applies defaults', () => {
    expect(parseProduct(PRODUCT_A)).toEqual({ ...PRODUCT_A, retired: false });
    expect(parseProduct({ ...PRODUCT_A, availability: undefined, retired: true })).toEqual({
      ...PRODUCT_A,
      availability: [],
      retired: true,
    });
  });

  it('requires the id to start with the category', () => {
    expect(validate(productSchema, { ...PRODUCT_A, category: 'mobile-wallets' })).toEqual([
      { path: 'id', message: 'product id must start with its category "mobile-wallets/"' },
    ]);
  });

  it('rejects bad jurisdictions and duplicates', () => {
    expect(validate(productSchema, { ...PRODUCT_A, availability: ['de', 'DE', 'DE'] })).toEqual([
      { path: 'availability[0]', message: 'must be an ISO 3166-1 alpha-2 code in upper case' },
      { path: 'availability[2]', message: 'duplicate "DE"' },
    ]);
  });
});

describe('evidence', () => {
  const item = {
    id: 'ev-001',
    statement: 'Firmware is open source under GPL-3.0.',
    sources: ['src-vendor-firmware-repo'],
    retrieved_on: '2026-09-01',
  };

  it('parses an evidence file from YAML with unquoted dates', () => {
    const file = parse(`product_id: hardware-wallets/example-a
items:
  - id: ev-001
    statement: Firmware is open source under GPL-3.0.
    sources: [src-vendor-firmware-repo]
    retrieved_on: 2026-09-01
    url: https://example.org/firmware
`);
    expect(parseEvidence(file).items[0]).toEqual({ ...item, url: 'https://example.org/firmware' });
  });

  it('requires a source, a valid date and unique ids', () => {
    expect(() => parseEvidenceItem({ ...item, sources: [] })).toThrow(
      'sources: must cite at least one source',
    );
    expect(() => parseEvidenceItem({ ...item, retrieved_on: '01.09.2026' })).toThrow(
      'retrieved_on: must be a date (YYYY-MM-DD)',
    );
    expect(() => parseEvidenceItem({ ...item, url: 'ftp://example.org' })).toThrow(
      'url: must be an http(s) URL',
    );
    expect(
      validate(evidenceFileSchema, {
        product_id: 'hardware-wallets/example-a',
        items: [item, item],
      }),
    ).toEqual([{ path: 'items[1].id', message: 'duplicate id "ev-001"' }]);
  });
});

describe('not applicable in the assessment schema (method 1.5.0)', () => {
  const at = (cost: object) =>
    parseAssessment({ product_id: 'exchanges/x', method_version: '1.5.0', criteria: { cost } });
  const closed = { applicable: false, score: null, confidence: null, rationale: 'Closed.' };

  it('accepts na sub-scores and applicable: false on an unrated criterion', () => {
    expect(at({ ...closed, sub_scores: { spread: 'na', fees: null, x: 25 } }).criteria['cost']).toEqual({
      ...closed,
      sub_scores: { spread: 'na', fees: null, x: 25 },
    });
  });

  it.each([
    ['applicable: true', { ...closed, applicable: true }, 'criteria.cost.applicable'],
    ['no rationale', { ...closed, rationale: undefined }, 'criteria.cost.rationale'],
    ['a score', { ...closed, score: 50, confidence: 'low' }, 'unknown key "applicable"'],
    ['another string', { ...closed, sub_scores: { spread: 'n/a' } }, 'criteria.cost.sub_scores.spread'],
  ])('refuses %s', (_, cost, path) => {
    expect(() => at(cost)).toThrow(path);
  });
});
