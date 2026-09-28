import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  glossaryTermSchema,
  incidentSchema,
  matrixCellSchema,
  matrixSchema,
  parseGlossaryTerm,
  parseIncident,
  parseMatrix,
  parseMatrixCell,
  parseSource,
  sourceSchema,
  validate,
} from './index.ts';

describe('glossary term', () => {
  const term = {
    id: 'private-key',
    term: 'Private key',
    definition: 'A secret number that authorises spending from an address.',
    category: 'ownership-and-custody',
  };

  it('parses a minimal term with defaults', () => {
    expect(parseGlossaryTerm(term)).toEqual({ ...term, relations: [], confusions: [] });
  });

  it('parses relations, confusions and an explainer ref', () => {
    const full = parseGlossaryTerm({
      ...term,
      relations: [{ type: 'related', term: 'seed-phrase' }],
      confusions: [
        { term: 'public-key', explanation: 'The public key can be shared; the private key never.' },
      ],
      explainer: 'explainer/private-key',
    });
    expect(full.explainer).toBe('explainer/private-key');
  });

  it('rejects bad ids, self references, unknown relation types and bad explainer refs', () => {
    expect(validate(glossaryTermSchema, { ...term, id: 'Private Key' })[0]?.path).toBe('id');
    expect(
      validate(glossaryTermSchema, {
        ...term,
        relations: [{ type: 'broader', term: 'private-key' }],
        confusions: [{ term: 'private-key', explanation: 'x' }],
      }),
    ).toEqual([
      { path: 'relations[0].term', message: 'a term cannot refer to itself' },
      { path: 'confusions[0].term', message: 'a term cannot refer to itself' },
    ]);
    expect(
      validate(glossaryTermSchema, { ...term, relations: [{ type: 'synonym', term: 'x' }] })[0]
        ?.path,
    ).toBe('relations[0].type');
    expect(validate(glossaryTermSchema, { ...term, explainer: 'private-key' })[0]?.path).toBe(
      'explainer',
    );
  });
});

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
});

describe('incident', () => {
  const cyprus = {
    id: 'inc-2013-cy-bail-in',
    title: 'Cyprus bank deposit bail-in',
    date: '2013-03-16',
    end_date: '2015-04-06',
    jurisdictions: ['CY'],
    kinds: ['freeze', 'loss'],
    summary: 'Deposits above EUR 100,000 at two banks were converted into equity.',
    affected: 'Depositors of Laiki Bank and Bank of Cyprus',
    money_affected: ['bank-deposits'],
    money_not_affected: ['cash'],
    sources: ['src-cbc-bail-in-decree'],
  };

  it('parses an incident and defaults end_date to null', () => {
    expect(parseIncident(cyprus)).toEqual(cyprus);
    const open = { ...cyprus } as Partial<typeof cyprus>;
    delete open.end_date;
    expect(parseIncident(open).end_date).toBeNull();
  });

  it('accepts xx for incidents without a single country', () => {
    const global = { ...cyprus, id: 'inc-2013-xx-blacklist', jurisdictions: [] };
    expect(validate(incidentSchema, global)).toEqual([]);
    expect(validate(incidentSchema, { ...global, jurisdictions: ['US', 'DE'] })).toEqual([]);
    expect(
      validate(incidentSchema, {
        ...global,
        id: 'inc-2013-us-blacklist',
        jurisdictions: ['US', 'DE'],
      }),
    ).toEqual([]);
  });

  it('checks the id against date and jurisdictions', () => {
    expect(validate(incidentSchema, { ...cyprus, date: '2014-01-01' })).toEqual([
      { path: 'id', message: 'the year in the id must match date (2014)' },
    ]);
    const mismatch = validate(incidentSchema, { ...cyprus, jurisdictions: ['GR'] });
    expect(mismatch[0]?.path).toBe('id');
    expect(validate(incidentSchema, { ...cyprus, id: 'inc-2013-xx-bail-in' })[0]?.path).toBe('id');
  });

  it('rejects an end before the start, overlapping forms and missing sources', () => {
    expect(validate(incidentSchema, { ...cyprus, end_date: '2012-01-01' })).toEqual([
      { path: 'end_date', message: 'must not be before date' },
    ]);
    expect(validate(incidentSchema, { ...cyprus, money_not_affected: ['bank-deposits'] })).toEqual([
      {
        path: 'money_not_affected[0]',
        message: '"bank-deposits" is listed as affected and as not affected',
      },
    ]);
    expect(validate(incidentSchema, { ...cyprus, sources: [] })[0]?.message).toBe(
      'must cite at least one source',
    );
    expect(validate(incidentSchema, { ...cyprus, kinds: ['hack'] })[0]?.path).toBe('kinds[0]');
    expect(validate(incidentSchema, { ...cyprus, id: 'inc-cy' }).map((i) => i.path)).toEqual([
      'id',
    ]);
  });
});

describe('"Money in everyday life" matrix', () => {
  const skeleton = `id: money-in-everyday-life
title: Money in everyday life
forms:
  - { id: cash, name: Cash }
  - { id: bank-deposits, name: Bank deposits }
properties:
  - { id: who-can-freeze, name: Who can freeze a balance }
cells:
  - { form: cash, property: who-can-freeze, value: null }
  - { form: bank-deposits, property: who-can-freeze, value: null }
`;

  it('parses a skeleton with null cells', () => {
    const matrix = parseMatrix(parse(skeleton));
    expect(matrix.cells[0]).toEqual({
      form: 'cash',
      property: 'who-can-freeze',
      value: null,
      sources: [],
      as_of: null,
    });
  });

  it('requires a source and a date once a cell has a value', () => {
    expect(
      parseMatrixCell({
        form: 'cash',
        property: 'who-can-freeze',
        value: 'Nobody but the holder',
        sources: ['src-ecb-cash'],
        as_of: '2026-09-01',
      }).value,
    ).toBe('Nobody but the holder');
    expect(
      validate(matrixCellSchema, { form: 'cash', property: 'who-can-freeze', value: 'x' }),
    ).toEqual([
      { path: 'sources', message: 'a value needs a source' },
      { path: 'as_of', message: 'a value needs a date' },
    ]);
    expect(validate(matrixCellSchema, { form: 'cash', property: 'x', value: 0 })[0]?.path).toBe(
      'value',
    );
  });

  it('requires exactly one cell per form and property', () => {
    const matrix = parse(skeleton) as { cells: Record<string, unknown>[]; forms: unknown[] };
    matrix.cells.push({ form: 'cash', property: 'who-can-freeze', value: null });
    matrix.cells.push({ form: 'gold', property: 'offline-use', value: null });
    matrix.forms.push({ id: 'cash', name: 'Cash again' });
    expect(validate(matrixSchema, matrix)).toEqual([
      { path: 'forms[2].id', message: 'duplicate id "cash"' },
      { path: 'cells[2]', message: 'duplicate cell cash × who-can-freeze' },
      { path: 'cells[3].form', message: 'unknown form "gold"' },
      { path: 'cells[3].property', message: 'unknown property "offline-use"' },
    ]);
    const incomplete = parse(skeleton) as { cells: unknown[] };
    incomplete.cells.pop();
    expect(validate(matrixSchema, incomplete)).toEqual([
      {
        path: 'cells',
        message: 'missing cell bank-deposits × who-can-freeze (write value: null until sourced)',
      },
    ]);
  });
});
