import { describe, expect, it } from 'vitest';
import { bundleSchema, parseBundle, validate } from './index.ts';
import { APPENDIX_A_BUNDLE } from './samples.test-data.ts';

describe('release bundle (architecture, Appendix A)', () => {
  it('round-trips the Appendix A example', () => {
    const input: unknown = JSON.parse(APPENDIX_A_BUNDLE);
    const bundle = parseBundle(input, 'bundle.json');
    expect(bundle).toEqual(input);
    expect(parseBundle(JSON.parse(JSON.stringify(bundle)))).toEqual(bundle);
    expect(
      bundle.categories['hardware-wallets']?.products['hardware-wallets/example-a']?.scores[
        'recovery'
      ],
    ).toBeNull();
  });

  it('accepts optional confidence, retired and a method tag; defaults changes to []', () => {
    const input = JSON.parse(APPENDIX_A_BUNDLE) as Record<string, unknown> & {
      categories: Record<string, { products: Record<string, Record<string, unknown>> }>;
    };
    delete input['changes'];
    input['tag'] = 'method-v1.0.0';
    const product = input.categories['hardware-wallets']!.products['hardware-wallets/example-a']!;
    product['confidence'] = { security: 'high', privacy: 'medium', recovery: null };
    product['overall_confidence'] = 'medium';
    product['retired'] = false;
    expect(parseBundle(input).changes).toEqual([]);
  });

  it('rejects placeholder checksums, bad paths, a product in the wrong category and bad scores', () => {
    const input = JSON.parse(APPENDIX_A_BUNDLE) as {
      checksums: Record<string, string>;
      categories: Record<
        string,
        { products: Record<string, unknown>; frontier: Record<string, unknown> }
      >;
    };
    input.checksums['products/x/assessment.yaml'] = 'sha256:…';
    input.checksums['../secrets'] = `sha256:${'0'.repeat(64)}`;
    const category = input.categories['hardware-wallets']!;
    category.products['mobile-wallets/example-c'] = { scores: {}, overall_default: null };
    category.frontier['privacy'] = 101;
    expect(validate(bundleSchema, input).map((issue) => issue.path)).toEqual([
      'categories.hardware-wallets.frontier.privacy',
      'checksums["products/x/assessment.yaml"]',
      'checksums["../secrets"]',
    ]);
    delete input.checksums['../secrets'];
    delete input.checksums['products/x/assessment.yaml'];
    category.frontier['privacy'] = 91;
    expect(validate(bundleSchema, input)).toEqual([
      {
        path: 'categories.hardware-wallets.products["mobile-wallets/example-c"]',
        message: 'product "mobile-wallets/example-c" is not in category "hardware-wallets"',
      },
      {
        path: 'categories.hardware-wallets.products["mobile-wallets/example-c"]',
        message: 'product "mobile-wallets/example-c" needs its product and assessment in library',
      },
    ]);
  });

  it('requires a semver scoring version, a UTC timestamp and a licence', () => {
    const input = JSON.parse(APPENDIX_A_BUNDLE) as Record<string, unknown>;
    input['scoring_version'] = 'latest';
    input['generated_at'] = '2026-10-15';
    input['licence'] = '';
    input['tag'] = 'ratings';
    expect(validate(bundleSchema, input).map((issue) => issue.path)).toEqual([
      'tag',
      'scoring_version',
      'generated_at',
      'licence',
    ]);
  });
});

describe('bundle library', () => {
  type Mutable = Record<string, any>;
  const sample = () => JSON.parse(APPENDIX_A_BUNDLE) as Mutable;
  const paths = (input: unknown) => validate(bundleSchema, input).map((issue) => issue.path);
  const messages = (input: unknown) =>
    validate(bundleSchema, input).map((issue) => `${issue.path}: ${issue.message}`);

  it('carries the information_only flag of a category, and accepts bundles without it', () => {
    const input = sample();
    expect(parseBundle(input).library.categories[0]?.information_only).toBe(undefined);
    input['library']['categories'][0]['information_only'] = true;
    expect(parseBundle(input).library.categories[0]?.information_only).toBe(true);
    input['library']['categories'][0]['information_only'] = 'no';
    expect(paths(input)).toEqual(['library.categories[0].information_only']);
  });

  it('carries the party of a category, and accepts bundles without it', () => {
    const input = sample();
    delete input['library']['categories'][0]['party'];
    expect(parseBundle(input).library.categories[0]?.party).toBe(undefined);
    input['library']['categories'][0]['party'] = 'provider';
    expect(parseBundle(input).library.categories[0]?.party).toBe('provider');
    input['library']['categories'][0]['party'] = 'vendor';
    expect(paths(input)).toEqual(['library.categories[0].party']);
  });

  it('is required', () => {
    const input = sample();
    delete input['library'];
    expect(paths(input)).toEqual(['library']);
  });

  it('requires every list sorted by id, without duplicates', () => {
    const input = sample();
    const library = input['library'] as Mutable;
    const source = library['sources'][0];
    library['sources'] = [{ ...source, id: 'src-zz-last' }, source, source];
    expect(messages(input)).toEqual([
      'library.sources[1].id: must be sorted by id ("src-vendor-release-notes-2-3" after "src-zz-last")',
      'library.sources[2].id: duplicate id "src-vendor-release-notes-2-3"',
    ]);
    const other = sample();
    const evidence = other['library']['evidence'][0];
    other['library']['evidence'] = [evidence, evidence];
    expect(paths(other)).toEqual(['library.evidence[1].product_id']);
  });

  it('carries criterion translations sorted, without duplicates, for criteria of its method', () => {
    const input = sample();
    const library = input['library'] as Mutable;
    expect(parseBundle(input).library.method_translations).toBe(undefined);
    const entry = (criterion: string, field: string) => ({
      language: 'es',
      category: 'hardware-wallets',
      criterion,
      field,
      text: 'Seguridad',
      state: 'draft',
      source_text: 'Security',
    });
    library['method_translations'] = [entry('security', 'name'), entry('cost', 'name')];
    expect(messages(input)).toEqual([
      'library.method_translations[1]: must be sorted by language, category, criterion and field',
    ]);
    library['method_translations'] = [
      entry('security', 'description'),
      entry('security', 'name'),
      entry('security', 'name'),
      entry('stability', 'name'),
      { ...entry('stability', 'title'), language: 'fr' },
    ];
    expect(messages(input)).toEqual([
      'library.method_translations[4].language: Invalid option: expected one of "de"|"en"|"es"',
      'library.method_translations[4].field: Invalid option: expected one of "name"|"description"|"short_name"|"high_means"',
    ]);
    library['method_translations'].pop();
    expect(messages(input)).toEqual([
      'library.method_translations[2]: duplicate translation',
      'library.method_translations[3].criterion: criterion "hardware-wallets/stability" is not in library.method',
    ]);
  });

  it('accepts and ignores the library content of bundles built before ADR-162', () => {
    const input = sample();
    const library = input['library'] as Mutable;
    const legacy = [{ id: 'wallet' }, { id: 'seed-phrase' }, { id: 'seed-phrase' }];
    for (const key of ['glossary', 'matrices', 'incidents', 'institutions', 'market_symbols']) {
      library[key] = legacy;
    }
    expect(messages(input)).toEqual([]);
  });

  it('checks that evidence and assessments belong to library products and cite known evidence', () => {
    const input = sample();
    const library = input['library'] as Mutable;
    library['evidence'][0]['product_id'] = 'hardware-wallets/example-z';
    expect(messages(input)).toEqual([
      'library.evidence[0].product_id: evidence for unknown product "hardware-wallets/example-z"',
      'library.assessments[0].criteria.security.evidence[0]: unknown evidence id "ev-001"',
      'library.assessments[0].criteria.security.evidence[1]: unknown evidence id "ev-002"',
      'library.assessments[0].criteria.security.evidence[2]: unknown evidence id "ev-007"',
      'library.assessments[0].criteria.privacy.evidence[0]: unknown evidence id "ev-011"',
    ]);
    const other = sample();
    const assessment = other['library']['assessments'][0];
    assessment['product_id'] = 'hardware-wallets/example-b';
    assessment['method_version'] = '2.0.0';
    delete assessment['criteria']['security']['evidence'];
    expect(paths(other)).toEqual([
      'library.assessments[0].product_id',
      'library.assessments[0].method_version',
      'library.assessments[0].criteria.privacy.evidence[0]',
      'categories.hardware-wallets.products["hardware-wallets/example-a"]',
    ]);
  });

  it('agrees with the method version, its rules and default weights', () => {
    const input = sample();
    const method = input['library']['method'] as Mutable;
    input['rules'] = { ...method['rules'], null_policy: 'not_fully_rated' };
    method['version'] = '1.0.1';
    input['library']['assessments'][0]['method_version'] = '1.0.1';
    input['categories']['hardware-wallets']['default_weights']['compatibility'] = 6;
    input['categories']['hardware-wallets']['default_weights']['cost'] = 9;
    expect(paths(input)).toEqual([
      'library.method.version',
      'rules',
      'categories.hardware-wallets.default_weights',
    ]);
    const other = sample();
    other['rules'] = other['library']['method']['rules'];
    expect(paths(other)).toEqual([]);
  });

  it('knows every bundled category', () => {
    const input = sample();
    input['categories']['mobile-wallets'] = {
      default_weights: {},
      frontier: {},
      products: {},
    };
    expect(messages(input)).toEqual([
      'categories.mobile-wallets: category "mobile-wallets" is not in library.categories',
      'categories.mobile-wallets: category "mobile-wallets" has no catalogue in library.method',
    ]);
  });

  it('has the same products, scores, confidences and retirement as the categories', () => {
    const input = sample();
    const product = input['categories']['hardware-wallets']['products'][
      'hardware-wallets/example-a'
    ] as Mutable;
    product['scores']['privacy'] = 79;
    delete product['scores']['recovery'];
    product['retired'] = true;
    product['confidence'] = { security: 'high', privacy: 'low' };
    expect(messages(input)).toEqual([
      'categories.hardware-wallets.products["hardware-wallets/example-a"].retired: must match library product retired (false)',
      'categories.hardware-wallets.products["hardware-wallets/example-a"].scores.privacy: score 79 differs from the assessment (78)',
      'categories.hardware-wallets.products["hardware-wallets/example-a"].confidence.privacy: confidence low differs from the assessment (medium)',
    ]);
    product['scores']['recovery'] = 50;
    product['scores']['privacy'] = 78;
    product['retired'] = false;
    product['confidence'] = { security: 'high', privacy: 'medium', recovery: 'low' };
    expect(messages(input)).toEqual([
      'categories.hardware-wallets.products["hardware-wallets/example-a"].scores.recovery: score 50 differs from the assessment (null)',
      'categories.hardware-wallets.products["hardware-wallets/example-a"].confidence.recovery: confidence low differs from the assessment (null)',
    ]);
    product['scores']['recovery'] = null;
    delete product['confidence']['recovery'];
    product['scores']['usability'] = 12;
    expect(messages(input)).toEqual([
      'categories.hardware-wallets.products["hardware-wallets/example-a"].scores.usability: score 12 differs from the assessment (null)',
    ]);
  });

  it('has no library product without scores', () => {
    const input = sample();
    input['categories']['hardware-wallets']['products'] = {};
    expect(messages(input)).toEqual([
      'library.products[0].id: product "hardware-wallets/example-a" has no scores in categories',
    ]);
  });
});
