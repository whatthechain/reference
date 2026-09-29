import { describe, expect, it } from 'vitest';
import {
  categorySchema,
  criterionSchema,
  methodVersionSchema,
  parseCategory,
  parseCriterion,
  parseMethodVersion,
  parseWeights,
  SchemaError,
  validate,
} from './index.ts';
import { methodSample } from './samples.test-data.ts';

type Sample = ReturnType<typeof methodSample>;

function issuesAfter(change: (method: Sample) => void) {
  const method = methodSample();
  change(method);
  return validate(methodVersionSchema, method);
}

describe('method version', () => {
  it('accepts the fixture method with sub-criteria', () => {
    const method = parseMethodVersion(methodSample());
    expect(method.version).toBe('1.0.0');
    expect(method.catalogues['hardware-wallets']?.criteria).toHaveLength(8);
    expect(method.catalogues['hardware-wallets']?.criteria[0]?.sub_criteria?.scale).toBe(1000);
  });

  it('accepts not_fully_rated as null policy', () => {
    expect(issuesAfter((m) => (m.rules.null_policy = 'not_fully_rated'))).toEqual([]);
  });

  it('rejects rules outside the closed set', () => {
    expect(issuesAfter((m) => (m.rules.rounding = 'half_up'))[0]?.path).toBe('rules.rounding');
    expect(issuesAfter((m) => (m.rules.tie_break = 'name'))[0]?.path).toBe('rules.tie_break');
    expect(issuesAfter((m) => (m.rules.null_policy = 'zero'))[0]?.path).toBe('rules.null_policy');
    expect(issuesAfter((m) => (m.rules.overall_confidence = 'mean'))[0]?.path).toBe(
      'rules.overall_confidence',
    );
  });

  it('rejects a version that is not semver', () => {
    expect(issuesAfter((m) => (m.version = 'v1'))).toEqual([
      { path: 'version', message: 'must be a semantic version (1.0.0)' },
    ]);
  });

  it('requires at least one catalogue', () => {
    expect(issuesAfter((m) => (m.catalogues = {} as Sample['catalogues']))).toEqual([
      { path: 'catalogues', message: 'must define at least one category catalogue' },
    ]);
  });

  it('rejects a category key that is not kebab-case', () => {
    const issues = issuesAfter((m) => {
      (m.catalogues as Record<string, unknown>)['Hardware'] = m.catalogues['hardware-wallets'];
    });
    expect(issues[0]?.path).toBe('catalogues.Hardware');
    expect(issues[0]?.message).toMatch(/^invalid key: must be kebab-case/);
  });

  it('requires default weights that name every criterion and sum to 100', () => {
    const weights = (m: Sample) => m.catalogues['hardware-wallets'].default_weights;
    expect(issuesAfter((m) => (weights(m).security = 25))).toEqual([
      {
        path: 'catalogues.hardware-wallets.default_weights',
        message: 'default weights must sum to 100, not 105',
      },
    ]);
    expect(
      issuesAfter((m) => {
        const w = weights(m) as Record<string, number>;
        delete w['recovery'];
        w['security'] = 25;
      }),
    ).toEqual([
      {
        path: 'catalogues.hardware-wallets.default_weights',
        message: 'missing default weight for "recovery" (write 0 to exclude it)',
      },
    ]);
    expect(
      issuesAfter((m) => {
        const w = weights(m) as Record<string, number>;
        w['fees'] = 0;
      }),
    ).toEqual([
      {
        path: 'catalogues.hardware-wallets.default_weights.fees',
        message: 'unknown criterion "fees"',
      },
    ]);
    expect(issuesAfter((m) => (weights(m).cost = -10))[0]?.message).toBe('must not be negative');
    expect(issuesAfter((m) => (weights(m).cost = 10.5))[0]?.message).toBe('must be an integer');
  });

  it('rejects duplicate criteria and duplicate sub-criteria', () => {
    const duplicate = issuesAfter((m) => {
      const criteria = m.catalogues['hardware-wallets'].criteria;
      criteria.push({ ...criteria[1]! });
    });
    expect(duplicate).toEqual([
      { path: 'catalogues.hardware-wallets.criteria[8].id', message: 'duplicate id "control"' },
    ]);
    const sub = issuesAfter((m) => {
      const items = m.catalogues['hardware-wallets'].criteria[0]!.sub_criteria!.items;
      items.push({ ...items[0]! });
    });
    expect(sub[0]?.path).toBe('catalogues.hardware-wallets.criteria[0].sub_criteria.items[2].id');
  });

  it('rejects unknown keys', () => {
    const issues = issuesAfter((m) => {
      (m as Record<string, unknown>)['weights'] = {};
      (m.rules as Record<string, unknown>)['extra'] = 1;
      (m.rules as Record<string, unknown>)['more'] = 2;
    });
    expect(issues).toEqual([
      { path: 'rules', message: 'unknown keys "extra", "more"' },
      { path: '(root)', message: 'unknown key "weights"' },
    ]);
  });

  it('throws a SchemaError naming the source and every path', () => {
    const method = methodSample();
    method.version = 'one';
    method.rules.rounding = 'up';
    let error: unknown;
    try {
      parseMethodVersion(method, 'method/versions/1.0.0/method.yaml');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SchemaError);
    const schemaError = error as SchemaError;
    expect(schemaError.name).toBe('SchemaError');
    expect(schemaError.source).toBe('method/versions/1.0.0/method.yaml');
    expect(schemaError.issues.map((issue) => issue.path)).toEqual(['version', 'rules.rounding']);
    expect(schemaError.message.split('\n')[0]).toBe(
      'method/versions/1.0.0/method.yaml: version: must be a semantic version (1.0.0)',
    );
  });
});

describe('category, criterion and weights', () => {
  it('parses a category', () => {
    const category = { id: 'hardware-wallets', name: 'Hardware wallets', description: 'Devices.' };
    expect(parseCategory(category)).toEqual(category);
    expect(validate(categorySchema, { ...category, name: '  ' })).toEqual([
      { path: 'name', message: 'must not be empty' },
    ]);
  });

  it('parses the optional information_only flag (absent means false)', () => {
    const category = { id: 'privacy-assets', name: 'Privacy assets', description: 'Information.' };
    expect(parseCategory(category).information_only).toBe(undefined);
    expect(parseCategory({ ...category, information_only: true }).information_only).toBe(true);
    expect(parseCategory({ ...category, information_only: false }).information_only).toBe(false);
    expect(validate(categorySchema, { ...category, information_only: 'yes' })).toEqual([
      { path: 'information_only', message: expect.any(String) as string },
    ]);
  });

  it('parses a criterion with and without sub-criteria', () => {
    expect(parseCriterion({ id: 'cost', name: 'Cost', description: 'Fees.' }).sub_criteria).toBe(
      undefined,
    );
    const invalid = validate(criterionSchema, {
      id: 'security',
      name: 'Security',
      description: 'x',
      sub_criteria: { scale: 0, items: [] },
    });
    expect(invalid.map((issue) => issue.path)).toEqual([
      'sub_criteria.scale',
      'sub_criteria.items',
    ]);
  });

  it('parses a weighting', () => {
    expect(parseWeights({ security: 30, control: 0 })).toEqual({ security: 30, control: 0 });
    expect(() => parseWeights({ security: -1 }, 'weights')).toThrow(
      'weights: security: must not be negative',
    );
  });
});
