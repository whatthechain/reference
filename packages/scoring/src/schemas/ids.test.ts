import { describe, expect, it } from 'vitest';
import {
  checksumSchema,
  contentIdSchema,
  criterionIdSchema,
  dateSchema,
  evidenceIdSchema,
  incidentIdSchema,
  jurisdictionSchema,
  productIdSchema,
  releaseTagSchema,
  scoreSchema,
  semverSchema,
  seriesIdSchema,
  sourceIdSchema,
  termIdSchema,
  timestampSchema,
  weightSchema,
} from './index.ts';
import type { z } from 'zod';

const cases: [string, z.ZodType, unknown[], unknown[]][] = [
  [
    'criterion',
    criterionIdSchema,
    ['security', 'control', 'fiat-access', 'layer2'],
    ['Security', 'fiat_access', '-cost', 'cost-', 'a--b', '2fa', ''],
  ],
  [
    'term',
    termIdSchema,
    ['private-key', 'real-interest-rate', 'm2'],
    ['Private-Key', 'private key', 'privateKey'],
  ],
  [
    'product',
    productIdSchema,
    ['hardware-wallets/example-a'],
    ['hardware-wallets', 'hardware-wallets/', 'Hardware-wallets/a', 'a/b/c'],
  ],
  [
    'source',
    sourceIdSchema,
    ['src-esma-mica-register', 'src-vendor-release-notes-2-3'],
    ['src-esma', 'esma-mica', 'src-ESMA-x', 'src--x'],
  ],
  [
    'incident',
    incidentIdSchema,
    ['inc-2013-cy-bail-in', 'inc-2022-ca-freeze'],
    ['inc-13-cy-bail-in', 'inc-2013-cyp-x', 'inc-2013-cy', 'inc-2013-CY-x'],
  ],
  ['evidence', evidenceIdSchema, ['ev-001', 'ev-fee-schedule'], ['ev', 'ev-', 'EV-001', 'e-001']],
  ['series', seriesIdSchema, ['ecb-hicp-ea-yoy', 'fred-cpi-us'], ['ecb-hicp', 'ecb_hicp_ea']],
  [
    'content',
    contentIdSchema,
    ['explainer/seed-phrase', 'learning_path/first-wallet'],
    ['seed-phrase', 'Explainer/x', 'explainer/'],
  ],
  ['jurisdiction', jurisdictionSchema, ['DE', 'AT', 'CH', 'AR'], ['de', 'DEU', 'D']],
  [
    'semver',
    semverSchema,
    ['1.0.0', '0.1.0-rc.1', '1.2.3+build.5'],
    ['1.0', 'v1.0.0', '01.0.0', 1],
  ],
  [
    'release tag',
    releaseTagSchema,
    ['ratings-2026-10-15', 'method-v1.1.0', 'glossary-2026-11-01'],
    ['ratings-2026-10', 'method-1.1.0', 'method-v1.1', 'Ratings-2026-10-15'],
  ],
  [
    'checksum',
    checksumSchema,
    [`sha256:${'a'.repeat(64)}`],
    ['sha256:…', `sha256:${'A'.repeat(64)}`, `sha1:${'a'.repeat(40)}`, 'a'.repeat(64)],
  ],
  [
    'date',
    dateSchema,
    ['2026-10-15', '2024-02-29'],
    ['2026-13-01', '2023-02-29', '15.10.2026', '2026-10-15T00:00:00Z'],
  ],
  [
    'timestamp',
    timestampSchema,
    ['2026-10-15T09:00:00Z'],
    ['2026-10-15', '2026-10-15T09:00:00+02:00'],
  ],
  ['score', scoreSchema, [0, 1, 94, 100, null], [-1, 101, 50.5, '94', undefined, Number.NaN]],
  ['weight', weightSchema, [0, 5, 1000], [-1, 2.5, '5', null]],
];

describe('identifier and value schemas (architecture, Appendix B)', () => {
  it.each(cases)('%s accepts valid and rejects invalid values', (_name, schema, valid, invalid) => {
    for (const value of valid) expect(schema.safeParse(value).success, String(value)).toBe(true);
    for (const value of invalid) expect(schema.safeParse(value).success, String(value)).toBe(false);
  });

  it('explains a rejected id', () => {
    const result = productIdSchema.safeParse('wallet');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('must be <category>/<kebab-name>');
  });
});
