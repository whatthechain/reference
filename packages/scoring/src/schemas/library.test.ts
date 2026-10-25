import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  glossaryTermSchema,
  incidentSchema,
  institutionSchema,
  marketSymbolSchema,
  matrixCellSchema,
  matrixSchema,
  parseGlossaryTerm,
  parseIncident,
  parseMarketSymbol,
  parseInstitution,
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

describe('"Money in everyday life" matrix (v2, ADR-106)', () => {
  const skeleton = `id: money-in-everyday-life
title: Money in everyday life
forms:
  - { id: cash, name: Cash }
  - { id: bitcoin-on-chain, name: Bitcoin on-chain }
rows:
  - { id: cash, form: cash, arrangement: held-by-you, name: Cash }
  - { id: bitcoin-own-key, form: bitcoin-on-chain, arrangement: held-by-you, name: Own key }
  - { id: bitcoin-at-provider, form: bitcoin-on-chain, arrangement: regulated-intermediary, name: At a provider }
properties:
  - { id: who-can-freeze, name: Who can freeze a balance }
cells:
  - { row: cash, property: who-can-freeze, value: null }
  - { row: bitcoin-own-key, property: who-can-freeze, value: null }
  - { row: bitcoin-at-provider, property: who-can-freeze, value: null }
`;

  it('parses a skeleton with null cells for every jurisdiction', () => {
    const matrix = parseMatrix(parse(skeleton));
    expect(matrix.cells[0]).toEqual({
      row: 'cash',
      property: 'who-can-freeze',
      jurisdiction: '*',
      value: null,
      sources: [],
      as_of: null,
    });
    expect(matrix.rows[0]?.charts).toEqual([]);
    expect(matrix.row_variants).toEqual([]);
  });

  it('requires a source and a date once a cell has a value', () => {
    expect(
      parseMatrixCell({
        row: 'cash',
        property: 'who-can-freeze',
        jurisdiction: 'DE',
        value: 'Nobody but the holder',
        sources: ['src-ecb-cash'],
        as_of: '2026-09-01',
      }).value,
    ).toBe('Nobody but the holder');
    expect(
      validate(matrixCellSchema, { row: 'cash', property: 'who-can-freeze', value: 'x' }),
    ).toEqual([
      { path: 'sources', message: 'a value needs a source' },
      { path: 'as_of', message: 'a value needs a date' },
    ]);
    expect(validate(matrixCellSchema, { row: 'cash', property: 'x', value: 0 })[0]?.path).toBe(
      'value',
    );
    expect(
      validate(matrixCellSchema, { row: 'cash', property: 'x', jurisdiction: 'UK1', value: null })
        .length,
    ).toBeGreaterThan(0);
  });

  it('requires one cell per row and property for every jurisdiction, and real rows', () => {
    const matrix = parse(skeleton) as {
      cells: Record<string, unknown>[];
      rows: Record<string, unknown>[];
      forms: unknown[];
    };
    matrix.cells.push({ row: 'cash', property: 'who-can-freeze', value: null });
    matrix.cells.push({ row: 'gold', property: 'offline-use', value: null });
    matrix.rows.push({ id: 'cash-again', form: 'cash', arrangement: 'held-by-you', name: 'x' });
    matrix.forms.push({ id: 'gold', name: 'Gold' });
    expect(validate(matrixSchema, matrix)).toEqual([
      { path: 'rows[3]', message: 'duplicate row cash × held-by-you' },
      { path: 'forms', message: 'form gold has no row' },
      { path: 'cells[3]', message: 'duplicate cell cash × who-can-freeze @ *' },
      { path: 'cells[4].row', message: 'unknown row "gold"' },
      { path: 'cells[4].property', message: 'unknown property "offline-use"' },
      {
        path: 'cells',
        message:
          'missing cell cash-again × who-can-freeze for every jurisdiction (write value: null until sourced)',
      },
    ]);
    const incomplete = parse(skeleton) as { cells: unknown[] };
    incomplete.cells.pop();
    expect(validate(matrixSchema, incomplete)).toEqual([
      {
        path: 'cells',
        message:
          'missing cell bitcoin-at-provider × who-can-freeze for every jurisdiction (write value: null until sourced)',
      },
    ]);
  });

  it('allows a jurisdiction its own cells next to the cell for every jurisdiction', () => {
    const matrix = parse(skeleton) as { cells: Record<string, unknown>[] };
    matrix.cells.push({ row: 'cash', property: 'who-can-freeze', jurisdiction: 'DE', value: null });
    expect(validate(matrixSchema, matrix)).toEqual([]);
  });

  it('states an absence with its source and date, and names a present row', () => {
    const base = { row: 'cash', jurisdiction: 'US' };
    expect(
      validate(matrixSchema, {
        ...(parse(skeleton) as object),
        row_variants: [
          { ...base, status: 'absent' },
          { row: 'cash', jurisdiction: 'GB', status: 'present' },
          { row: 'nope', jurisdiction: 'CH', status: 'to_verify' },
          { ...base, status: 'to_verify' },
        ],
      }),
    ).toEqual([
      { path: 'row_variants[0].statement', message: 'an absence states what is missing' },
      { path: 'row_variants[0].sources', message: 'an absence needs a source' },
      { path: 'row_variants[0].as_of', message: 'an absence needs a date' },
      { path: 'row_variants[1].name', message: 'a present row needs its name' },
      { path: 'row_variants[2].row', message: 'unknown row "nope"' },
      { path: 'row_variants[3]', message: 'duplicate row variant cash @ US' },
    ]);
  });
});

describe('institutions register (ADR-105)', () => {
  const entry = {
    id: 'inst-bafin',
    kind: 'institution',
    name: 'BaFin',
    jurisdiction: 'DE',
    tier: 'local',
    reason: 'Supervises providers in Germany.',
    status: 'first_classification',
    assigned_by: 'country-editor-de',
    assigned_at: '2026-10-08',
    equivalents: { AT: 'inst-fma-at', US: 'none' },
  };

  it('parses an entry with its tier, equivalents and defaults', () => {
    expect(parseInstitution(entry)).toMatchObject({
      tier: 'local',
      dispute: null,
      sources: [],
      equivalents: { AT: 'inst-fma-at', US: 'none' },
    });
    expect(parseInstitution({ ...entry, id: 'law-mica', tier: 'regional_reference', jurisdiction: 'EU', equivalents: {} }).jurisdiction).toBe('EU');
    expect(parseInstitution({ ...entry, id: 'inst-bis', tier: 'global', jurisdiction: 'INT', equivalents: {} }).jurisdiction).toBe('INT');
  });

  it('refuses unknown ids, tiers and regions', () => {
    expect(validate(institutionSchema, { ...entry, id: 'bafin' })[0]?.path).toBe('id');
    expect(validate(institutionSchema, { ...entry, tier: 'national' })[0]?.path).toBe('tier');
    expect(validate(institutionSchema, { ...entry, jurisdiction: 'UK1' })[0]?.path).toBe(
      'jurisdiction',
    );
    expect(validate(institutionSchema, { ...entry, equivalents: { FR: 'none' } }).length).toBe(1);
  });

  it('needs sources once confirmed; maps equivalents only for local entries, never itself', () => {
    expect(validate(institutionSchema, { ...entry, status: 'confirmed' })).toEqual([
      { path: 'sources', message: 'a confirmed entry needs a source' },
    ]);
    expect(validate(institutionSchema, { ...entry, tier: 'global' })).toEqual([
      { path: 'equivalents', message: 'only local entries map equivalents' },
    ]);
    expect(validate(institutionSchema, { ...entry, equivalents: { AT: 'inst-bafin' } })).toEqual([
      { path: 'equivalents', message: 'an entry is not its own equivalent' },
    ]);
  });
});

describe('market symbol register (ADR-108)', () => {
  const quote = {
    id: 'example-btcusd',
    symbol: 'CRYPTO:BTCUSD',
    venue: 'Example crypto composite',
    kind: 'asset_quote',
    asset: 'btc',
    levels_symbol: 'EXAMPLE:CAP',
    quote_currency: 'USD',
    close_timezone: 'UTC',
    adjustment: 'none',
    source: 'src-example-vendor',
    courses: ['MKT 201'],
    added_at: '2026-10-03',
  };
  const series = {
    ...quote,
    id: 'example-gold',
    symbol: 'EXAMPLE:GOLD',
    kind: 'series',
    asset: null,
    levels_symbol: null,
    series: 'example-gold-usd-close',
    close_timezone: 'America/New_York',
  };

  it('parses an asset quote and a series symbol with defaults', () => {
    expect(parseMarketSymbol(quote)).toMatchObject({ series: null, note: null });
    expect(parseMarketSymbol(series)).toMatchObject({ series: 'example-gold-usd-close' });
  });

  it('refuses malformed symbols, currencies, timezones and course codes', () => {
    expect(validate(marketSymbolSchema, { ...quote, symbol: 'btcusd' })[0]?.path).toBe('symbol');
    expect(validate(marketSymbolSchema, { ...quote, quote_currency: 'usd' })[0]?.path).toBe(
      'quote_currency',
    );
    expect(validate(marketSymbolSchema, { ...quote, close_timezone: 'CET+1' })[0]?.path).toBe(
      'close_timezone',
    );
    expect(validate(marketSymbolSchema, { ...quote, courses: ['mkt201'] })[0]?.path).toBe(
      'courses[0]',
    );
  });

  it('ties an asset quote to its asset and a series symbol to its series', () => {
    expect(validate(marketSymbolSchema, { ...quote, asset: null })).toEqual([
      { path: 'asset', message: 'an asset quote names its asset' },
    ]);
    expect(validate(marketSymbolSchema, { ...quote, series: 'example-gold-usd-close' })).toEqual([
      { path: 'series', message: 'an asset quote feeds no series' },
    ]);
    expect(validate(marketSymbolSchema, { ...series, series: null })).toEqual([
      { path: 'series', message: 'a series symbol names its series' },
    ]);
    expect(validate(marketSymbolSchema, { ...series, asset: 'btc' })).toEqual([
      { path: 'asset', message: 'a series symbol has no asset or levels symbol' },
    ]);
  });

  it('takes an optional unit for a series symbol (ADR-158)', () => {
    expect(parseMarketSymbol(series)).not.toHaveProperty('unit');
    expect(parseMarketSymbol({ ...series, unit: 'index points' })).toMatchObject({
      unit: 'index points',
    });
    expect(validate(marketSymbolSchema, { ...series, unit: ' ' })[0]?.path).toBe('unit');
    expect(validate(marketSymbolSchema, { ...series, unit: 'x'.repeat(101) })[0]?.path).toBe(
      'unit',
    );
    expect(validate(marketSymbolSchema, { ...quote, unit: 'USD' })).toEqual([
      { path: 'unit', message: 'an asset quote is priced in its quote currency' },
    ]);
  });
});
