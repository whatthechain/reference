import { describe, expect, it } from 'vitest';
import {
  accessCellSchema,
  addDays,
  basisIssues,
  bundleSchema,
  DATE_PRECISIONS,
  datePrecision,
  deskOnlyIssues,
  entitiesSchema,
  ENFORCEMENT_ACTIONS,
  entityProductRefs,
  entityRegisterRefs,
  partiesOf,
  EVENT_KINDS,
  eventsFileSchema,
  fileEvidence,
  hasStatedLicence,
  isValidLei,
  leiSchema,
  measurementFileSchema,
  measurementProtocolSchema,
  openPeriods,
  parseAssessment,
  parseBundle,
  parseEvents,
  parseMeasurement,
  parseMeasurementProtocol,
  parseProduct,
  parseTraffic,
  periodFirstDay,
  periodLastDay,
  QUOTED_DATE_MESSAGE,
  productFactEvidence,
  trackerIssues,
  trafficFileSchema,
  validate,
} from './index.ts';
import type { FactBasis } from './research.ts';
import { APPENDIX_A_BUNDLE } from './samples.test-data.ts';

/** A valid LEI with fictional digits (check digits computed). */
const LEI = '5299000FIXTURE000189';
const DATE = '2026-10-20';
const messages = (schema: Parameters<typeof validate>[0], input: unknown) =>
  validate(schema, input).map((issue) => `${issue.path}: ${issue.message}`);

const cell = (extra: Record<string, unknown> = {}) => ({
  status: 'available',
  basis: 'provider-terms',
  evidence: ['ev-001'],
  checked_on: DATE,
  ...extra,
});

describe('access', () => {
  it('accepts the three statuses, a side and a store disagreement', () => {
    const product = parseProduct({
      id: 'hardware-wallets/example-a',
      category: 'hardware-wallets',
      name: 'Hardware A',
      availability: ['DE', 'AT'],
      access: {
        AT: cell({ side: 'buy' }),
        DE: cell(),
        US: cell({ status: 'excluded', store_disagrees: true }),
        FR: { status: 'unknown', basis: 'provider-help', checked_on: DATE },
      },
    });
    expect(product.access?.['FR']?.evidence).toBeUndefined();
  });

  it('refuses a side or store flag on the wrong status, missing evidence and a store basis', () => {
    expect(messages(accessCellSchema, cell({ status: 'excluded', side: 'sell' }))).toEqual([
      'side: only with status available',
    ]);
    expect(messages(accessCellSchema, cell({ store_disagrees: true }))).toEqual([
      'store_disagrees: only with status excluded',
    ]);
    expect(messages(accessCellSchema, cell({ evidence: [] }))).toEqual([
      'evidence: must cite at least one evidence item when available',
    ]);
    expect(messages(accessCellSchema, cell({ basis: 'store' }))[0]).toMatch(/^basis: /);
    expect(messages(accessCellSchema, cell({ store_disagrees: false }))[0]).toMatch(
      /^store_disagrees: only true/,
    );
  });

  it('requires availability to be exactly the available jurisdictions', () => {
    expect(() =>
      parseProduct({
        id: 'hardware-wallets/example-a',
        category: 'hardware-wallets',
        name: 'Hardware A',
        availability: ['DE', 'GB'],
        access: { AT: cell(), DE: cell() },
      }),
    ).toThrow(
      'availability: must be the jurisdictions access records as available (missing AT, not available in access: GB)',
    );
  });
});

describe('entities', () => {
  const contracting = (extra: Record<string, unknown> = {}) => ({
    jurisdictions: ['all'],
    name: 'Example Ltd',
    country: 'MT',
    evidence: ['ev-001'],
    ...extra,
  });

  it('accepts contracting entities, a provider by product and a custodian by entity', () => {
    const parsed = entitiesSchema.parse({
      contracting: [
        contracting({ lei: LEI, register: { source: 'src-example-register', entry: 'MT-1' } }),
        contracting({ jurisdictions: ['DE', 'AT'], country: 'DE' }),
        contracting({ role: 'fiat-funds', country: 'FR' }),
      ],
      infrastructure_provider: { product: 'exchanges/other', evidence: ['ev-002'] },
      custodian: { entity: { name: 'Custody GmbH', country: 'DE' }, evidence: ['ev-003'] },
    });
    expect(parsed.contracting[0]?.role).toBe('terms');
    expect(entityProductRefs(parsed)).toEqual([
      { product: 'exchanges/other', path: ['entities', 'infrastructure_provider', 'product'] },
    ]);
    expect(entityProductRefs(undefined)).toEqual([]);
    expect(
      productFactEvidence({ entities: parsed, access: { DE: accessCellSchema.parse(cell()) } }).map(
        (ref) => `${ref.path.join('.')}=${ref.id}`,
      ),
    ).toEqual([
      'access.DE.evidence.0=ev-001',
      'entities.contracting.0.evidence.0=ev-001',
      'entities.contracting.1.evidence.0=ev-001',
      'entities.contracting.2.evidence.0=ev-001',
      'entities.infrastructure_provider.evidence.0=ev-002',
      'entities.custodian.evidence.0=ev-003',
    ]);
    expect(productFactEvidence({})).toEqual([]);
  });

  it('takes licences per entity and an affiliate that provides single products (PP-M3)', () => {
    const licence = (extra: Record<string, unknown> = {}) => ({
      regime: 'mica',
      type: 'CASP authorisation',
      supervisor: 'AFM',
      services: ['custody', 'exchange'],
      register: { source: 'src-example-register', entry: 'NL-1' },
      since: '2024-12',
      passported_to: ['DE', 'AT'],
      evidence: ['ev-004'],
      ...extra,
    });
    const parsed = entitiesSchema.parse({
      contracting: [
        contracting({ country: 'NL', licences: [licence()] }),
        contracting({
          role: 'service-provider',
          name: 'Example Custody B.V.',
          country: 'NL',
          services: ['lending', 'margin'],
        }),
      ],
    });
    expect(parsed.contracting[0]?.licences?.[0]?.since).toBe('2024-12');
    expect(productFactEvidence({ entities: parsed }).map((ref) => ref.path.join('.'))).toEqual([
      'entities.contracting.0.evidence.0',
      'entities.contracting.0.licences.0.evidence.0',
      'entities.contracting.1.evidence.0',
    ]);
    expect(
      messages(entitiesSchema, {
        contracting: [
          contracting({
            country: 'NL',
            services: ['lending'],
            licences: [licence({ passported_to: ['NL'] }), licence({ evidence: [] })],
          }),
          contracting({ role: 'service-provider', name: 'Other B.V.' }),
        ],
      }).sort(),
    ).toEqual([
      "contracting[0].licences[0].passported_to: must not name the entity's own country (NL)",
      'contracting[0].licences[1].evidence: must cite at least one evidence item',
      'contracting[0].licences[1]: the same licence twice',
      'contracting[0].services: only with role service-provider',
      'contracting[1].services: required with role service-provider (the products it provides)',
    ]);
  });

  it('takes register searches and a licence limited to a state (PP-M4)', () => {
    const check = (extra: Record<string, unknown> = {}) => ({
      register: 'src-esma-casp-register',
      checked_on: '2026-12-15',
      result: 'no-entry',
      query: 'Example Ltd',
      evidence: ['ev-005'],
      ...extra,
    });
    const parsed = entitiesSchema.parse({
      contracting: [
        contracting({
          country: 'US',
          register: { source: 'src-example-register', entry: 'US-1' },
          licences: [
            {
              regime: 'us-money-transmitter-licence',
              type: 'Money transmitter licence',
              supervisor: 'Texas Department of Banking',
              subdivision: 'US-TX',
              register: { source: 'src-us-nmls', entry: '123' },
              evidence: ['ev-004'],
            },
          ],
          register_checks: [check()],
        }),
      ],
      custodian: {
        entity: {
          name: 'Custody GmbH',
          country: 'DE',
          register: { source: 'src-de-hr', entry: 'HRB 1' },
        },
        evidence: ['ev-003'],
      },
    });
    expect(parsed.contracting[0]?.licences?.[0]?.subdivision).toBe('US-TX');
    expect(productFactEvidence({ entities: parsed }).map((ref) => ref.path.join('.'))).toContain(
      'entities.contracting.0.register_checks.0.evidence.0',
    );
    expect(entityRegisterRefs(parsed).map((ref) => `${ref.path.join('.')}=${ref.id}`)).toEqual([
      'entities.contracting.0.register.source=src-example-register',
      'entities.contracting.0.licences.0.register.source=src-us-nmls',
      'entities.contracting.0.register_checks.0.register=src-esma-casp-register',
      'entities.custodian.entity.register.source=src-de-hr',
    ]);
    expect(entityRegisterRefs(undefined)).toEqual([]);
    const mica = (extra: Record<string, unknown> = {}) => ({
      regime: 'mica',
      type: 'CASP authorisation',
      supervisor: 'MFSA',
      register: { source: 'src-esma-casp-register', entry: 'MT-1' },
      evidence: ['ev-004'],
      ...extra,
    });
    expect(
      messages(entitiesSchema, {
        contracting: [
          contracting({
            licences: [mica({ subdivision: 'Texas' })],
            register_checks: [check({ checked_on: '2026-12', result: 'withdrawn', evidence: [] })],
          }),
        ],
      }).sort(),
    ).toEqual([
      'contracting[0].licences[0].subdivision: must be an ISO 3166-2 code (US-TX)',
      'contracting[0].register_checks[0].checked_on: must be a date (YYYY-MM-DD)',
      'contracting[0].register_checks[0].evidence: must cite at least one evidence item',
      'contracting[0].register_checks[0].result: Invalid input: expected "no-entry"',
    ]);
    expect(
      messages(entitiesSchema, {
        contracting: [
          contracting({
            licences: [mica()],
            register_checks: [check(), check({ register: 'src-other-register' }), check()],
          }),
        ],
      }).sort(),
    ).toEqual([
      'contracting[0].register_checks[0].register: the entity has an entry in this register (its own register key or a licence)',
      'contracting[0].register_checks[2].register: the entity has an entry in this register (its own register key or a licence)',
      'contracting[0].register_checks[2].register: the same register twice',
    ]);
  });

  it('accepts joint counterparties and several providers, with a path per party', () => {
    const parsed = entitiesSchema.parse({
      contracting: [
        contracting({ jurisdictions: ['DE'], name: 'Joint One Ltd' }),
        contracting({ jurisdictions: ['DE'], name: 'Joint Two Ltd' }),
      ],
      infrastructure_provider: [
        { product: 'exchanges/other', evidence: ['ev-002'] },
        { entity: { name: 'Infra AG', country: 'CH' }, evidence: ['ev-003'] },
      ],
    });
    expect(partiesOf(parsed, 'infrastructure_provider').map((p) => p.path)).toEqual([
      ['entities', 'infrastructure_provider', 0],
      ['entities', 'infrastructure_provider', 1],
    ]);
    expect(partiesOf(parsed, 'custodian')).toEqual([]);
    expect(entityProductRefs(parsed)).toEqual([
      { product: 'exchanges/other', path: ['entities', 'infrastructure_provider', 0, 'product'] },
    ]);
    expect(productFactEvidence({ entities: parsed }).map((ref) => ref.path.join('.'))).toEqual([
      'entities.contracting.0.evidence.0',
      'entities.contracting.1.evidence.0',
      'entities.infrastructure_provider.0.evidence.0',
      'entities.infrastructure_provider.1.evidence.0',
    ]);
  });

  it('refuses the same entity twice for a role and jurisdiction, and the same party twice', () => {
    expect(
      messages(entitiesSchema, {
        contracting: [
          contracting({ jurisdictions: ['DE'], name: 'Same Ltd' }),
          contracting({ jurisdictions: ['AT', 'DE'], name: ' same  LTD ' }),
          // Another role: not a repeat.
          contracting({ jurisdictions: ['DE'], name: 'Same Ltd', role: 'fiat-funds' }),
        ],
        infrastructure_provider: [
          { entity: { name: 'Infra AG', country: 'CH' }, evidence: ['ev-001'] },
          { entity: { name: 'infra ag', country: 'CH' }, evidence: ['ev-001'] },
          { entity: { name: 'Infra AG', country: 'DE' }, evidence: ['ev-001'] },
        ],
        custodian: [],
      }),
    ).toEqual([
      'infrastructure_provider[1]: the same party twice',
      'custodian: must name at least one party',
      'contracting[1].jurisdictions[1]: the same terms entity twice for DE',
    ]);
  });

  it('refuses all with codes, a repeated jurisdiction and role, and a party with both or neither', () => {
    expect(
      messages(entitiesSchema, {
        contracting: [
          contracting({ jurisdictions: ['all', 'DE'] }),
          contracting({ jurisdictions: ['DE'] }),
          contracting({ jurisdictions: ['DE'] }),
        ],
        infrastructure_provider: {
          product: 'exchanges/other',
          entity: { name: 'X', country: 'DE' },
          evidence: ['ev-001'],
        },
        custodian: { evidence: ['ev-001'] },
      }),
    ).toEqual([
      'contracting[0].jurisdictions: all stands alone',
      'infrastructure_provider: needs exactly one of product or entity',
      'custodian: needs exactly one of product or entity',
      'contracting[1].jurisdictions[0]: the same terms entity twice for DE',
      'contracting[2].jurisdictions[0]: the same terms entity twice for DE',
    ]);
    expect(messages(entitiesSchema, { contracting: [] })).toEqual([
      'contracting: must name at least one contracting entity',
    ]);
    expect(messages(entitiesSchema, { contracting: [contracting({ type: 'person' })] })).toEqual([
      'contracting[0]: unknown key "type"',
    ]);
  });

  it('checks LEI check digits (ISO 7064 MOD 97-10)', () => {
    expect(isValidLei(LEI)).toBe(true);
    expect(isValidLei('5299000FIXTURE000188')).toBe(false);
    expect(isValidLei('lowercase')).toBe(false);
    expect(validate(leiSchema, '5299000FIXTURE000188')[0]?.message).toBe(
      'LEI check digits do not match (ISO 7064 MOD 97-10)',
    );
  });
});

describe('basis', () => {
  const criterion = {
    id: 'security',
    sub_criteria: { items: [{ id: 'secure-element' }, { id: 'audits' }] },
  };
  const fact = (status: FactBasis['status']) => ({
    status,
    independent_sources: 1,
    checked_on: DATE,
  });

  it('parses on rated and unrated criteria', () => {
    const parsed = parseAssessment({
      product_id: 'hardware-wallets/example-a',
      method_version: '1.5.0',
      criteria: {
        security: {
          score: 80,
          confidence: 'high',
          rationale: 'Documented.',
          basis: { audits: fact('found') },
        },
        privacy: { score: null, confidence: null, basis: { privacy: fact('needs_test') } },
      },
    });
    expect(parsed.criteria['privacy']?.basis?.['privacy']?.status).toBe('needs_test');
  });

  it('allows the sub-criterion ids, or the criterion id on a flat criterion', () => {
    expect(
      basisIssues(criterion, { basis: { audits: fact('found'), security: fact('found') } }, [
        'criteria',
        'security',
      ]),
    ).toEqual([
      {
        path: ['criteria', 'security', 'basis', 'security'],
        message: 'not a sub-criterion of security (has: secure-element, audits)',
      },
    ]);
    expect(basisIssues({ id: 'privacy' }, { basis: { privacy: fact('found') } }, [])).toEqual([]);
    expect(basisIssues({ id: 'privacy' }, {}, [])).toEqual([]);
  });

  it('ties not_applicable to the sub-score na', () => {
    expect(
      basisIssues(
        criterion,
        {
          sub_scores: { audits: 'na', 'secure-element': 50 },
          basis: { audits: fact('found'), 'secure-element': fact('not_applicable') },
        },
        [],
      ).map((issue) => issue.message),
    ).toEqual([
      'must be not_applicable: the sub-score is na',
      'not_applicable needs the sub-score na',
    ]);
    expect(
      basisIssues(
        criterion,
        { sub_scores: { audits: 'na' }, basis: { audits: fact('not_applicable') } },
        [],
      ),
    ).toEqual([]);
  });
});

describe('events', () => {
  const event = (extra: Record<string, unknown> = {}) => ({
    id: 'evt-2024-theft',
    kind: 'theft',
    start: '2024-03-02',
    summary: 'Fictional.',
    evidence: ['ev-001'],
    ...extra,
  });
  const file = (events: unknown[], extra: Record<string, unknown> = {}) => ({
    product_id: 'exchanges/a',
    ...extra,
    events,
  });

  it('parses dated events and lists their evidence', () => {
    const parsed = parseEvents(
      file([
        event({ amount_usd: 100, amount_basis: 'on-chain' }),
        event({ id: 'evt-2025-pause', kind: 'suspension', start: '2025-01-01', end: '2025-01-02' }),
      ]),
    );
    expect(parsed.coverage).toBeUndefined();
    expect(fileEvidence(parsed)).toEqual([
      { id: 'ev-001', path: ['events', 0, 'evidence', 0] },
      { id: 'ev-001', path: ['events', 1, 'evidence', 0] },
    ]);
  });

  it('accepts every kind, amounts with a currency or in US dollars alone, and the kind-only fields', () => {
    const kinds = EVENT_KINDS.map((kind, i) =>
      event({ id: `evt-${String(i)}-${kind}`, kind, start: `2024-01-${String(10 + i)}` }),
    );
    expect(parseEvents(file(kinds)).events).toHaveLength(9);
    const parsed = parseEvents(
      file([
        event({
          amount: 5,
          currency: 'EUR',
          amount_basis: 'tracker',
          compensation: 'pledged',
          subject: 'partner',
          ongoing: true,
        }),
        ...ENFORCEMENT_ACTIONS.map((action, i) =>
          event({
            id: `evt-act-${String(i)}`,
            kind: 'enforcement',
            start: '2024-04-01',
            action,
            authority: { name: 'Example Authority', country: 'EU' },
          }),
        ),
        event({
          id: 'evt-many',
          kind: 'enforcement',
          start: '2024-05-01',
          authority: [
            { name: 'Lead', country: 'US' },
            { name: 'Second', country: 'US' },
          ],
          amount_usd: 7,
          amount_basis: 'court',
        }),
        event({
          id: 'evt-vuln',
          kind: 'vulnerability',
          start: '2024-06-01',
          reported: '2024-05-01',
          fixed: '2024-05-20',
          disclosed: '2024-06-01',
          severity: 'critical',
        }),
        event({ id: 'evt-vuln-open', kind: 'vulnerability', start: '2024-07-01', unfixed: true }),
      ]),
    );
    expect(parsed.events[1]?.authority).toEqual([{ name: 'Example Authority', country: 'EU' }]);
    expect(parsed.events.find((e) => e.id === 'evt-many')?.authority).toHaveLength(2);
    expect(parsed.events.map((e) => e.action).filter(Boolean)).toEqual([...ENFORCEMENT_ACTIONS]);
  });

  it('refuses contradicting dates, unpaired amounts and fields on the wrong kind', () => {
    expect(
      messages(
        eventsFileSchema,
        file([
          event({ id: 'evt-a', end: '2024-03-03', ongoing: true }),
          event({ id: 'evt-b', amount: 5 }),
          event({ id: 'evt-c', currency: 'eur', amount_usd: 1.5 }),
          event({ id: 'evt-d', amount_usd: 3 }),
          event({ id: 'evt-e', amount_basis: 'press' }),
          event({
            id: 'evt-f',
            kind: 'data',
            compensation: 'full',
            action: 'fine',
            authority: { name: 'A', country: 'US' },
            reported: '2024-01-01',
            disclosed: '2024-01-01',
            fixed: '2024-01-01',
            unfixed: true,
            severity: 'low',
          }),
          event({
            id: 'evt-g',
            kind: 'vulnerability',
            reported: '2024-02-01',
            fixed: '2024-01-01',
          }),
          event({ id: 'evt-h', kind: 'vulnerability', fixed: '2024-01-01', unfixed: true }),
          event({ id: 'evt-i', kind: 'enforcement', authority: [], ongoing: false }),
          event({ id: 'evt-j', kind: 'enforcement', action: 'other', person: 'x' }),
          event({ id: 'evt-k', subject: 'account-holder', amount: -1, currency: 'USD' }),
        ]),
      ),
    ).toEqual([
      'events[0].ongoing: not with an end',
      'events[1].currency: amount and currency go together',
      'events[1].amount_basis: required with an amount',
      'events[2].currency: must be an ISO 4217 code',
      'events[2].amount_usd: must be an integer (whole units)',
      'events[3].amount_basis: required with an amount',
      'events[4].amount_basis: only with amount or amount_usd',
      'events[5].unfixed: not with a fixed date',
      'events[5].compensation: only for kind theft',
      'events[5].action: only for kind enforcement',
      'events[5].authority: only for kind enforcement',
      'events[5].reported: only for kind vulnerability',
      'events[5].disclosed: only for kind vulnerability',
      'events[5].fixed: only for kind vulnerability',
      'events[5].unfixed: only for kind vulnerability',
      'events[5].severity: only for kind vulnerability',
      'events[6].fixed: must not be before reported',
      'events[7].unfixed: not with a fixed date',
      'events[8].ongoing: only true (leave it out otherwise)',
      'events[8].authority: must name at least one authority',
      'events[9].action: Invalid option: expected one of "conviction"|"guilty-plea"|"fine"|"settlement"|"licence-withdrawal"|"order"|"deferred-prosecution"|"prosecution"|"reprimand"',
      'events[9]: unknown key "person"',
      'events[10].amount: must not be negative',
      'events[10].subject: Invalid option: expected one of "platform"|"users"|"single-account"|"group"|"protocol"|"interface"|"device"|"app"|"partner"',
    ]);
  });

  it('refuses ids out of order, duplicates and missing evidence', () => {
    expect(
      messages(
        eventsFileSchema,
        file([
          event({ id: 'evt-b', start: '2025-01-02', end: '2025-01-01' }),
          event({ id: 'evt-a', kind: 'data' }),
          event({ id: 'evt-a' }),
          event({ id: 'bad' }),
          event({ id: 'evt-c', evidence: [] }),
        ]),
      ),
    ).toEqual([
      'events[0].end: must not be before start',
      'events[3].id: must be evt-<slug>',
      'events[4].evidence: must cite at least one evidence item',
      'events[2].id: duplicate id "evt-a"',
      'events[1]: events must be sorted by start, then id',
      'events[3]: events must be sorted by start, then id',
    ]);
  });

  it('checks events against the coverage of their kind', () => {
    const coverage = [
      { kinds: ['theft', 'data'], from: '2020-01-01', to: '2026-10-31' },
      { kinds: ['enforcement'], from: '2023-01-01', to: '2026-10-31' },
    ];
    expect(parseEvents(file([], { coverage })).events).toEqual([]);
    expect(
      parseEvents(
        file([event(), event({ id: 'evt-x', kind: 'enforcement', start: '2024-05-01' })], {
          coverage,
        }),
      ).coverage,
    ).toHaveLength(2);
    expect(
      messages(
        eventsFileSchema,
        file(
          [
            event({ id: 'evt-a', start: '2019-12-31' }),
            event({ id: 'evt-b', kind: 'enforcement', start: '2022-06-01' }),
            event({ id: 'evt-c', kind: 'outage', start: '2024-01-01' }),
            event({ id: 'evt-d', start: '2026-11-01' }),
          ],
          {
            coverage: [
              ...coverage,
              { kinds: ['data', 'outage', 'outage'], from: '2024-02-01', to: '2024-01-01' },
              { kinds: [], from: '2024-01-01', to: '2024-01-01' },
            ],
          },
        ),
      ),
    ).toEqual([
      'coverage[2].kinds[2]: duplicate "outage"',
      'coverage[2].to: must not be before from',
      'coverage[3].kinds: must name at least one kind',
      'coverage[2].kinds[0]: kind data is covered twice',
      'events[0].start: outside the coverage of theft (2020-01-01 to 2026-10-31)',
      'events[1].start: outside the coverage of enforcement (2023-01-01 to 2026-10-31)',
      'events[2].start: outside the coverage of outage (2024-02-01 to 2024-01-01)',
      'events[3].start: outside the coverage of theft (2020-01-01 to 2026-10-31)',
    ]);
    expect(
      messages(eventsFileSchema, file([event({ kind: 'outage' })], { coverage: [coverage[0]] })),
    ).toEqual(['events[0].kind: kind outage is not in coverage']);
    expect(messages(eventsFileSchema, file([], { coverage: [] }))).toEqual([
      'coverage: leave it out instead',
    ]);
  });

  it('accepts a start and an end at the precision the source gives (year, month, day)', () => {
    const coverage = [{ kinds: ['theft', 'outage'], from: '2020-01-01', to: '2024-02-29' }];
    const parsed = parseEvents(
      file(
        [
          event({ id: 'evt-y', start: '2020', end: '2021-03' }),
          event({ id: 'evt-a', kind: 'outage', start: '2021-05' }),
          event({ id: 'evt-b', kind: 'outage', start: '2021-05', end: '2021-05' }),
          event({ id: 'evt-c', start: '2021-05-14', end: '2021' }),
          event({ id: 'evt-d', start: '2021-05-14', end: '2021-05-14' }),
          event({ id: 'evt-e', start: '2024-02', ongoing: true }),
        ],
        { coverage },
      ),
    );
    expect(parsed.events.map((e) => [e.start, e.end])).toEqual([
      ['2020', '2021-03'],
      ['2021-05', undefined],
      ['2021-05', '2021-05'],
      ['2021-05-14', '2021'],
      ['2021-05-14', '2021-05-14'],
      ['2024-02', undefined],
    ]);
    expect(DATE_PRECISIONS.map((p) => p)).toEqual(['year', 'month', 'day']);
    expect(['2021', '2021-05', '2021-05-14'].map(datePrecision)).toEqual(['year', 'month', 'day']);
    expect(['2021', '2024-02', '2023-02', '2021-04', '2021-05-14'].map(periodLastDay)).toEqual([
      '2021-12-31',
      '2024-02-29',
      '2023-02-28',
      '2021-04-30',
      '2021-05-14',
    ]);
    expect(['2021', '2021-05', '2021-05-14'].map(periodFirstDay)).toEqual([
      '2021-01-01',
      '2021-05-01',
      '2021-05-14',
    ]);
  });

  it('sorts mixed precisions by plain string order: 2021 before 2021-05 before 2021-05-14', () => {
    expect(
      messages(
        eventsFileSchema,
        file([
          event({ id: 'evt-a', start: '2021-05' }),
          event({ id: 'evt-b', start: '2021' }),
          event({ id: 'evt-c', start: '2021-05-14' }),
          event({ id: 'evt-d', start: '2021-05' }),
          event({ id: 'evt-e', start: '2021-06' }),
          event({ id: 'evt-f', start: '2021-05-31' }),
        ]),
      ),
    ).toEqual([
      'events[1]: events must be sorted by start, then id',
      'events[3]: events must be sorted by start, then id',
      'events[5]: events must be sorted by start, then id',
    ]);
  });

  it('refuses a malformed partial date, a partial reported, disclosed or fixed, and an end before start', () => {
    const bad = 'must be a date (YYYY, YYYY-MM or YYYY-MM-DD)';
    expect(
      messages(
        eventsFileSchema,
        file([
          event({ id: 'evt-a', start: '2021-5' }),
          event({ id: 'evt-b', start: '2021-13' }),
          event({ id: 'evt-c', start: '2021-02-30' }),
          event({ id: 'evt-d', start: 2021 }),
          event({ id: 'evt-d2', start: new Date('2021-05-14') }),
          event({ id: 'evt-e', start: '21' }),
          event({ id: 'evt-f', end: '2021-00' }),
          event({ id: 'evt-g', kind: 'vulnerability', fixed: '2024-06', reported: '2024' }),
          event({ id: 'evt-h', kind: 'vulnerability', disclosed: '2024-06' }),
        ]),
      ),
    ).toEqual([
      `events[0].start: ${bad}`,
      `events[1].start: ${bad}`,
      `events[2].start: ${bad}`,
      `events[3].start: ${QUOTED_DATE_MESSAGE}`,
      `events[4].start: ${QUOTED_DATE_MESSAGE}`,
      `events[5].start: ${bad}`,
      `events[6].end: ${bad}`,
      'events[7].reported: must be a date (YYYY-MM-DD)',
      'events[7].fixed: must be a date (YYYY-MM-DD)',
      'events[8].disclosed: must be a date (YYYY-MM-DD)',
    ]);
    expect(
      messages(
        eventsFileSchema,
        file([
          event({ id: 'evt-a', start: '2021', end: '2020-12-31' }),
          event({ id: 'evt-b', start: '2021-05', end: '2021-04' }),
          event({ id: 'evt-c', start: '2021-05-14', end: '2021-04' }),
          event({ id: 'evt-d', start: '2021-05-14', end: '2020' }),
          event({ id: 'evt-e', start: '2021-06', end: '2021-05-31' }),
        ]),
      ),
    ).toEqual([
      'events[0].end: must not be before start',
      'events[1].end: must not be before start',
      'events[2].end: must not be before start',
      'events[3].end: must not be before start',
      'events[4].end: must not be before start',
    ]);
    expect(
      messages(
        eventsFileSchema,
        file([event({ id: 'evt-a', start: '2021-05-14', end: '2021-05' })]),
      ),
    ).toEqual([]);
  });

  it("checks the first day of a partial start against its kind's coverage", () => {
    const coverage = [
      { kinds: ['theft'], from: '2020-01-02', to: '2026-10-31' },
      { kinds: ['outage'], from: '2020-01-01', to: '2026-10-30' },
    ];
    expect(
      messages(
        eventsFileSchema,
        file(
          [
            event({ id: 'evt-a', start: '2020' }),
            event({ id: 'evt-b', kind: 'outage', start: '2020' }),
            event({ id: 'evt-e', start: '2026' }),
            event({ id: 'evt-c', start: '2026-10' }),
            event({ id: 'evt-d', kind: 'outage', start: '2026-10' }),
          ],
          { coverage },
        ),
      ),
    ).toEqual(['events[0].start: outside the coverage of theft (2020-01-02 to 2026-10-31)']);
    // Coverage ends on the search date: a month-only event of the month searched is inside.
    expect(
      messages(
        eventsFileSchema,
        file(
          [
            event({ id: 'evt-a', start: '2019' }),
            event({ id: 'evt-b', start: '2026-11' }),
            event({ id: 'evt-c', start: '2026-11-10' }),
            event({ id: 'evt-d', start: '2026-12' }),
          ],
          { coverage: [{ kinds: ['theft'], from: '2020-01-01', to: '2026-11-09' }] },
        ),
      ),
    ).toEqual([
      'events[0].start: outside the coverage of theft (2020-01-01 to 2026-11-09)',
      'events[2].start: outside the coverage of theft (2020-01-01 to 2026-11-09)',
      'events[3].start: outside the coverage of theft (2020-01-01 to 2026-11-09)',
    ]);
    expect(
      messages(
        eventsFileSchema,
        file([event({ start: '2020-01', end: '2020-02' })], {
          coverage: [{ kinds: ['theft'], from: '2020-01-01', to: '2020-01-31' }],
        }),
      ),
    ).toEqual([]);
  });

  it('requires a tracker amount to cite a registered source with a stated licence', () => {
    const parsed = parseEvents(
      file([
        event({ id: 'evt-a', amount_usd: 1, amount_basis: 'tracker', evidence: ['ev-001'] }),
        event({ id: 'evt-b', amount_usd: 1, amount_basis: 'tracker', evidence: ['ev-002'] }),
        event({
          id: 'evt-c',
          amount_usd: 1,
          amount_basis: 'tracker',
          evidence: ['ev-003', 'ev-404'],
        }),
        event({ id: 'evt-d', amount_usd: 1, amount_basis: 'press', evidence: ['ev-404'] }),
      ]),
    );
    const sources: Record<string, string[]> = {
      'ev-001': ['src-open'],
      'ev-002': ['src-todo', 'src-gone'],
      'ev-003': ['src-todo'],
    };
    const licences: Record<string, string> = {
      'src-open': 'CC-BY-4.0',
      'src-todo': ' TODO(to be provided by the client)',
    };
    expect(
      trackerIssues(
        parsed,
        (id) => sources[id],
        (id) => licences[id],
      ).map((issue) => issue.path.join('.')),
    ).toEqual(['events.1.amount_basis', 'events.2.amount_basis']);
    expect(hasStatedLicence('proprietary')).toBe(true);
  });
});

describe('measurements', () => {
  const protocol = {
    id: 'order-book-depth',
    version: '1.0.0',
    name: 'Order-book depth',
    description: 'Fictional.',
    published_after_days: 30,
  };
  const period = (extra: Record<string, unknown> = {}) => ({
    start: '2026-09-01',
    end: '2026-09-30',
    median: 1.25,
    p90: 3.4,
    n: 180,
    not_filled: 0,
    ...extra,
  });
  const file = (periods: unknown[], extra: Record<string, unknown> = {}) => ({
    product_id: 'exchanges/a',
    protocol: 'order-book-depth',
    protocol_version: '1.0.0',
    series: [
      {
        metric: 'slippage',
        unit: 'bp',
        pair: 'BTC/EUR',
        order: { amount: 10000, currency: 'EUR' },
        periods,
        ...extra,
      },
    ],
  });

  it('parses a protocol and closed periods, and finds the open ones', () => {
    expect(parseMeasurementProtocol(protocol).published_after_days).toBe(30);
    const parsed = parseMeasurement(
      file([
        period({ start: '2026-08-01', end: '2026-08-31' }),
        period({ median: null, p90: null, not_filled: 180 }),
      ]),
    );
    expect(addDays('2026-09-30', 30)).toBe('2026-10-30');
    expect(openPeriods(parsed, 30, '2026-10-30')).toEqual([]);
    expect(openPeriods(parsed, 30, '2026-10-29')).toEqual([
      { path: ['series', 0, 'periods', 1, 'end'], publishableOn: '2026-10-30' },
    ]);
    expect(
      messages(measurementProtocolSchema, { ...protocol, published_after_days: 0 }),
    ).toHaveLength(1);
  });

  it('refuses inconsistent periods, overlaps and duplicate series', () => {
    expect(
      messages(
        measurementFileSchema,
        file([
          period({ end: '2026-08-01' }),
          period({ not_filled: 181 }),
          period({ start: '2026-10-01', end: '2026-10-31', median: null }),
          period({ start: '2026-11-01', end: '2026-11-30', not_filled: 180 }),
          period({ start: '2026-12-01', end: '2026-12-31', p90: 1 }),
        ]),
      ),
    ).toEqual([
      'series[0].periods[0].end: must not be before start',
      'series[0].periods[1].not_filled: must be at most n',
      'series[0].periods[2].median: must be set: some snapshots filled',
      'series[0].periods[3].median: must be null: no snapshot filled',
      'series[0].periods[3].p90: must be null: no snapshot filled',
      'series[0].periods[4].p90: must be at least the median',
    ]);
    expect(
      messages(
        measurementFileSchema,
        file([period(), period({ start: '2026-09-30', end: '2026-10-31' })]),
      ),
    ).toEqual(['series[0].periods[1].start: periods must be sorted and must not overlap']);
    const twice = file([period()]);
    twice.series.push(twice.series[0]!);
    expect(messages(measurementFileSchema, twice)).toEqual([
      'series[1]: duplicate series (slippage BTC/EUR 10000 EUR)',
    ]);
    const depth = file([period()], { metric: 'depth_1pct', unit: 'EUR', order: undefined });
    expect(messages(measurementFileSchema, depth)).toEqual([]);
    expect(messages(measurementFileSchema, file([period()], { pair: 'btc-eur' }))).toEqual([
      'series[0].pair: must be <BASE>/<QUOTE> in upper case',
    ]);
  });
});

describe('traffic', () => {
  const host = (extra: Record<string, unknown> = {}) => ({
    host: 'api.wallet.example',
    kind: 'maker',
    requests: 4,
    bytes: 100,
    ...extra,
  });
  const file = (hosts: unknown[]) => ({
    product_id: 'hardware-wallets/a',
    app: { platform: 'desktop', version: '2.3.1' },
    captured_on: DATE,
    phases: [{ id: 'sync', name: 'Sync', analytics: 'off', evidence: ['ev-001'], hosts }],
  });

  it('parses phases, an empty phase and the evidence', () => {
    const parsed = parseTraffic({
      ...file([
        host({ receives: ['xpub'] }),
        host({ host: 'cdn.example', kind: 'vendor', vendor: 'CDN' }),
      ]),
      phases: [...file([]).phases, { id: 'idle', name: 'Idle', evidence: ['ev-002'], hosts: [] }],
    });
    expect(fileEvidence(parsed).map((ref) => ref.id)).toEqual(['ev-001', 'ev-002']);
  });

  it('refuses IP addresses, vendor mismatches, recipients without data and duplicates', () => {
    expect(
      messages(
        trafficFileSchema,
        file([
          host({ host: '10.0.0.1' }),
          host({ kind: 'vendor' }),
          host({ host: 'b.example', vendor: 'X' }),
          host({ host: 'c.example', kind: 'address_recipient' }),
          host({ host: 'b.example' }),
        ]),
      ),
    ).toEqual([
      'phases[0].hosts[0].host: must be a lower-case host name (no IP address)',
      'phases[0].hosts[1].vendor: required with kind vendor',
      'phases[0].hosts[2].vendor: only with kind vendor',
      'phases[0].hosts[3].receives: required with kind address_recipient',
      'phases[0].hosts[4].host: duplicate host "b.example"',
    ]);
    const twice = file([]);
    twice.phases.push(twice.phases[0]!);
    expect(messages(trafficFileSchema, twice)).toEqual(['phases[1].id: duplicate id "sync"']);
  });
});

describe('desk-only fields', () => {
  it('names each leaked key and natural persons', () => {
    expect(
      deskOnlyIssues({
        tier: 'T1',
        access: { DE: { reach_score: 3 } },
        entities: [{ type: 'person' }, { type: 'company', gaps: [] }],
        desk_ceiling: 75,
        reach: 1,
        note: 'tier',
        events: [{ individual: 'A. Person' }],
      }),
    ).toEqual([
      { path: 'tier', message: 'desk-only field (ADR-155): never in the reference repository' },
      {
        path: 'access.DE.reach_score',
        message: 'desk-only field (ADR-155): never in the reference repository',
      },
      { path: 'entities[0].type', message: 'no natural persons: an entity is a legal person' },
      {
        path: 'entities[1].gaps',
        message: 'desk-only field (ADR-155): never in the reference repository',
      },
      {
        path: 'desk_ceiling',
        message: 'desk-only field (ADR-155): never in the reference repository',
      },
      { path: 'reach', message: 'desk-only field (ADR-155): never in the reference repository' },
      { path: 'events[0].individual', message: 'no natural persons: an entity is a legal person' },
    ]);
    expect(deskOnlyIssues('text')).toEqual([]);
  });
});

/** The Appendix A bundle with every research block, consistent; tests break one thing each. */
function researchBundle() {
  const bundle = JSON.parse(APPENDIX_A_BUNDLE) as {
    generated_at: string;
    library: Record<string, unknown> & {
      products: Record<string, unknown>[];
      assessments: { criteria: Record<string, Record<string, unknown>> }[];
    };
  };
  const lib = bundle.library;
  lib.products[0] = {
    ...lib.products[0],
    access: { AT: cell(), DE: cell({ evidence: ['ev-002'] }) },
    entities: {
      contracting: [{ jurisdictions: ['all'], name: 'A Ltd', country: 'MT', evidence: ['ev-001'] }],
      infrastructure_provider: { product: 'hardware-wallets/example-a', evidence: ['ev-001'] },
    },
  };
  lib.assessments[0]!.criteria['security']!['basis'] = {
    audits: { status: 'found', independent_sources: 2, checked_on: DATE },
  };
  lib['events'] = [
    {
      product_id: 'hardware-wallets/example-a',
      events: [
        {
          id: 'evt-a',
          kind: 'data',
          start: '2025-01-01',
          summary: 'Fictional.',
          evidence: ['ev-007'],
        },
      ],
    },
  ];
  lib['measurement_protocols'] = [
    { id: 'p', version: '1.0.0', name: 'P', description: 'Fictional.', published_after_days: 10 },
  ];
  lib['measurements'] = [
    {
      product_id: 'hardware-wallets/example-a',
      protocol: 'p',
      protocol_version: '1.0.0',
      series: [
        {
          metric: 'quote_cost',
          unit: 'percent',
          pair: 'BTC/EUR',
          periods: [
            { start: '2026-09-01', end: '2026-10-05', median: 1, p90: 2, n: 3, not_filled: 0 },
          ],
        },
      ],
    },
  ];
  lib['traffic'] = [
    {
      product_id: 'hardware-wallets/example-a',
      app: { platform: 'ios', version: '1' },
      captured_on: DATE,
      phases: [{ id: 'idle', name: 'Idle', evidence: ['ev-011'], hosts: [] }],
    },
  ];
  return bundle;
}

describe('bundle research data', () => {
  it('accepts consistent research data', () => {
    const parsed = parseBundle(researchBundle());
    expect(parsed.library.traffic).toHaveLength(1);
    expect(parsed.library.products[0]?.access?.['AT']?.status).toBe('available');
  });

  it('refuses unknown evidence, products, protocols, versions, basis keys and open periods', () => {
    const bundle = researchBundle();
    const lib = bundle.library as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    lib['products'][0].access.DE.evidence = ['ev-404'];
    lib['products'][0].entities.infrastructure_provider.product = 'hardware-wallets/gone';
    lib['assessments'][0].criteria.security.basis.security = {
      status: 'found',
      independent_sources: 0,
      checked_on: DATE,
    };
    lib['events'][0].events[0].evidence = ['ev-404'];
    lib['events'][0].events.push({
      id: 'evt-b',
      kind: 'theft',
      start: '2025-02-01',
      amount_usd: 1,
      amount_basis: 'tracker',
      summary: 'Fictional.',
      evidence: ['ev-007'],
    });
    for (const source of lib['sources']) source.licence = 'TODO(to be provided by the client)';
    lib['traffic'][0].product_id = 'hardware-wallets/gone';
    lib['measurements'][0].protocol_version = '2.0.0';
    lib['measurements'][0].series[0].periods[0].end = '2026-10-06';
    lib['measurements'].push({
      ...lib['measurements'][0],
      protocol: 'q',
      product_id: 'hardware-wallets/gone',
    });
    lib['measurement_protocols'].push(
      { ...lib['measurement_protocols'][0] },
      { ...lib['measurement_protocols'][0], id: 'a' },
    );
    expect(messages(bundleSchema, bundle)).toEqual([
      'library.products[0].access.DE.evidence[0]: unknown evidence id "ev-404"',
      'library.products[0].entities.infrastructure_provider.product: product "hardware-wallets/gone" is not in this release',
      'library.events[0].events[0].evidence[0]: unknown evidence id "ev-404"',
      'library.events[0].events[1].amount_basis: tracker: the evidence must cite a registered source with a stated licence',
      'library.traffic[0].product_id: traffic for unknown product "hardware-wallets/gone"',
      'library.traffic[0].phases[0].evidence[0]: unknown evidence id "ev-011"',
      'library.measurement_protocols[1].id: duplicate id "p"',
      'library.measurement_protocols[2].id: must be sorted by id ("a" after "p")',
      "library.measurements[0].protocol_version: must be the protocol's version (1.0.0)",
      'library.measurements[1].product_id: measurement for unknown product "hardware-wallets/gone"',
      'library.measurements[1].protocol: protocol "q" is not in measurement_protocols',
      'library.assessments[0].criteria.security.basis.security: not a sub-criterion of security (has: secure-element, audits)',
      'library.measurements[0].series[0].periods[0].end: period not closed for publication: publishable on 2026-10-16, the release is of 2026-10-15',
    ]);
  });

  it('refuses a research file out of order', () => {
    const bundle = researchBundle();
    const lib = bundle.library as Record<string, unknown[]>;
    lib['events'] = [lib['events']![0], lib['events']![0]];
    expect(messages(bundleSchema, bundle)).toEqual([
      'library.events[1].product_id: duplicate product_id "hardware-wallets/example-a"',
    ]);
  });
});
