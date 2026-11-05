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
      'language: Invalid option: expected one of "de"|"en"|"es"',
      'catalogues.hardware-wallets.security: unknown key "title"',
      'catalogues.hardware-wallets.security: a translation needs a name, a description, a short name or high_means',
      'catalogues.hardware-wallets.cost.state: Invalid option: expected one of "draft"|"reviewed"|"approved"',
      'catalogues.hardware-wallets.control: a translation needs a name, a description, a short name or high_means',
    ]);
  });

  it('takes a short name of one word, and English short names only', () => {
    const at = (language: string, entry: object) =>
      messages({ ...file, language, catalogues: { 'hardware-wallets': { regulatory: entry } } });
    expect(at('de', { short_name: 'Regulierung', state: 'approved' })).toEqual([]);
    expect(at('en', { short_name: 'Regulation', state: 'approved' })).toEqual([]);
    expect(at('de', { short_name: 'Regulatory status', state: 'draft' })).toEqual([
      'catalogues.hardware-wallets.regulatory.short_name: must be one word of at most 20 characters',
    ]);
    expect(at('es', { short_name: 'Situaciónregulatoria', state: 'draft' })).toEqual([]);
    expect(at('es', { short_name: 'Situaciónregulatorias', state: 'draft' })).toHaveLength(1);
    expect(at('en', { name: 'Regulation', short_name: 'Regulation', state: 'approved' })).toEqual([
      'catalogues.hardware-wallets.regulatory.name: English carries short names and high_means only: the method owns the name and description',
    ]);
  });

  it('takes high_means as one sentence without the "Higher" the platform adds', () => {
    const at = (language: string, high_means: string) =>
      messages({
        ...file,
        language,
        catalogues: { 'hardware-wallets': { cost: { high_means, state: 'approved' } } },
      });
    expect(at('en', 'it costs you less: a lower device price and no added fees.')).toEqual([]);
    expect(at('de', 'es kostet Sie weniger.')).toEqual([]);
    expect(at('en', 'it costs you less')).toEqual([
      'catalogues.hardware-wallets.cost.high_means: must be one line of at most 200 characters ending with a full stop',
    ]);
    expect(at('en', 'Higher means it costs you less.')).toEqual([
      'catalogues.hardware-wallets.cost.high_means: leave out "Higher": the platform puts it before the text',
    ]);
    expect(at('es', 'Un valor más alto significa que cuesta menos.')).toHaveLength(1);
    expect(at('en', `${'a'.repeat(200)}.`)).toHaveLength(1);
  });

  it('requires a semantic method version and kebab-case ids', () => {
    expect(messages({ ...file, method_version: 'v1', catalogues: { Wallets: {} } })).toEqual([
      'method_version: must be a semantic version (1.0.0)',
      'catalogues.Wallets: invalid key: must be kebab-case (a-z, 0-9 and single hyphens)',
    ]);
  });
});
