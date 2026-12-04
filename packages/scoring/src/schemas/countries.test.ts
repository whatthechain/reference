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
  EVENT_KINDS,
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
  parseEvidenceItem,
  parseSource,
  validate,
} from './index.ts';
import type { CountriesLibrary, CountryFact, CountryFactsFile } from './countries.ts';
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
    expect(check({ reason: 'x' })).toContain('only with not_applicable');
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
    expect(FIELD_TYPES).toHaveLength(7);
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
      pending: [{ stage: 'in-parliament', effective: '2027-01-01', summary: 'A bill.', evidence: ['ev-001'], fields: { top_rate: 47 } }] });
    expect(issues(facts(income, fact({ ...plain, status: 'none_in_law', value: null, fields: { answer: 'not-levied' } })))).toEqual([]);
    expect(issues(facts(fact(plain), fact(plain)))).toEqual([]);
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
    library.rows.push({ id: 'countries/ab', name: 'Ab', retired: false });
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
