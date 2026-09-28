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
