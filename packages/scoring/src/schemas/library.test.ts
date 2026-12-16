import { describe, expect, it } from 'vitest';
import { parseSource, sourceSchema, validate } from './index.ts';

describe('source', () => {
  const source = {
    id: 'src-ecb-hicp',
    publisher: 'European Central Bank',
    title: 'HICP – Overall index',
    url: 'https://data.ecb.europa.eu/data/datasets/ICP',
    dataset_code: 'ICP',
    series: ['ecb-hicp-ea-yoy'],
    licence: 'ECB statistical data reuse policy',
    redistributable: true,
    attribution: 'Source: ECB',
    cadence: 'monthly',
    owner: 'Data desk',
    adapter: 'ecb-sdmx',
  };

  it('parses a source register entry', () => {
    expect(parseSource(source)).toEqual(source);
    expect(parseSource({ ...source, attribution: null }).attribution).toBeNull();
    expect(parseSource({ ...source, note: 'Licence to be confirmed.' }).note).toBe(
      'Licence to be confirmed.',
    );
    expect(validate(sourceSchema, { ...source, note: ' ' })[0]?.path).toBe('note');
  });

  it('requires redistributable as a boolean and a known cadence', () => {
    const issues = validate(sourceSchema, { ...source, redistributable: 'yes', cadence: 'hourly' });
    expect(issues.map((issue) => issue.path)).toEqual(['redistributable', 'cadence']);
    const missing = { ...source } as Partial<typeof source>;
    delete missing.attribution;
    expect(validate(sourceSchema, missing)[0]?.path).toBe('attribution');
    expect(validate(sourceSchema, { ...source, id: 'ecb-hicp' })[0]?.message).toBe(
      'must be src-<publisher>-<slug>',
    );
  });

  it('accepts an upper-case shorthand and its absence', () => {
    expect(parseSource({ ...source, short_name: 'ECB' }).short_name).toBe('ECB');
    expect(parseSource({ ...source, short_name: 'WORLDBANK' }).short_name).toBe('WORLDBANK');
    expect(parseSource({ ...source, short_name: 'A1' }).short_name).toBe('A1');
    expect(parseSource(source).short_name).toBeUndefined();
  });

  it('accepts a register name in three languages, and its absence', () => {
    const registerName = {
      en: 'ESMA interim MiCA register',
      de: 'MiCA-Interimsregister der ESMA',
      es: 'Registro provisional MiCA de la ESMA',
      state: 'draft',
    };
    expect(parseSource({ ...source, register_name: registerName }).register_name).toEqual(
      registerName,
    );
    expect(parseSource(source).register_name).toBeUndefined();
  });

  it.each([
    [{ en: 'The ESMA interim MiCA register' }, 'register_name.en'],
    [{ de: 'Das MiCA-Interimsregister der ESMA' }, 'register_name.de'],
    [{ es: 'El registro provisional MiCA de la ESMA' }, 'register_name.es'],
    [{ en: 'ESMA interim MiCA register:' }, 'register_name.en'],
    [{ state: 'final' }, 'register_name.state'],
  ])('refuses the register name %j', (change, path) => {
    const registerName = {
      en: 'ESMA interim MiCA register',
      de: 'MiCA-Interimsregister der ESMA',
      es: 'Registro provisional MiCA de la ESMA',
      state: 'draft',
      ...change,
    };
    expect(validate(sourceSchema, { ...source, register_name: registerName })[0]?.path).toBe(path);
  });

  it('refuses a register name without its German and Spanish', () => {
    const issues = validate(sourceSchema, {
      ...source,
      register_name: { en: 'ESMA interim MiCA register', state: 'draft' },
    });
    expect(issues.map((issue) => issue.path)).toEqual(['register_name.de', 'register_name.es']);
  });

  it('accepts the English page of a document in another language, and its absence', () => {
    const german = {
      ...source,
      url: 'https://www.ecb.europa.eu/euro/digital_euro/progress/html/index.de.html',
    };
    const english = 'https://www.ecb.europa.eu/euro/digital_euro/progress/html/index.en.html';
    expect(parseSource({ ...german, url_en: english }).url_en).toBe(english);
    expect(parseSource(german).url_en).toBeUndefined();
  });

  it.each(['', 'index.en.html', 'ftp://example.org/en', 'mailto:press@example.org'])(
    'refuses the English page %j',
    (value) => {
      expect(validate(sourceSchema, { ...source, url_en: value })[0]?.path).toBe('url_en');
    },
  );

  it.each(['ecb', 'E CB', '1ECB', 'E', 'ABCDEFGHIJKLM', ''])('refuses the shorthand %j', (value) => {
    expect(validate(sourceSchema, { ...source, short_name: value })[0]?.path).toBe('short_name');
  });
});
