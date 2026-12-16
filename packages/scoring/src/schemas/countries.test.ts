import { describe, expect, it } from 'vitest';
import {
  bundleSchema,
  COUNTRY_EVENT_KINDS,
  countriesIssues,
  countryCatalogueSchema,
  countryEventsFileSchema,
  countryFactSchema,
  countryFactsFileSchema,
  countryRowIssues,
  countrySubCriterionSchema,
  countrySharedRecordSchema,
  currentPartOf,
  declaredValueIssues,
  EVENT_KINDS,
  FIELD_UNITS,
  FIELD_TYPES,
  FILTER_FIELD_TYPES,
  fieldValueIssues,
  factEvidence,
  isFactParts,
  parseBundle,
  parseCountryCatalogue,
  parseCountryEvents,
  parseCountryFacts,
  parseCountryRow,
  parseCountrySharedRecord,
  parseEvidenceItem,
  parseSource,
  sharedRecordIssues,
  validate,
} from './index.ts';
import type { CountriesLibrary, CountryFact, CountryFactsFile, CountryField } from './countries.ts';
import { APPENDIX_A_BUNDLE } from './samples.test-data.ts';

const SOURCE_ID = 'src-vendor-release-notes-2-3';

/** A small invented catalogue: one criterion of each shape the real one uses. */
export function catalogueSample() {
  return {
    version: '1.0.0',
    criteria: [
      {
        id: 'tax',
        name: 'Tax',
        description: 'Tax rules.',
        sub_criteria: [
          {
            id: 'income-tax',
            name: 'Income tax',
            description: 'Top rate.',
            kind: 'scored-candidate',
            speed: 'full',
            dated: true,
            scope: ['livelihood'],
          },
          {
            id: 'wealth-tax',
            name: 'Wealth tax',
            description: 'Any wealth tax.',
            kind: 'orientation',
            speed: 'full',
            dated: true,
          },
          {
            id: 'tax-level',
            name: 'Tax level',
            description: 'Revenue share of GDP.',
            kind: 'scored-candidate',
            speed: 'bulk',
          },
        ],
      },
      {
        id: 'residency',
        name: 'Residency',
        description: 'Residence and passports.',
        sub_criteria: [
          {
            id: 'permanent-residence',
            name: 'Permanent residence',
            description: 'Years to permanent residence.',
            kind: 'scored-candidate',
            speed: 'full',
            scope: ['passport', 'route'],
            route_keys: ['general', 'skilled-worker'],
          },
          {
            id: 'schools',
            name: 'Schools',
            description: 'School facts.',
            kind: 'fact-only',
            speed: 'full',
            parts: ['compulsory-years', 'language'],
          },
        ],
      },
    ],
  };
}

const ev = (id: string, sources: string[] = [SOURCE_ID]) => ({
  id,
  statement: `Statement ${id}.`,
  sources,
  retrieved_on: '2026-11-19',
  url: 'https://example.com/law',
  article: '§ 1',
  original_title: 'Gesetz',
  language: 'de',
  translation: 'desk',
});

const fact = (over: Partial<Record<keyof CountryFact, unknown>> = {}): CountryFact =>
  ({
    status: 'found',
    summary: 'Examplia sets a rule.',
    value: 'a rule',
    in_force_from: '2020-01-01',
    evidence: ['ev-001'],
    independent_sources: 1,
    checked_on: '2026-11-19',
    ...over,
  }) as CountryFact;

export function factsSample(): CountryFactsFile {
  return {
    product_id: 'countries/xa',
    profile: {
      official_name: 'Republik Examplia',
      official_name_en: 'Republic of Examplia',
      iso_alpha2: 'XA',
      tax_jurisdiction: 'Examplia (federal law; municipal surcharges vary)',
      parent: null,
      currency: 'EUR',
      official_languages: ['de'],
      authorities: {
        financial_supervisor: 'Examplia Financial Authority',
        tax_authority: 'Examplia Tax Office',
      },
      subnational: 'Five provinces.',
      evidence: ['ev-001'],
    },
    criteria: {
      tax: {
        'income-tax': fact({
          scope: ['livelihood'],
          value: { employed: '45 %', 'self-employed': '45 %' },
          pending: [
            {
              stage: 'enacted',
              effective: '2027-01-01',
              summary: 'Examplia lowers the top rate.',
              evidence: ['ev-002'],
            },
          ],
          subnational: {
            units: 'provinces',
            units_total: 5,
            units_read: ['XA-01', 'XA-02'],
            year: 2026,
            basis: 'read',
            measure: 'surcharge',
            low: { unit: 'XA-01', value: '0 %', evidence: ['ev-002'] },
            high: { unit: 'XA-02', value: '2 %', evidence: ['ev-002'] },
          },
          evidence: ['ev-001', 'ev-002'],
          independent_sources: 2,
        }),
        'wealth-tax': fact({
          status: 'none_in_law',
          summary: 'Examplia levies no wealth tax.',
          value: null,
          in_force_from: undefined,
          in_force_not_later_than: '2026-11-19',
        }),
        'tax-level': fact({ value: 38.1, in_force_from: undefined, data_year: 2024 }),
      },
      residency: {
        'permanent-residence': fact({
          scope: ['passport', 'route'],
          value: {
            'EU-EEA-CH': { all: '5 years' },
            US: { general: '5 years', 'skilled-worker': '3 years' },
          },
          in_force_from: undefined,
        }),
        schools: {
          parts: {
            'compulsory-years': fact({ value: 9, in_force_from: undefined }),
            language: fact({
              status: 'not_found',
              summary: 'No rule on the language of instruction was found.',
              value: null,
              evidence: undefined,
              independent_sources: 0,
              in_force_from: undefined,
            }),
          },
          summary: 'Examplia splits its school rules in two.',
          evidence: ['ev-001'],
          independent_sources: 1,
          checked_on: '2026-11-19',
        },
      },
    },
  };
}

const evidenceSample = () => ({
  product_id: 'countries/xa',
  items: [ev('ev-001'), ev('ev-002', ['src-example-gazette'])],
});

const eventsSample = () => ({
  product_id: 'countries/xa',
  coverage: [{ kinds: ['rule-change', 'bank-failure'], from: '2000-01-01', to: '2026-11-26' }],
  events: [
    {
      id: 'evt-2009-bank-failure',
      kind: 'bank-failure',
      start: '2009-03',
      subject: 'depositors',
      summary: 'An Examplian bank fails.',
      evidence: ['ev-002'],
    },
    {
      id: 'evt-2024-rule-change',
      kind: 'rule-change',
      start: '2024-12-30',
      subject: 'providers',
      amount: 1000,
      currency: 'EUR',
      amount_basis: 'authority',
      summary: 'Examplia applies a new law.',
      evidence: ['ev-001'],
    },
  ],
});

function librarySample(): CountriesLibrary {
  return {
    catalogue: parseCountryCatalogue(catalogueSample()),
    rows: [parseCountryRow({ id: 'countries/xa', name: 'Examplia' })],
    facts: [parseCountryFacts(factsSample())],
    evidence: [evidenceSample()],
    events: [parseCountryEvents(eventsSample())],
  } as CountriesLibrary;
}

const SOURCES = new Set([SOURCE_ID, 'src-example-gazette']);
const sourceOf = (id: string) => evidenceSample().items.find((item) => item.id === id)?.sources;
const rowIssues = (facts: unknown) =>
  countryRowIssues(parseCountryCatalogue(catalogueSample()), facts as CountryFactsFile, sourceOf);
const messages = (issues: readonly { message: string }[]) => issues.map((issue) => issue.message);

describe('country catalogue', () => {
  it('parses the sample and defaults nothing it does not hold', () => {
    const catalogue = parseCountryCatalogue(catalogueSample());
    expect(catalogue.criteria.map((c) => c.id)).toEqual(['tax', 'residency']);
  });

  it('refuses anchors, weights and direction (facts only)', () => {
    const withWeights = { ...catalogueSample(), default_weights: { tax: 100 } };
    expect(validate(countryCatalogueSchema, withWeights).length).toBeGreaterThan(0);
    const sub = { ...catalogueSample().criteria[0]!.sub_criteria[0]!, anchors: [] };
    expect(validate(countrySubCriterionSchema, sub).length).toBeGreaterThan(0);
  });

  it('requires route_keys exactly with scope route, refuses dated bulk values and repeated ids', () => {
    const base = { id: 'x', name: 'X', description: 'X.', kind: 'orientation', speed: 'full' };
    expect(
      messages(validate(countrySubCriterionSchema, { ...base, scope: ['passport', 'route'] })),
    ).toContain('required with scope route');
    expect(messages(validate(countrySubCriterionSchema, { ...base, route_keys: ['a'] }))).toContain(
      'only with scope route',
    );
    expect(
      messages(validate(countrySubCriterionSchema, { ...base, speed: 'bulk', dated: true })),
    ).toContain('bulk values carry data_year, not an in-force date');
    const twice = catalogueSample();
    twice.criteria.push(twice.criteria[0]!);
    expect(messages(validate(countryCatalogueSchema, twice))).toContain('duplicate id "tax"');
  });
});

describe('country row and facts', () => {
  it('parses a row with retired defaulting to false, and refuses other ids', () => {
    expect(parseCountryRow({ id: 'countries/xa', name: 'Examplia' }).retired).toBe(false);
    expect(() => parseCountryRow({ id: 'countries/XA', name: 'X' })).toThrow(/countries\/<ISO/);
    expect(() => parseCountryRow({ id: 'exchanges/xa', name: 'X' })).toThrow();
  });

  it('parses the sample facts and finds no row issue', () => {
    const facts = parseCountryFacts(factsSample());
    expect(rowIssues(facts)).toEqual([]);
    const schools = facts.criteria['residency']?.['schools'];
    expect(schools !== undefined && isFactParts(schools)).toBe(true);
  });

  it('refuses desk-only fields, scores and unknown keys by strictness', () => {
    for (const key of ['searched', 'gaps', 'LEGAL_REVIEW', 'score', 'tier', 'person']) {
      expect(validate(countryFactSchema, { ...fact(), [key]: 'x' }).length, key).toBeGreaterThan(0);
    }
    expect(
      validate(countryFactsFileSchema, { ...factsSample(), note: 'desk note' }).length,
    ).toBeGreaterThan(0);
  });

  it('applies the status rules', () => {
    const check = (over: Partial<CountryFact>) => messages(validate(countryFactSchema, fact(over)));
    expect(check({ status: 'not_applicable' })).toContain('required with not_applicable');
    expect(check({ reason: 'x' })).toContain('only with not_applicable or not_read');
    expect(check({ status: 'not_read' })).toContain('required with not_read');
    expect(
      check({
        status: 'not_read',
        reason: 'The register shows no count.',
        value: { entries: null },
        evidence: undefined,
        independent_sources: 0,
      }),
    ).toEqual([]);
    expect(check({ status: 'not_read', reason: 'x', fields: { count: 1 } })).toContain(
      'a not_read fact has no typed value',
    );
    expect(check({ evidence: [] })).toContain('found needs evidence');
    expect(check({ status: 'none_in_law', evidence: undefined })).toContain(
      'none_in_law needs evidence',
    );
    expect(
      check({ status: 'not_found', value: 'x', independent_sources: 0, evidence: undefined }),
    ).toContain('a not_found fact has no value');
    expect(
      check({ status: 'not_found', value: null, independent_sources: 1, evidence: undefined }),
    ).toContain('0 for a not_found fact');
    expect(
      check({ status: 'not_found', value: null, independent_sources: 0, scope: ['livelihood'] }),
    ).toContain('a not_found fact has no value to scope');
    expect(check({ scope: ['livelihood'], value: 'flat' })).toContain(
      'scope needs a value keyed by its axes',
    );
    expect(check({ in_force_not_later_than: '2019-01-01' })).toContain(
      'must not be before in_force_from',
    );
    expect(check({ in_force_from: { a: null } })).toContain(
      'null only beside in_force_not_later_than',
    );
    expect(check({ in_force_from: { a: null }, in_force_not_later_than: '2026-01-01' })).toEqual(
      [],
    );
    expect(check({ value: { a: [1, 'x', true, null] } })).toEqual([]);
    expect(check({ in_force_from: '2016-06', applies_from: { rate: '1977' }, data_year: { pisa_mathematics: 2022 } })).toEqual([]);
    expect(check({ in_force_from: '2016-06', in_force_not_later_than: '2016-05-31' })).toContain('must not be before in_force_from');
    expect(check({ data_year: { index: 1800 } }).length).toBeGreaterThan(0);
    expect(
      check({ details: { fees: 'EUR 113', processing_time: null, note: 'read with x' } }),
    ).toEqual([]);
    expect(check({ details: { 'bad key': 1 } }).length).toBeGreaterThan(0);
    expect(
      check({
        in_force_from: { AT: '2020-01-01', bna_s6: '1983-01-01', 'cash-access': '2024-01-01' },
      }),
    ).toEqual([]);
    expect(
      check({
        status: 'not_found',
        value: null,
        independent_sources: 0,
        evidence: undefined,
        details: { fees: 'x' },
      }),
    ).toContain('a not_found fact has no details');
    expect(check({ value: { a: Number.NaN } })).toContain(
      'must be plain data (text, number, true/false, list or map)',
    );
    expect(check({ value: new Date() as unknown as string })).toContain(
      'must be plain data (text, number, true/false, list or map)',
    );
  });

  it('checks sub-national notes', () => {
    const note = {
      units: 'provinces',
      units_total: 2,
      units_read: ['A', 'B', 'C'],
      year: null,
      basis: 'read',
    };
    expect(messages(validate(countryFactSchema, fact({ subnational: note })))).toContain(
      'more units read than units_total',
    );
    expect(
      messages(validate(countryFactSchema, fact({ subnational: { ...note, units_read: [] } }))),
    ).toContain('basis read with no unit read');
    expect(
      messages(validate(countryFactSchema, fact({ subnational: { ...note, units_read: 'all' } }))),
    ).toContain('all only with basis complete-list');
    expect(
      validate(
        countryFactSchema,
        fact({ subnational: { ...note, units_read: 'all', basis: 'complete-list' } }),
      ),
    ).toEqual([]);
    const named = {
      rates: {
        ...note,
        units_read: ['A'],
        values: [{ unit: 'A', value: 1, evidence: ['ev-009'] }],
      },
    };
    expect(validate(countryFactSchema, fact({ subnational: named }))).toEqual([]);
    expect(
      factEvidence(
        parseCountryFacts({ ...factsSample() }).criteria['tax']!['income-tax'] as CountryFact,
      ),
    ).toEqual(['ev-001', 'ev-002', 'ev-002', 'ev-002', 'ev-002']);
    expect(factEvidence(countryFactSchema.parse(fact({ subnational: named })))).toEqual([
      'ev-001',
      'ev-009',
    ]);
  });

  it('applies the catalogue: unknown and missing sub-criteria, parts, scopes, dates, bulk years, evidence and counts', () => {
    const base = factsSample();
    const tax = base.criteria['tax']!;
    const residency = base.criteria['residency']!;
    tax['wealth-tax'] = fact({ in_force_from: undefined });
    tax['tax-level'] = fact({ in_force_from: undefined, value: 38 });
    tax['income-tax'] = fact({
      scope: ['livelihood'],
      value: { freelance: 'x' },
      evidence: ['ev-001', 'ev-404'],
      independent_sources: 5,
    });
    residency['permanent-residence'] = fact({
      scope: ['route'],
      value: { general: 'x' },
      in_force_from: undefined,
    });
    residency['schools'] = fact({ in_force_from: undefined });
    base.criteria['other'] = {};
    (base.criteria as Record<string, unknown>)['tax'] = { ...tax, vat: fact() };
    const found = messages(rowIssues(base));
    expect(found).toEqual(
      expect.arrayContaining([
        'a law or tax fact needs in_force_from or in_force_not_later_than',
        'a bulk value needs data_year',
        'unknown livelihood key "freelance"',
        'unknown evidence id "ev-404"',
        '5 is more than the 1 source entries cited',
        "must be a leading part of the catalogue's scope (passport, route)",
        'must be recorded in parts (compulsory-years, language)',
        'criterion "other" is not in the catalogue',
        'sub-criterion "tax.vat" is not in the catalogue',
      ]),
    );
    const parts = factsSample();
    parts.criteria['residency']!['schools'] = {
      parts: {
        'compulsory-years': fact({ in_force_from: undefined }),
        extra: fact({ in_force_from: undefined }),
      },
      independent_sources: 3,
    };
    delete parts.criteria['tax']!['tax-level'];
    expect(messages(rowIssues(parts))).toEqual(
      expect.arrayContaining([
        'part language missing',
        'unknown part "extra"',
        '3 is more than the 1 source entries cited across the parts',
        'missing: every sub-criterion of the catalogue is recorded',
      ]),
    );
    const scoped = factsSample();
    scoped.criteria['residency']!['permanent-residence'] = fact({
      scope: ['passport', 'route'],
      value: { DE: 'flat', usa: { all: 'x' }, US: { investor: 'x' } },
      in_force_from: undefined,
    });
    expect(messages(rowIssues(scoped))).toEqual(
      expect.arrayContaining([
        'must be a map keyed by route',
        'unknown passport key "usa"',
        'unknown route key "investor"',
      ]),
    );
    scoped.criteria['residency']!['permanent-residence'] = fact({
      scope: ['passport'],
      value: { SG: 'citizen', 'permanent-resident': 'resident', all: 'other' },
      in_force_from: undefined,
    });
    expect(messages(rowIssues(scoped)).filter((m) => m.includes('passport key'))).toEqual([]);
  });
});

describe('catalogue-declared fields (filters decide without prose)', () => {
  const withFields = () => {
    const catalogue = catalogueSample();
    catalogue.criteria.push({
      id: 'state-society',
      name: 'State and society',
      description: 'Duties of residents.',
      sub_criteria: [
        {
          id: 'conscription',
          name: 'Conscription',
          description: 'Compulsory service.',
          kind: 'orientation',
          speed: 'full',
          fields: { compulsory_service_in_force: { type: 'boolean', description: 'Call-up in peacetime.' } },
        } as never,
        {
          id: 'languages',
          name: 'Languages',
          description: 'Languages with authorities.',
          kind: 'scored-candidate',
          speed: 'full',
          fields: { authority_languages: { type: 'languages', description: 'Languages used with authorities.' } },
        } as never,
      ],
    });
    return parseCountryCatalogue(catalogue);
  };
  const facts = (conscription: CountryFact, languages: CountryFact) => {
    const base = factsSample();
    base.criteria['state-society'] = { conscription, languages };
    return base;
  };
  const issues = (file: CountryFactsFile) => messages(countryRowIssues(withFields(), file, sourceOf));
  const plain = { in_force_from: undefined };

  it('accepts typed values in details, and none on a not-found fact', () => {
    expect(FILTER_FIELD_TYPES).toEqual(['boolean', 'languages']);
    expect(FIELD_TYPES).toHaveLength(9);
    expect(
      issues(
        facts(
          fact({ ...plain, details: { compulsory_service_in_force: false } }),
          fact({ ...plain, details: { authority_languages: [{ code: 'de' }, { code: 'hsb', regional: true }] } }),
        ),
      ),
    ).toEqual([]);
    const notFound = fact({ ...plain, status: 'not_found', summary: 'Nothing found.', value: null, evidence: undefined, independent_sources: 0 });
    expect(issues(facts(notFound, notFound))).toEqual([]);
    expect(issues(facts(fact({ ...plain, status: 'none_in_law', value: null, details: { compulsory_service_in_force: false } }), notFound))).toEqual([]);
  });

  it('requires the field on found and none-in-law facts, typed', () => {
    expect(issues(facts(fact(plain), fact({ ...plain, status: 'none_in_law', value: null })))).toEqual([
      'required: the catalogue declares the boolean field compulsory_service_in_force',
      'required: the catalogue declares the languages field authority_languages',
    ]);
    expect(
      issues(
        facts(
          fact({ ...plain, details: { compulsory_service_in_force: 'yes' } }),
          fact({ ...plain, details: { authority_languages: [{ code: 'de' }, { code: 'en' }, { code: 'de-AT' }, { code: 'xx', regional: false }] } }),
        ),
      ),
    ).toEqual(expect.arrayContaining([expect.stringContaining('boolean'), expect.stringContaining('2.code: must be an ISO 639 code'), expect.stringContaining('3.regional')]));
    expect(fieldValueIssues('languages', [{ code: 'de' }, { code: 'de', regional: true }])).toEqual(['each code once']);
    expect(fieldValueIssues('languages', [])).not.toEqual([]);
    expect(fieldValueIssues('languages', [{ code: 'en' }])).toEqual([]);
  });

  it('declares fields only on a sub-criterion without parts, and at least one', () => {
    const base = { id: 'x', name: 'X', description: 'X.', kind: 'fact-only', speed: 'full' };
    const field = { type: 'boolean', description: 'X.' };
    expect(validate(countrySubCriterionSchema, { ...base, fields: { a_b: field } })).toEqual([]);
    expect(validate(countrySubCriterionSchema, { ...base, parts: ['a', 'b'], fields: { a_b: field } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, fields: {} }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, fields: { 'Bad-Key': field } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, fields: { a: { type: 'number', description: 'X.' } } }).length).toBeGreaterThan(0);
  });
});

describe('chart declarations and typed chart values (desk prompt of 2026-12-02)', () => {
  const base = { id: 'x', name: 'X', description: 'X.', kind: 'fact-only', speed: 'full' };
  const rate = { type: 'number', unit: 'percent', unit_words: '% of income', decimals: 1 };
  const answer = { type: 'category', answers: [{ code: 'levied', label: 'Levied' }, { code: 'not-levied', label: 'Not levied' }], none_in_law: 'not-levied' };

  it('declares a chart that names declared fields of a fitting type', () => {
    expect(validate(countrySubCriterionSchema, { ...base, chart: { form: 'strip', field: 'top_rate', question: 'How high?' }, fields: { top_rate: rate } })).toEqual([]);
    expect(validate(countrySubCriterionSchema, { ...base, chart: { form: 'none' } })).toEqual([]);
    expect(validate(countrySubCriterionSchema, { ...base, chart: { form: 'strip', field: 'top_rate', question: 'How high?' } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, chart: { form: 'count', field: 'top_rate', question: 'How high?' }, fields: { top_rate: rate } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, chart: { form: 'strip', field: 'top_rate', question: 'How high' }, fields: { top_rate: rate } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, chart: { form: 'none', field: 'top_rate' }, fields: { top_rate: rate } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, parts: ['a', 'b'], chart: { form: 'strip', field: 'top_rate', question: 'How high?', part: 'a' }, fields: { top_rate: rate } })).toEqual([]);
    expect(validate(countrySubCriterionSchema, { ...base, parts: ['a', 'b'], chart: { form: 'strip', field: 'top_rate', question: 'How high?' }, fields: { top_rate: rate } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, fields: { top_rate: { ...rate, unit_words: '% of GDP' } } }).length).toBeGreaterThan(0);
    expect(validate(countrySubCriterionSchema, { ...base, fields: { answer: { ...answer, none_in_law: 'nil' } } }).length).toBeGreaterThan(0);
  });

  it('checks typed values against their declaration', () => {
    expect(fieldValueIssues('number', { value: 45, period: 2026, coverage: 'national' })).toEqual([]);
    expect(fieldValueIssues('number', { low: 45, high: 54, period: '2025', coverage: 'range' })).toEqual([]);
    expect(fieldValueIssues('number', { value: '45 %', period: 2026, coverage: 'national' }).length).toBeGreaterThan(0);
    expect(fieldValueIssues('number', { value: 45, low: 1, high: 2, period: 2026, coverage: 'range' }).length).toBeGreaterThan(0);
    expect(fieldValueIssues('amount', { amount: 100000, currency: 'EUR', per: 'per depositor and bank' })).toEqual([]);
    expect(fieldValueIssues('amount', { amount: 1, currency: 'euro' }).length).toBeGreaterThan(0);
    expect(fieldValueIssues('series', { series: { '2016': 0.5, '2025': null } })).toEqual([]);
    expect(fieldValueIssues('series', { series: {} }).length).toBeGreaterThan(0);
    expect(fieldValueIssues('steps', { steps: [{ from: 0, label: 'taxed' }, { from: 12, label: 'tax-free' }] })).toEqual([]);
  });

  const catalogue = () => {
    const c = catalogueSample();
    c.criteria.push({
      id: 'general-tax', name: 'General tax', description: 'Tax.',
      sub_criteria: [
        { ...base, id: 'income-tax', chart: { form: 'strip', field: 'top_rate', question: 'How high?' }, fields: { top_rate: rate, bands: { type: 'steps', unit: 'currency', unit_words: 'income a year' } } } as never,
        { ...base, id: 'wealth-tax', chart: { form: 'count', field: 'answer', question: 'Is there one?' }, fields: { answer } } as never,
      ],
    });
    c.criteria.push({ id: 'economy', name: 'Economy', description: 'Fetched.', values: 'platform', sub_criteria: [{ ...base, id: 'gdp-growth', speed: 'bulk' } as never] } as never);
    return parseCountryCatalogue(c);
  };
  const plain = { in_force_from: undefined };
  const facts = (income: CountryFact, wealth: CountryFact) => {
    const f = factsSample();
    f.criteria['general-tax'] = { 'income-tax': income, 'wealth-tax': wealth };
    return f;
  };
  const issues = (file: CountryFactsFile) => messages(countryRowIssues(catalogue(), file, sourceOf));

  it('accepts typed values and proposed values, and needs none', () => {
    const income = fact({ ...plain, fields: { top_rate: { value: 45, period: 2026, coverage: 'national' }, bands: { steps: [{ from: 0, rate: 0 }, { from: 12348, rate_from: 14, rate_to: 42 }], currency: 'EUR' } },
      pending: [
        { stage: 'in-parliament', effective: '2027-01-01', summary: 'A bill.', evidence: ['ev-001'], fields: { top_rate: 47 } },
        { stage: 'decided', effective: '2027-01-01', summary: 'An administrative rule decided with a date.', evidence: ['ev-001'] },
      ] });
    expect(issues(facts(income, fact({ ...plain, status: 'none_in_law', value: null, fields: { answer: 'not-levied' } })))).toEqual([]);
    expect(issues(facts(fact(plain), fact(plain)))).toEqual([]);
    expect(messages(validate(countryFactSchema, fact({ pending: [{ stage: 'proposed', effective: null, summary: 'X.', evidence: ['ev-001'] }] }))).length).toBeGreaterThan(0);
  });

  it('refuses undeclared, mistyped and misplaced typed values', () => {
    const wrong = issues(
      facts(
        fact({ ...plain, fields: { top_rate: { value: '45', period: 2026, coverage: 'national' }, other: 1, bands: { steps: [{ from: 10 }, { from: 5 }] } } }),
        fact({ ...plain, status: 'none_in_law', value: null, fields: { answer: 'levied' } }),
      ),
    );
    expect(wrong).toEqual(expect.arrayContaining([
      expect.stringContaining('field other is not declared'),
      'a none-in-law fact takes not-levied',
      'steps must rise',
      'currency steps need a currency',
    ]));
    expect(issues(facts(fact(plain), fact({ ...plain, fields: { answer: 'maybe' } })))).toEqual([expect.stringContaining('is not one of levied, not-levied')]);
    const nf = fact({ ...plain, status: 'not_found', summary: 'Nothing found.', value: null, evidence: undefined, independent_sources: 0, fields: { answer: 'levied' } });
    expect(messages(validate(countryFactSchema, nf))).toEqual(['a not_found fact has no typed value']);
  });

  it('records nothing for a criterion whose values the platform fetches', () => {
    const f = facts(fact(plain), fact(plain));
    expect(issues(f)).toEqual([]);
    f.criteria['economy'] = { 'gdp-growth': fact({ ...plain, data_year: 2025 }) };
    expect(issues(f)).toEqual(['the platform fetches this criterion: a release records no fact for it']);
  });
});

describe('country events', () => {
  it('has kinds of its own, apart from the product kinds except restriction', () => {
    expect(
      COUNTRY_EVENT_KINDS.filter((kind) => (EVENT_KINDS as readonly string[]).includes(kind)),
    ).toEqual(['restriction']);
  });

  it('parses the sample and refuses product kinds, uncovered, unsorted and inconsistent events', () => {
    expect(parseCountryEvents(eventsSample()).events).toHaveLength(2);
    const bad = eventsSample();
    expect(
      validate(countryEventsFileSchema, {
        ...eventsSample(),
        events: [
          {
            id: 'evt-2001-theft',
            kind: 'theft',
            start: '2001',
            subject: 'state',
            summary: 'x',
            evidence: ['ev-001'],
          },
        ],
      })[0]?.message,
    ).toMatch(/^Invalid option/);
    bad.events.push(
      {
        id: 'evt-2020-freeze',
        kind: 'freeze',
        start: '2020',
        subject: 'holders',
        summary: 'x',
        evidence: ['ev-001'],
      },
      {
        id: 'evt-2021-a',
        kind: 'rule-change',
        start: '2001',
        end: '2000',
        ongoing: true,
        amount: 5,
        summary: 'x',
        evidence: ['ev-001'],
      } as never,
    );
    bad.coverage.push({ kinds: ['rule-change'], from: '2000-01-01', to: '2000-01-02' });
    const found = messages(validate(countryEventsFileSchema, bad));
    expect(found).toEqual(
      expect.arrayContaining([
        'kind rule-change is covered twice',
        'events must be sorted by start, then id',
        'kind freeze is not in coverage',
        'must not be before start',
        'not with an end',
        'amount and currency go together',
        'required with an amount',
      ]),
    );
    expect(
      messages(
        validate(countryEventsFileSchema, {
          ...eventsSample(),
          events: [{ ...eventsSample().events[0], start: '1999' }],
        }),
      ),
    ).toContain('outside the coverage of bank-failure (2000-01-01 to 2026-11-26)');
    const basisOnly = { ...eventsSample().events[0]!, amount_basis: 'press' };
    expect(
      messages(validate(countryEventsFileSchema, { ...eventsSample(), events: [basisOnly] })),
    ).toContain('only with amount or amount_usd');
    expect(
      validate(countryEventsFileSchema, {
        ...eventsSample(),
        coverage: [{ kinds: ['freeze'], from: '2020-01-02', to: '2020-01-01' }],
        events: [],
      })[0]?.message,
    ).toBe('must not be before from');
  });
});

describe('evidence and sources (ADR-193 of the platform)', () => {
  it('evidence items may carry article, original title, language and translation', () => {
    expect(parseEvidenceItem(ev('ev-001')).translation).toBe('desk');
    expect(() => parseEvidenceItem({ ...ev('ev-001'), language: 'German' })).toThrow(
      /language tag/,
    );
    expect(() => parseEvidenceItem({ ...ev('ev-001'), translation: 'machine' })).toThrow();
  });

  it('sources may carry a stance', () => {
    const source = {
      id: 'src-example-index',
      publisher: 'Example Institute',
      title: 'Example index',
      url: 'https://example.com/index',
      licence: 'CC-BY-4.0',
      redistributable: true,
      attribution: 'Example Institute',
      cadence: 'annually',
      owner: 'data-desk',
      stance: 'Expert survey; the institute names its leaning.',
    };
    expect(parseSource(source).stance).toContain('Expert survey');
  });
});

describe('countries in a release bundle', () => {
  const bundleWith = (countries: unknown) => {
    const input = JSON.parse(APPENDIX_A_BUNDLE) as { library: Record<string, unknown> };
    (input.library['sources'] as unknown[]).unshift({
      id: 'src-example-gazette',
      publisher: 'Examplia Gazette',
      title: 'Official gazette',
      url: 'https://example.com/gazette',
      licence: 'public domain',
      redistributable: true,
      attribution: null,
      cadence: 'on_change',
      owner: 'data-desk',
    });
    input.library['countries'] = countries;
    return input;
  };

  it('accepts a release that carries a country row, and one that carries none', () => {
    expect(parseBundle(bundleWith(librarySample())).library.countries?.rows).toHaveLength(1);
    expect(parseBundle(JSON.parse(APPENDIX_A_BUNDLE)).library.countries).toBeUndefined();
  });

  it('refuses unknown sources, unsorted lists, files without a row and rows without files', () => {
    const library = librarySample();
    library.evidence[0]!.items[0]!.sources = ['src-nowhere'];
    library.rows.push({ id: 'countries/ab', name: 'Ab', retired: false, depth: 'researched' });
    library.facts.push({ ...library.facts[0]!, product_id: 'countries/zz' });
    const issues = countriesIssues(library, SOURCES);
    expect(messages(issues)).toEqual(
      expect.arrayContaining([
        'unknown source "src-nowhere"',
        'must be sorted ("countries/ab" after "countries/xa")',
        'facts for a row the release does not carry (countries/zz)',
        'countries/ab needs its facts and evidence',
      ]),
    );
    const viaBundle = validate(bundleSchema, bundleWith({ ...librarySample(), rows: [] }));
    expect(viaBundle.map((issue) => issue.path)).toEqual(
      expect.arrayContaining([
        'library.countries.facts[0].product_id',
        'library.countries.evidence[0].product_id',
      ]),
    );
  });

  it('places row and event issues under their file', () => {
    const library = librarySample();
    library.events![0]!.events[0]!.evidence = ['ev-999'];
    library.facts[0]!.profile.evidence = ['ev-998'];
    const issues = countriesIssues(library, SOURCES);
    expect(issues).toEqual(
      expect.arrayContaining([
        { path: ['events', 0, 'events', 0, 'evidence'], message: 'unknown evidence id "ev-999"' },
        { path: ['facts', 0, 'profile', 'evidence'], message: 'unknown evidence id "ev-998"' },
      ]),
    );
  });
});

describe('comparability (data model of 2026-12-09, rules R1 to R7)', () => {
  const base = { id: 'x', name: 'X', description: 'X.', kind: 'fact-only', speed: 'full' };
  const months = { type: 'number', unit: 'months', unit_words: 'months held before a gain is tax-free', decimals: 0, none_in_law: 'omit' };
  const scale = {
    type: 'category',
    answers: [
      { code: 'not-taxed', label: 'Not taxed at all', end: 'low' },
      { code: 'after-holding-period', label: 'Tax-free after a holding period' },
      { code: 'no-relief', label: 'No relief', end: 'high' },
    ],
    none_in_law: 'no-relief',
  };
  const holding = (chart: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
    ...base,
    chart: { form: 'count', field: 'answer', question: 'Are gains tax-free after a holding period?', basis: 'A private person who buys crypto today and sells it later.', order: 'scale', part: 'current', more: ['months'], ...chart },
    fields: { answer: scale, months },
    ...extra,
  });
  const check = (sub: unknown) => messages(validate(countrySubCriterionSchema, sub));

  it('R1: a chart states its basis, only with a form other than none, and needs it with the new keys', () => {
    expect(check(holding())).toEqual([]);
    const { basis: _basis, ...noBasis } = holding().chart;
    expect(check({ ...holding(), chart: noBasis })).toEqual(['required with order, part current (R1)']);
    const strip = { form: 'strip', field: 'n', question: 'How many?' };
    const count = { type: 'number', unit: 'entries', unit_words: 'register entries', decimals: 0 };
    expect(check({ ...base, chart: strip, fields: { n: count } })).toEqual([]);
    expect(check({ ...base, chart: { ...strip, universe: 'national' }, fields: { n: count } })).toEqual(['required with universe (R1)']);
    expect(check({ ...base, chart: { form: 'none', basis: 'Anyone.' } })).toEqual(['only with a form other than none']);
    expect(check({ ...base, chart: { ...strip, basis: '' }, fields: { n: count } }).length).toBeGreaterThan(0);
  });

  it('tooltip: number or amount fields beside the drawn value, declared, neither drawn nor under more', () => {
    const rate = (words: string) => ({ type: 'number', unit: 'percent', unit_words: words, decimals: 1, none_in_law: 'omit' });
    const corporate = (chart: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) => ({
      ...base,
      chart: { form: 'strip', field: 'rate', question: 'What tax do companies pay on profit?', tooltip: ['small_business_rate'], ...chart },
      fields: { rate: rate('% of profit'), small_business_rate: rate('% of profit up to the small business limit'), ...fields },
    });
    expect(check(corporate())).toEqual([]);
    expect(check(corporate({ tooltip: ['missing'] }))).toEqual(['tooltip field missing is not declared']);
    expect(check(corporate({ tooltip: ['rate'] }))).toEqual(['rate is drawn or listed under more, not a tooltip']);
    expect(check(corporate({ more: ['small_business_rate'] }))).toEqual(['small_business_rate is drawn or listed under more, not a tooltip']);
    expect(check(corporate({}, { small_business_rate: { type: 'category', answers: [{ code: 'yes', label: 'Yes' }, { code: 'no', label: 'No' }] } }))).toEqual([
      'a tooltip shows a number or an amount, not category',
    ]);
    expect(check({ ...base, chart: { form: 'none', tooltip: ['small_business_rate'] } })).toEqual(['only with a form other than none']);
    expect(check(corporate({ tooltip: [] })).length).toBeGreaterThan(0);

    // A unit's values carry the tooltip fields (shape (a), 2026-12-09) and its own earlier value.
    const catalogue = catalogueSample();
    catalogue.criteria.push({ id: 'ecosystem', name: 'Ecosystem', description: 'Ecosystem.', sub_criteria: [{ ...corporate(), id: 'corporate-tax' } as never] });
    const unit = (tooltip: Record<string, unknown>, evidence = ['ev-001']) => ({
      unit: 'ON',
      value: '11.5 %',
      evidence: ['ev-001'],
      previous: '12 % before 2020-01-01',
      tooltip: Object.fromEntries(Object.entries(tooltip).map(([name, value]) => [name, { value, evidence, previous: '3.2 % before 2026-07-01' }])),
    });
    const withUnit = (end: unknown) => {
      const f = factsSample();
      f.criteria['ecosystem'] = {
        'corporate-tax': fact({ subnational: { units: 'provinces', units_total: 1, units_read: ['ON'], year: 2026, basis: 'complete-list', values: [end] } }),
      };
      return messages(countryRowIssues(parseCountryCatalogue(catalogue), parseCountryFacts(f), sourceOf));
    };
    expect(withUnit(unit({ small_business_rate: '2.2 %' }))).toEqual([]);
    expect(withUnit(unit({ rate: '11.5 %' }))).toEqual(['rate is not a tooltip field of the chart']);
    expect(withUnit(unit({ small_business_rate: '2.2 %' }, ['ev-999']))).toEqual(['unknown evidence id "ev-999"']);
    expect(() => withUnit({ ...unit({}), extra: 1 })).toThrow('unknown key "extra"');
  });

  it('R2: part current needs no fixed parts, or parts split by date; rows name their parts by date', () => {
    expect(check(holding({}, { parts: ['acquired-before-2021-03-01', 'acquired-from-2021-03-01'] }))).toEqual([]);
    expect(check(holding({}, { parts: ['compulsory-years', 'language'] }))).toEqual([
      'current only where the parts are split by date (acquired-before-<date>, acquired-from-<date>)',
    ]);
    expect(check(holding({ part: 'acquired-from-2021-03-01' }))).toEqual(['acquired-from-2021-03-01 is not a part of the sub-criterion']);
    const names = ['acquired-before-2021-03-01', 'acquired-from-2021-03-01'];
    expect(currentPartOf(names, '2026-12-09')).toBe('acquired-from-2021-03-01');
    expect(currentPartOf(names, '2021-03-01')).toBe('acquired-from-2021-03-01');
    expect(currentPartOf(names, '2020-06-30')).toBe('acquired-before-2021-03-01');
    expect(currentPartOf(['acquired-before-2030-01-01'], '2026-12-09')).toBe('acquired-before-2030-01-01');
    expect(currentPartOf(['acquired-from-2030-01-01'], '2026-12-09')).toBeUndefined();
    expect(currentPartOf(['acquired-from-2020-01-01', 'acquired-before-2024-01-01'], '2026-12-09')).toBeUndefined();
    expect(currentPartOf(['employed', 'self-employed'], '2026-12-09')).toBeUndefined();

    const catalogue = catalogueSample();
    catalogue.criteria.push({ id: 'crypto-tax', name: 'Crypto tax', description: 'Crypto.', sub_criteria: [{ ...holding(), id: 'holding-period', dated: true } as never] });
    const f = factsSample();
    const part = (code: string) => fact({ fields: { answer: code } });
    f.criteria['crypto-tax'] = { 'holding-period': { parts: { 'acquired-before-2021-03-01': part('after-holding-period'), 'acquired-from-2021-03-01': part('no-relief') }, checked_on: '2026-12-09' } };
    const issuesOf = (file: CountryFactsFile) => messages(countryRowIssues(parseCountryCatalogue(catalogue), file, sourceOf));
    expect(issuesOf(f)).toEqual([]);
    f.criteria['crypto-tax'] = { 'holding-period': { parts: { 'before-2021': part('after-holding-period'), 'acquired-from-2021-03-01': part('no-relief') } } };
    expect(issuesOf(f)).toEqual(["the chart compares today's case: name a part acquired-before-<date> or acquired-from-<date>"]);
    f.criteria['crypto-tax'] = { 'holding-period': part('not-taxed') };
    expect(issuesOf(f)).toEqual([]);
  });

  it('R3: order scale puts at most one low end first and one high end last', () => {
    const answers = (ends: (string | undefined)[]) => ({ ...scale, answers: ends.map((end, i) => ({ code: `a-${String(i)}`, label: `A ${String(i)}`, ...(end ? { end } : {}) })), none_in_law: undefined });
    const withAnswers = (ends: (string | undefined)[]) => ({ ...holding(), fields: { answer: answers(ends), months } });
    expect(check(withAnswers(['low', undefined, 'high']))).toEqual([]);
    expect(check(withAnswers([undefined, 'high']))).toEqual([]);
    expect(check(withAnswers(['low', 'low', 'high']))).toEqual(['a scale has at most one low end and one high end']);
    expect(check(withAnswers([undefined, 'low', 'high']))).toEqual(['the low end comes first on a scale']);
    expect(check(withAnswers(['low', 'high', undefined]))).toEqual(['the high end comes last on a scale']);
    expect(check({ ...withAnswers(['low', 'high', undefined]), chart: { ...holding().chart, order: undefined, part: undefined } })).toEqual([]);
    expect(check({ ...withAnswers([undefined, undefined]), fields: { answer: { ...answers([undefined, 'middle']) }, months } }).length).toBeGreaterThan(0);
    expect(check({ ...holding(), chart: { ...holding().chart, order: 'size' } }).length).toBeGreaterThan(0);
    const steps = { type: 'steps', unit: 'months', unit_words: 'months held' };
    expect(check({ ...base, chart: { form: 'rule', field: 's', question: 'When?', basis: 'Anyone.', order: 'scale' }, fields: { s: steps } })).toEqual([
      'order scale orders a category or a number, not steps',
    ]);
  });

  const limit = { type: 'number', unit: 'usd', unit_words: 'largest cash payment allowed', decimals: 0, ends: [{ code: 'no-general-limit', label: 'No general limit on cash payments', end: 'high' }] };
  const allowance = { type: 'amount', ends: [{ code: 'no-tax', label: 'No inheritance or gift tax', end: 'high' }, { code: 'exempt', label: 'Exempt', end: 'high' }] };

  it('R3: number and amount fields declare ends; a value may be a declared end instead of a value', () => {
    expect(check({ ...base, chart: { form: 'strip', field: 'limit', question: 'How much cash?', basis: 'A payment by a private person.', order: 'scale' }, fields: { limit, allowance } })).toEqual([]);
    expect(check({ ...base, fields: { limit: { ...limit, ends: [] } } }).length).toBeGreaterThan(0);
    expect(check({ ...base, fields: { limit: { ...limit, ends: [{ code: 'x', label: 'X', end: 'middle' }] } } }).length).toBeGreaterThan(0);
    expect(check({ ...base, fields: { limit: { ...limit, ends: [{ code: 'x', label: 'X', end: 'low' }, { code: 'x', label: 'Y', end: 'high' }] } } })).toEqual(['each code once']);
    expect(check({ ...base, fields: { months: { type: 'series', unit: 'months', unit_words: 'months', ends: [] } } }).length).toBeGreaterThan(0);

    const numberField = limit as unknown as CountryField;
    const amountField = allowance as unknown as CountryField;
    const issueMessages = (field: CountryField, value: unknown) => messages(declaredValueIssues(field, value));
    expect(issueMessages(numberField, { end: 'no-general-limit', period: 2026, coverage: 'national' })).toEqual([]);
    expect(issueMessages(numberField, { value: 10000, period: 2026, coverage: 'national' })).toEqual([]);
    expect(issueMessages(numberField, { end: 'no-limit', period: 2026, coverage: 'national' })).toEqual(['"no-limit" is not one of the declared ends (no-general-limit)']);
    expect(issueMessages(numberField, { end: 'no-general-limit', value: 0, period: 2026, coverage: 'national' })).toEqual(['value: an end has no value']);
    expect(issueMessages(numberField, { end: 'no-general-limit', low: 1, high: 2, period: 2026, coverage: 'range' })).toEqual(['low: an end has no low and high', 'coverage: an end has no range']);
    expect(issueMessages(numberField, { end: 'no-general-limit', coverage: 'national' }).length).toBeGreaterThan(0);
    expect(issueMessages(months as unknown as CountryField, { end: 'no-general-limit', period: 2026, coverage: 'national' })).toEqual(['the field declares no ends']);
    expect(issueMessages(amountField, { end: 'exempt', period: 2026, coverage: 'national' })).toEqual([]);
    expect(issueMessages(amountField, { amount: 400000, currency: 'EUR', period: 2026 })).toEqual([]);
    expect(issueMessages(amountField, { end: 'none', period: 2026 })).toEqual(['"none" is not one of the declared ends (no-tax, exempt)']);
    expect(issueMessages(amountField, { end: 'exempt', amount: 0, currency: 'EUR' })).toEqual(['amount: an end has no amount', 'currency: an end has no currency']);
    expect(issueMessages(amountField, { currency: 'EUR' })).toEqual(['amount: required (or a declared end)']);
    expect(issueMessages(amountField, { amount: 1 })).toEqual(['currency: required with an amount']);
    expect(issueMessages(amountField, { amount: 1, currency: 'EUR', coverage: 'range' })).toEqual(['coverage: an amount has no range']);
    expect(issueMessages(amountField, { end: 'exempt', coverage: 'range' })).toEqual(['coverage: an end has no range']);
    expect(fieldValueIssues('number', { end: 'Not A Code', period: 2026, coverage: 'national' }).length).toBeGreaterThan(0);

    const catalogue = catalogueSample();
    catalogue.criteria.push({ id: 'money-banking', name: 'Money', description: 'Money.', sub_criteria: [{ ...base, id: 'cash-limits', fields: { limit } } as never] });
    const f = factsSample();
    f.criteria['money-banking'] = { 'cash-limits': fact({ status: 'none_in_law', value: null, in_force_from: undefined, fields: { limit: { end: 'no-general-limit', period: 2026, coverage: 'national' } } }) };
    const rows = (file: CountryFactsFile) => messages(countryRowIssues(parseCountryCatalogue(catalogue), file, sourceOf));
    expect(rows(f)).toEqual([]);
    f.criteria['money-banking'] = { 'cash-limits': fact({ in_force_from: undefined, fields: { limit: { end: 'none', value: 3, period: 2026, coverage: 'national' } } }) };
    expect(rows(f)).toEqual(['value: an end has no value', '"none" is not one of the declared ends (no-general-limit)']);
  });

  it('R4 to R6: per population on strips and tallies of counts, universe, definition and register', () => {
    const count = { type: 'number', unit: 'entries', unit_words: 'register entries', decimals: 0 };
    const tally = { form: 'tally', field: 'entries', question: 'How many firms does the register list?', basis: 'Firms in the EU register whose home is this country.', per: 'population', universe: 'eu-register' };
    expect(check({ ...base, chart: tally, fields: { entries: count } })).toEqual([]);
    expect(check({ ...base, chart: { ...tally, form: 'strip' }, fields: { entries: { ...count, unit: 'count' } } })).toEqual([]);
    expect(check({ ...base, chart: { ...tally, form: 'strip' }, fields: { entries: { ...count, unit: 'percent' } } })).toEqual(['per population divides a count (unit count or entries)']);
    expect(check({ ...base, chart: { ...tally, form: 'count', field: 'answer' }, fields: { entries: count, answer: scale } })).toEqual(['per population only on a strip or a tally']);
    expect(check({ ...base, chart: { ...tally, per: 'area' }, fields: { entries: count } }).length).toBeGreaterThan(0);
    expect(check({ ...base, chart: { ...tally, universe: 'world' }, fields: { entries: count } }).length).toBeGreaterThan(0);
    expect(check({ ...base, chart: { ...tally, universe: 'national' }, fields: { entries: count } })).toEqual([]);

    expect(fieldValueIssues('number', { value: 131, period: '2026-12-01', coverage: 'national', register: 'ESMA interim MiCA register' })).toEqual([]);
    expect(fieldValueIssues('number', { value: 30.1, period: 2025, coverage: 'national', definition: 'national-measure' })).toEqual([]);
    expect(fieldValueIssues('number', { value: 30.1, period: 2025, coverage: 'national', definition: 'National Measure' }).length).toBeGreaterThan(0);
    expect(fieldValueIssues('number', { value: 30.1, period: 2025, coverage: 'national', register: '' }).length).toBeGreaterThan(0);
    expect(fieldValueIssues('amount', { amount: 1, currency: 'EUR', definition: 'gross', register: 'Land register' })).toEqual([]);
    expect(fieldValueIssues('series', { series: { '2024': 1 }, definition: 'broad-money' })).toEqual([]);
    expect(fieldValueIssues('steps', { steps: [{ from: 0 }], register: 'Tax tables' })).toEqual([]);
    expect(fieldValueIssues('series', { series: { '2024': 1 }, source: 'elsewhere' }).length).toBeGreaterThan(0);
  });

  it('adds the unit lcu-per-usd for a currency against the dollar', () => {
    expect(FIELD_UNITS).toContain('lcu-per-usd');
    const history = { type: 'series', unit: 'lcu-per-usd', unit_words: 'units of the local currency per US dollar, yearly average' };
    expect(check({ ...base, speed: 'bulk', chart: { form: 'history', field: 'history', question: 'What has the currency done against the dollar?', basis: 'Yearly average official exchange rate.' }, fields: { history } })).toEqual([]);
    expect(check({ ...base, fields: { history: { ...history, unit: 'eur-per-usd' } } }).length).toBeGreaterThan(0);
  });

  it('researched_rows: only the listed rows record the sub-criterion, and they must', () => {
    const sub = catalogueSample().criteria[0]!.sub_criteria[1]!;
    expect(countrySubCriterionSchema.safeParse({ ...sub, researched_rows: ['countries/xa', 'countries/xb'] }).success).toBe(true);
    expect(countrySubCriterionSchema.safeParse({ ...sub, researched_rows: [] }).success).toBe(false);
    expect(countrySubCriterionSchema.safeParse({ ...sub, researched_rows: ['xa'] }).success).toBe(false);
    expect(countrySubCriterionSchema.safeParse({ ...sub, researched_rows: ['countries/xa', 'countries/xa'] }).success).toBe(false);

    const withRows = (rows: string[]) => {
      const catalogue = catalogueSample();
      catalogue.criteria[0]!.sub_criteria[1] = { ...sub, researched_rows: rows } as never;
      return parseCountryCatalogue(catalogue);
    };
    const without = factsSample();
    delete without.criteria['tax']!['wealth-tax'];

    // a listed row records it like any sub-criterion, and misses it like any
    expect(countryRowIssues(withRows(['countries/xa']), factsSample(), sourceOf)).toEqual([]);
    expect(messages(countryRowIssues(withRows(['countries/xa']), without, sourceOf))).toEqual([
      'missing: every sub-criterion of the catalogue is recorded',
    ]);
    // a row not listed leaves it out, and may not record it
    expect(countryRowIssues(withRows(['countries/xb']), without, sourceOf)).toEqual([]);
    const issues = countryRowIssues(withRows(['countries/xb']), factsSample(), sourceOf);
    expect(issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([
      ['criteria.tax.wealth-tax', 'not yet researched for this row: add the row to researched_rows when it is researched'],
    ]);
  });

  it('R7 and depth: a bulk-depth row records the bulk sub-criteria only, all of them, and no events', () => {
    expect(parseCountryRow({ id: 'countries/xa', name: 'Examplia' }).depth).toBe('researched');
    expect(parseCountryRow({ id: 'countries/xd', name: 'Delta', depth: 'bulk' }).depth).toBe('bulk');
    expect(() => parseCountryRow({ id: 'countries/xd', name: 'Delta', depth: 'partial' })).toThrow();
    const catalogue = parseCountryCatalogue(catalogueSample());
    const bulk = factsSample();
    bulk.criteria = { tax: { 'tax-level': fact({ value: 38.1, in_force_from: undefined, data_year: 2024 }) } };
    expect(countryRowIssues(catalogue, bulk, sourceOf, undefined, 'bulk')).toEqual([]);
    expect(messages(countryRowIssues(catalogue, bulk, sourceOf))).toEqual(
      expect.arrayContaining(['missing: every sub-criterion of the catalogue is recorded']),
    );
    expect(messages(countryRowIssues(catalogue, { ...bulk, criteria: {} }, sourceOf, undefined, 'bulk'))).toEqual([
      'missing: a bulk-depth row records every bulk sub-criterion',
    ]);
    expect(messages(countryRowIssues(catalogue, factsSample(), sourceOf, undefined, 'bulk'))).toEqual(
      Array(4).fill('a bulk-depth row records the bulk sub-criteria only'),
    );
    const events = parseCountryEvents(eventsSample());
    expect(messages(countryRowIssues(catalogue, bulk, sourceOf, events, 'bulk'))).toEqual(['a bulk-depth row has no events until it is researched']);

    const library = librarySample();
    library.rows = [{ ...library.rows[0]!, depth: 'bulk' }];
    library.events = undefined;
    expect(messages(countriesIssues(library, SOURCES))).toContain('a bulk-depth row records the bulk sub-criteria only');
    library.facts = [{ ...library.facts[0]!, criteria: bulk.criteria }];
    expect(countriesIssues(library, SOURCES)).toEqual([]);
  });

  const registerDecl = {
    name: 'MiCA register',
    description: 'The ESMA interim MiCA register, counted per home state.',
    fields: {
      by_home_state: { type: 'table', columns: ['home_state', 'entries', 'authorised'] },
      authorised_firms: { type: 'list', items: ['name', 'lei', 'home_state'] },
      total: { type: 'number', unit: 'entries', unit_words: 'register entries', decimals: 0 },
    },
  };
  const sharedRecord = () => ({
    record: 'eu',
    facts: {
      'casp-register': {
        status: 'found',
        summary: 'In the EU and EEA, the ESMA interim MiCA register lists 3 entries in 2 states.',
        fields: {
          by_home_state: { rows: [{ home_state: 'XA', entries: 2, authorised: 1 }, { home_state: 'XB', entries: 1, authorised: null }], period: '2026-12-01', register: 'ESMA interim MiCA register' },
          authorised_firms: { items: [{ name: 'Example Exchange AG', lei: '529900EXAMPLE0000001', home_state: 'XA' }], period: '2026-12-01' },
          total: { value: 3, period: '2026-12-01', coverage: 'national', register: 'ESMA interim MiCA register' },
        },
        evidence: ['ev-eu-001'],
        independent_sources: 1,
        checked_on: '2026-12-09',
        data_year: 2026,
      },
    },
    evidence: [{ ...ev('ev-eu-001'), language: 'en', translation: 'none', original_title: undefined, article: undefined }],
  });
  const withShared = () => {
    const c = catalogueSample() as ReturnType<typeof catalogueSample> & { shared_records?: unknown };
    c.shared_records = { eu: { 'casp-register': registerDecl } };
    return parseCountryCatalogue(c);
  };

  it('shared records: table and list fields only there, checked against their declaration', () => {
    expect(withShared().shared_records?.eu?.['casp-register']?.fields?.['by_home_state']?.type).toBe('table');
    expect(check({ ...base, fields: { by_home_state: registerDecl.fields.by_home_state } })).toEqual([
      'a table field belongs in a shared record, not on a sub-criterion',
    ]);
    expect(check({ ...base, fields: { firms: registerDecl.fields.authorised_firms } })).toEqual(['a list field belongs in a shared record, not on a sub-criterion']);
    expect(check({ ...base, chart: { form: 'tally', field: 'firms', question: 'How many?', basis: 'Anyone.' }, fields: { firms: registerDecl.fields.authorised_firms } })).toEqual(
      expect.arrayContaining(['form tally draws number, not list']),
    );
    const bad = (decl: unknown) => validate(countryCatalogueSchema, { ...catalogueSample(), shared_records: { eu: { 'casp-register': decl } } }).length;
    expect(bad({ ...registerDecl, fields: { t: { type: 'table', columns: [] } } })).toBeGreaterThan(0);
    expect(bad({ ...registerDecl, fields: { t: { type: 'list', items: ['a', 'a'] } } })).toBeGreaterThan(0);
    expect(bad({ ...registerDecl, fields: { b: { type: 'boolean', description: 'A flag.' } } })).toBeGreaterThan(0);
    expect(validate(countryCatalogueSchema, { ...catalogueSample(), shared_records: { us: { x: registerDecl } } }).length).toBeGreaterThan(0);

    const file = parseCountrySharedRecord(sharedRecord());
    expect(sharedRecordIssues(withShared(), file)).toEqual([]);
    expect(fieldValueIssues('table', { rows: [], period: 2026 })).toEqual(['rows: Too small: expected array to have >=1 items']);
    expect(fieldValueIssues('table', { rows: [{ home_state: { nested: 1 } }], period: 2026 }).length).toBeGreaterThan(0);
    expect(fieldValueIssues('list', { items: [], period: 2026 })).toEqual([]);
    expect(fieldValueIssues('list', { items: [] }).length).toBeGreaterThan(0);

    const broken = sharedRecord();
    const fields = broken.facts['casp-register'].fields as Record<string, { rows?: unknown[]; items?: unknown[] }>;
    fields['by_home_state']!.rows = [{ home_state: 'XA', entries: 2, notified: 1 }];
    fields['authorised_firms']!.items = [{ name: 'Example Exchange AG', home_state: 'XA', lei: null }];
    (broken.facts as Record<string, unknown>)['other-register'] = { ...broken.facts['casp-register'], fields: undefined };
    (broken.facts['casp-register'] as Record<string, unknown>)['evidence'] = ['ev-eu-404'];
    expect(sharedRecordIssues(withShared(), parseCountrySharedRecord(broken))).toEqual([
      { path: ['facts', 'casp-register', 'evidence'], message: 'unknown evidence id "ev-eu-404"' },
      { path: ['facts', 'casp-register', 'independent_sources'], message: '1 is more than the 0 source entries cited' },
      { path: ['facts', 'casp-register', 'fields', 'by_home_state', 'rows', 0, 'authorised'], message: 'required: declared column (null where the source holds nothing)' },
      { path: ['facts', 'casp-register', 'fields', 'by_home_state', 'rows', 0, 'notified'], message: 'not a declared column' },
      { path: ['facts', 'other-register'], message: 'eu/other-register is not declared in the catalogue\'s shared_records' },
    ]);
    const undeclared = sharedRecord();
    (undeclared.facts['casp-register'].fields as Record<string, unknown>)['extra'] = { value: 1, period: 2026, coverage: 'national' };
    expect(messages(sharedRecordIssues(withShared(), parseCountrySharedRecord(undeclared)))).toEqual(['field extra is not declared for eu/casp-register']);
    expect(validate(countrySharedRecordSchema, { ...sharedRecord(), facts: {} }).length).toBeGreaterThan(0);
    expect(validate(countrySharedRecordSchema, { ...sharedRecord(), record: 'us' }).length).toBeGreaterThan(0);
    expect(validate(countrySharedRecordSchema, { ...sharedRecord(), evidence: [sharedRecord().evidence[0], sharedRecord().evidence[0]] }).length).toBeGreaterThan(0);
  });

  it('shared records in a release: sorted, sources known, and rows cite facts the record holds', () => {
    const library = librarySample();
    library.catalogue = withShared();
    library.shared = [parseCountrySharedRecord(sharedRecord())];
    const tax = library.facts[0]!.criteria['tax']!;
    (tax['wealth-tax'] as CountryFact).shared_from = ['eu/casp-register'];
    expect(countriesIssues(library, SOURCES)).toEqual([]);
    (tax['wealth-tax'] as CountryFact).shared_from = ['eu/nothing-here'];
    library.shared[0]!.evidence[0]!.sources = ['src-nowhere'];
    library.shared.push(library.shared[0]!);
    expect(countriesIssues(library, SOURCES)).toEqual(
      expect.arrayContaining([
        { path: ['shared', 1], message: 'duplicate "eu"' },
        { path: ['shared', 0, 'evidence', 0, 'sources', 0], message: 'unknown source "src-nowhere"' },
        { path: ['facts', 0, 'criteria', 'tax', 'wealth-tax', 'shared_from', 0], message: 'eu/nothing-here is not a fact of the shared record' },
      ]),
    );
    const parts = librarySample();
    const schools = parts.facts[0]!.criteria['residency']!['schools'] as { parts: Record<string, CountryFact> };
    schools.parts['compulsory-years']!.shared_from = ['eu/nothing-here'];
    parts.catalogue = withShared();
    parts.shared = [parseCountrySharedRecord(sharedRecord())];
    expect(messages(countriesIssues(parts, SOURCES))).toEqual(['eu/nothing-here is not a fact of the shared record']);
    const notCarried = librarySample();
    (notCarried.facts[0]!.criteria['tax']!['wealth-tax'] as CountryFact).shared_from = ['eu/anything'];
    expect(countriesIssues(notCarried, SOURCES)).toEqual([]);
  });
});

describe('absence reasons, aside ends and placement, optional filters (founder decisions of 2026-12-16)', () => {
  const v = (schema: Parameters<typeof validate>[0], data: unknown) => messages(validate(schema, data));
  const reasons = [
    { code: 'not-covered-by-source', label: 'No figure: not covered by {source}', labels: { de: 'Keine Zahl: nicht von {source} erfasst', es: 'Sin cifra: no cubierto por {source}' }, state: 'draft' },
    { code: 'not-in-dataset', label: 'No figure in the dataset', labels: { de: 'Keine Zahl im Datensatz', es: 'Sin cifra en el conjunto de datos' }, state: 'draft' },
  ];
  const percent = { type: 'number', unit: 'percent', unit_words: '% more money than a year before', decimals: 1 };
  const catalogue = (withReasons = true) => {
    const c = catalogueSample() as Record<string, unknown> & ReturnType<typeof catalogueSample>;
    if (withReasons) c['absence_reasons'] = reasons;
    const level = c.criteria[0]!.sub_criteria[2] as Record<string, unknown>;
    level['fields'] = {
      figure: { ...percent, absence_source: 'Example Statistics' },
      union_figure: { ...percent, definition: 'union-m3', placement: 'aside', ends: [{ code: 'outside-union', label: 'Not part of the union', end: 'aside' }] },
      index: { type: 'number', unit: 'index', unit_words: 'points from 0 to 1', decimals: 2 },
    };
    level['chart'] = { form: 'strip', field: 'figure', question: 'How fast does money grow?' };
    c.criteria.push({
      id: 'state-society',
      name: 'State and society',
      description: 'Duties.',
      sub_criteria: [
        {
          id: 'conscription',
          name: 'Conscription',
          description: 'Compulsory service.',
          kind: 'orientation',
          speed: 'full',
          fields: {
            compulsory_service_in_force: { type: 'boolean', description: 'Call-up in peacetime.' },
            registration_required: { type: 'boolean', description: 'A duty to register.', optional: true },
          },
        } as never,
      ],
    });
    return c;
  };
  const withLevel = (level: CountryFact, conscription: CountryFact = fact({ in_force_from: undefined, details: { compulsory_service_in_force: false } })) => {
    const base = factsSample();
    base.criteria['tax']!['tax-level'] = level;
    base.criteria['state-society'] = { conscription };
    return base;
  };
  const level = (over: Partial<Record<keyof CountryFact, unknown>> = {}) => fact({ value: 2.1, in_force_from: undefined, data_year: 2024, ...over });
  const issues = (file: CountryFactsFile, withReasons = true) => messages(countryRowIssues(parseCountryCatalogue(catalogue(withReasons)), file, sourceOf));

  it('parses the list, an aside end and a field placed aside, and refuses broken ones', () => {
    expect(v(countryCatalogueSchema, catalogue())).toEqual([]);
    const twice = { ...catalogue(), absence_reasons: [reasons[0], reasons[0]] };
    expect(v(countryCatalogueSchema, twice)).toEqual(expect.arrayContaining([expect.stringContaining('each code once')]));
    const noSource = { ...catalogue(), absence_reasons: [{ ...reasons[0], labels: { de: 'Keine Zahl', es: 'Sin cifra: {source}' } }] };
    expect(v(countryCatalogueSchema, noSource)).toEqual(expect.arrayContaining([expect.stringContaining('must name the source as {source}')]));
    const unknown = { ...catalogue(), absence_reasons: [{ ...reasons[1], code: 'not-asked' }] };
    expect(v(countryCatalogueSchema, unknown).length).toBeGreaterThan(0);
    const sub = { id: 'x', name: 'X', description: 'X.', kind: 'fact-only', speed: 'bulk' };
    expect(v(countrySubCriterionSchema, { ...sub, fields: { figure: { ...percent, placement: 'aside' } } })).toEqual(
      expect.arrayContaining([expect.stringContaining('placement aside needs the definition')]),
    );
    expect(
      v(countrySubCriterionSchema, {
        ...sub,
        fields: { figure: { ...percent, definition: 'union-m3', placement: 'aside' } },
        chart: { form: 'strip', field: 'figure', question: 'How fast?' },
      }),
    ).toEqual(expect.arrayContaining([expect.stringContaining('is placed aside: the chart draws another field')]));
    expect(v(countrySubCriterionSchema, { ...sub, fields: { figure: { ...percent, ends: [{ code: 'none', label: 'None', end: 'middle' }] } } }).length).toBeGreaterThan(0);
  });

  it('accepts an absent field with a declared reason, an aside end and a value placed aside', () => {
    expect(issues(withLevel(level({ fields: { union_figure: { end: 'outside-union', period: 2024, coverage: 'national' } }, absent: { figure: 'not-covered-by-source' } })))).toEqual([]);
    expect(issues(withLevel(level({ fields: { union_figure: { value: 4.1, period: 2024, coverage: 'national', definition: 'union-m3' } }, absent: { index: 'not-in-dataset' } })))).toEqual([]);
  });

  it('refuses an absent field that is typed, undeclared, without a label or without a source name', () => {
    const typed = { figure: { value: 2.1, period: 2024, coverage: 'national' } };
    expect(v(countryFactSchema, level({ fields: typed, absent: { figure: 'not-in-dataset' } }))).toEqual(['figure has a typed value: a field is typed or absent, never both']);
    expect(v(countryFactSchema, level({ status: 'not_found', value: null, evidence: undefined, independent_sources: 0, absent: { figure: 'not-in-dataset' } }))).toEqual([
      'only on a found or none_in_law fact',
    ]);
    expect(v(countryFactSchema, level({ absent: { figure: 'unknown' } })).length).toBeGreaterThan(0);
    expect(issues(withLevel(level({ absent: { missing: 'not-in-dataset' } })))).toEqual(['field missing is not declared for this sub-criterion']);
    expect(issues(withLevel(level({ absent: { index: 'not-covered-by-source' } })))).toEqual(["not-covered-by-source needs the field's absence_source in the catalogue"]);
    expect(issues(withLevel(level({ absent: { figure: 'not-in-dataset' } })), false)).toEqual(['the catalogue declares no label for not-in-dataset (absence_reasons)']);
    const filter = withLevel(level(), fact({ in_force_from: undefined, details: { compulsory_service_in_force: false } }));
    filter.criteria['tax']!['tax-level'] = level({ absent: { figure: 'not-in-dataset' } });
    (filter.criteria['tax']!['tax-level'] as Record<string, unknown>)['absent'] = { figure: 'not-in-dataset' };
    const conscription = filter.criteria['state-society']!['conscription'] as Record<string, unknown>;
    conscription['absent'] = { compulsory_service_in_force: 'not-in-dataset' };
    expect(issues(filter)).toEqual(['compulsory_service_in_force is not a chart field']);
  });

  it('leaves an optional filter field out until a row is researched, and types it when present', () => {
    expect(issues(withLevel(level()))).toEqual([]);
    expect(issues(withLevel(level(), fact({ in_force_from: undefined, details: { compulsory_service_in_force: false, registration_required: true } })))).toEqual([]);
    expect(issues(withLevel(level(), fact({ in_force_from: undefined, details: { compulsory_service_in_force: false, registration_required: 'yes' } })))).toEqual(
      expect.arrayContaining([expect.stringContaining('boolean')]),
    );
    expect(issues(withLevel(level(), fact({ in_force_from: undefined, details: { registration_required: true } })))).toEqual([
      'required: the catalogue declares the boolean field compulsory_service_in_force',
    ]);
  });
});
