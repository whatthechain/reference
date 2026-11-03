import { describe, expect, it } from 'vitest';
import { methodTranslationsSchema, parseMethodTranslations, validate } from './index.ts';

const file = {
  language: 'es',
  method_version: '1.2.0',
  catalogues: {
    'hardware-wallets': {
      security: { name: 'Seguridad', description: 'Hasta qué punto…', state: 'draft' },
      cost: { name: 'Coste', state: 'approved' },
    },
  },
};

const messages = (input: unknown) =>
  validate(methodTranslationsSchema, input).map((issue) => `${issue.path}: ${issue.message}`);

describe('method translations (ADR-167 of the platform)', () => {
  it('parses a language file with names, descriptions and states', () => {
    expect(parseMethodTranslations(file)).toEqual(file);
  });

  it('refuses an unknown language, field or state, and an empty translation', () => {
    expect(
      messages({
        ...file,
        language: 'fr',
        catalogues: {
          'hardware-wallets': {
            security: { title: 'Seguridad', state: 'draft' },
            cost: { name: 'Coste', state: 'final' },
            control: { state: 'draft' },
          },
        },
      }),
    ).toEqual([
      'language: Invalid option: expected one of "de"|"es"',
      'catalogues.hardware-wallets.security: unknown key "title"',
      'catalogues.hardware-wallets.security: a translation needs a name or a description',
      'catalogues.hardware-wallets.cost.state: Invalid option: expected one of "draft"|"reviewed"|"approved"',
      'catalogues.hardware-wallets.control: a translation needs a name or a description',
    ]);
  });

  it('requires a semantic method version and kebab-case ids', () => {
    expect(messages({ ...file, method_version: 'v1', catalogues: { Wallets: {} } })).toEqual([
      'method_version: must be a semantic version (1.0.0)',
      'catalogues.Wallets: invalid key: must be kebab-case (a-z, 0-9 and single hyphens)',
    ]);
  });
});
