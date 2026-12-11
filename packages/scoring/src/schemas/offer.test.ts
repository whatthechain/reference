import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  offerDeskIssues,
  offerEvidence,
  offerFileSchema,
  OFFER_STATUSES,
  parseOffer,
  validate,
} from './index.ts';

const DATE = '2026-11-20';
/** The issues of an offer, sorted (zod reports nested refinements in its own order). */
const messages = (input: unknown) =>
  validate(offerFileSchema, input)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .sort();

const fixture = (name: string): Record<string, unknown> =>
  parse(
    readFileSync(
      new URL(
        `../../../../fixtures/product-facts/products/exchanges/${name}/offer.yaml`,
        import.meta.url,
      ),
      'utf8',
    ),
  ) as Record<string, unknown>;

const offer = (extra: Record<string, unknown> = {}) => ({
  product_id: 'exchanges/example',
  schema: 'offer/1',
  as_of: '2026-12-07',
  market: 'DE',
  ...extra,
});
const fact = (extra: Record<string, unknown> = {}) => ({
  status: 'yes',
  checked_on: DATE,
  evidence: ['ev-1'],
  ...extra,
});
const value = (v: unknown, extra: Record<string, unknown> = {}) => ({
  value: v,
  checked_on: DATE,
  evidence: ['ev-1'],
  ...extra,
});
const count = (extra: Record<string, unknown> = {}) =>
  value(10, { method: 'public-endpoint', market_filtered: true, ...extra });

describe('offer: the fixtures', () => {
  it('parses every fixture offer', () => {
    for (const name of ['facts-full', 'facts-partial', 'facts-broker', 'facts-bank', 'facts-unknown']) {
      expect(messages(fixture(name)), name).toEqual([]);
    }
    const full = parseOffer(fixture('facts-full'));
    expect(full.trust?.proof_of_reserves?.auditor).toBe('Example Audit LLP');
    expect(full.by_market?.['GB']?.products?.staking?.status).toBe('no');
    expect(OFFER_STATUSES).toHaveLength(6);
  });

  it('lists every cited evidence id with its path, by_market included', () => {
    const refs = offerEvidence(parseOffer(fixture('facts-bank')));
    expect(refs[0]).toEqual({ id: 'ev-terms', path: ['profile', 'form', 'evidence', 0] });
    expect(refs.at(-1)).toEqual({
      id: 'ev-terms',
      path: ['by_market', 'US', 'offered', 'evidence', 0],
    });
    expect(offerEvidence(parseOffer(offer()))).toEqual([]);
  });
});

describe('offer: refusals', () => {
  it('refuses a wrong schema literal, an unknown key and an unknown status word', () => {
    expect(
      messages(
        offer({
          schema: 'offer/2',
          extra: 1,
          products: { spot: fact({ status: 'published' }) },
        }),
      ),
    ).toEqual([
      '(root): unknown key "extra"',
      'products.spot.status: Invalid option: expected one of "yes"|"no"|"not-found"|"unknown"',
      'schema: must be offer/1',
    ]);
  });

  it('needs evidence for an asserting status, a reason only when unknown, a claim with claimed', () => {
    expect(
      messages(
        offer({
          products: {
            spot: fact({ evidence: [] }),
            staking: fact({ status: 'unknown', evidence: [], reason: 'page-blocked' }),
            earn: fact({ reason: 'not-public' }),
          },
          trust: {
            pen_test: fact({ status: 'claimed' }),
            listing_policy: fact({ status: 'not-found', evidence: [] }),
            insurance: fact({ status: 'no', claim: 'Fictional.' }),
          },
        }),
      ),
    ).toEqual([
      'products.earn.reason: only with status unknown or not-found',
      'products.spot.evidence: must cite at least one evidence item when yes',
      'trust.insurance.claim: only with status yes, published or claimed',
      "trust.pen_test.claim: required with status claimed (the provider's own words)",
    ]);
  });

  it('refuses a region without scope region and a region that is not EEA, EU or a country', () => {
    expect(
      messages(
        offer({
          products: {
            spot: fact({ region: 'EEA' }),
            margin: fact({ scope: 'region' }),
            futures: fact({ scope: 'region', region: 'EU' }),
            staking: fact({ scope: 'region', region: 'Europe' }),
          },
        }),
      ),
    ).toEqual([
      'products.spot.region: only with scope region',
      'products.staking.region: must be EEA, EU or an ISO 3166-1 alpha-2 code',
    ]);
  });

  it('keeps items, symbols, counts and money to asserting statuses', () => {
    expect(
      messages(
        offer({
          profile: { own_token: fact({ status: 'no', symbol: 'TOK' }) },
          products: { margin: fact({ status: 'no', max_leverage: 5 }), futures: fact({ max_leverage: 0 }) },
          trust: {
            custodians: fact({ status: 'no', items: [{ name: 'Example AG', role: 'Custody' }] }),
            cold_storage_share: fact({ status: 'no', value_pct: 90 }),
          },
        }),
      ),
    ).toEqual([
      'products.futures.max_leverage: must be greater than 0',
      'products.margin.max_leverage: only with status yes, published or claimed',
      'profile.own_token.symbol: only with status yes, published or claimed',
      'trust.cold_storage_share.value_pct: only with status published or claimed',
      'trust.custodians.items: only with status yes, published or claimed',
    ]);
  });

  it('refuses an amount without a currency, mismatched payouts and a qualifier without a value', () => {
    expect(
      messages(
        offer({
          trust: {
            account_guarantee: fact({ amount: 100000 }),
            protection_fund: fact({ status: 'published', currency: 'EUR' }),
            insurance: fact({ items: [{ cover: 'Hot wallets', amount: 5 }] }),
            bug_bounty: fact({
              min_payout: { amount: 100, currency: 'USD' },
              max_payout: { amount: 50, currency: 'USD' },
            }),
            cold_storage_share: fact({ status: 'published', value_qualifier: 'at-least' }),
          },
        }),
      ),
    ).toEqual([
      'trust.account_guarantee.currency: amount and currency go together',
      'trust.bug_bounty.max_payout.amount: must be at least min_payout',
      'trust.cold_storage_share.value_qualifier: only with value_pct',
      'trust.insurance.items[0].currency: amount and currency go together',
      'trust.protection_fund.amount: amount and currency go together',
    ]);
    expect(
      messages(
        offer({
          trust: {
            bug_bounty: fact({
              min_payout: { amount: 100, currency: 'USD' },
              max_payout: { amount: 500, currency: 'EUR' },
            }),
            account_guarantee: fact({ amount: 1, currency: 'eur' }),
          },
        }),
      ),
    ).toEqual([
      'trust.account_guarantee.currency: must be an ISO 4217 code or an asset symbol (1 to 15 of A-Z, 0-9, a dot inside)',
      'trust.bug_bounty.max_payout.currency: must be the currency of min_payout',
    ]);
  });

  it('refuses a person where a firm belongs, and takes an entity scope without an entity', () => {
    expect(
      messages(
        offer({
          trust: {
            pen_test: fact({ status: 'published', items: [{ firm: 'Dr. Example' }] }),
            certifications: fact({
              items: [{ name: 'ISO/IEC 27001', auditor: 'Prof Example', entity_scope: 'group' }],
            }),
            insurance: fact({ items: [{ cover: 'All', insurer: 'Mr Example', entity_scope: 'group' }] }),
            financial_statements: fact({ status: 'published', entity_scope: 'group' }),
            custodians: fact({ items: [{ name: 'MS Example Custody', role: 'Custody' }] }),
          },
        }),
      ),
    ).toEqual([
      'trust.certifications.items[0].auditor: must be a firm, not a person (no personal title)',
      'trust.insurance.items[0].insurer: must be a firm, not a person (no personal title)',
      'trust.pen_test.items[0].firm: must be a firm, not a person (no personal title)',
    ]);
  });

  it('refuses a third-party count, a null count without a claim and coverage above its base', () => {
    expect(
      messages(
        offer({
          breadth: {
            spot_assets: count({ method: 'third-party' }),
            spot_pairs: count({ value: null }),
            top20_coverage: value(21, { of: 20 }),
            fiat_currencies: value([]),
          },
        }),
      ),
    ).toEqual([
      'breadth.fiat_currencies.value: must name at least one currency',
      'breadth.spot_assets.method: third-party counts never enter the reference (ADR-199, ADR-200)',
      "breadth.spot_pairs.claim: required when value is null (the provider's own words)",
      'breadth.top20_coverage.value: must be at most of',
    ]);
    expect(messages(offer({ breadth: { spot_assets: count({ method: 'scraped' }) } }))).toEqual([
      'breadth.spot_assets.method: Invalid option: expected one of "public-endpoint"|"provider-list"|"provider-claim"',
    ]);
  });

  it('takes a count that is unknown with a reason, and refuses a count beside the status', () => {
    const unknown = { status: 'unknown', reason: 'page-blocked', checked_on: DATE, evidence: [] };
    expect(messages(offer({ breadth: { spot_assets: unknown, spot_pairs: unknown } }))).toEqual([]);
    expect(
      messages(
        offer({
          breadth: {
            spot_assets: count({ status: 'not-found', evidence: [] }),
            spot_pairs: count({ reason: 'not-public' }),
            top20_coverage: undefined,
          },
        }),
      ),
    ).toEqual([
      'breadth.spot_assets.market_filtered: only without status not-found',
      'breadth.spot_assets.method: only without status not-found',
      'breadth.spot_assets.value: only without status not-found',
      'breadth.spot_pairs.reason: only with status unknown or not-found',
    ]);
    expect(
      messages(offer({ breadth: { spot_assets: { checked_on: DATE, evidence: ['ev-1'] } } })),
    ).toEqual([
      'breadth.spot_assets.market_filtered: required with a count',
      'breadth.spot_assets.method: required with a count',
      'breadth.spot_assets.value: required without a status (null with a claim)',
    ]);
    expect(
      messages(offer({ breadth: { spot_assets: { status: 'yes', checked_on: DATE, evidence: [] } } })),
    ).toEqual([
      'breadth.spot_assets.status: Invalid option: expected one of "not-found"|"unknown"',
    ]);
  });

  it('takes the desk values of 7 Dec 2026: products, 2FA, forms, account types, dates, years', () => {
    expect(
      messages(
        offer({
          profile: { founded: value(1974), form: value('payment-app') },
          products: {
            cfds: fact({ max_leverage: 2 }),
            loans: fact(),
            leveraged_tokens: fact({ status: 'no' }),
          },
          access: { account_types: value(['individual', 'retirement', 'trust']) },
          account_security: {
            two_fa: { device_bound: 'yes', national_eid: 'yes', checked_on: DATE, evidence: ['ev-1'] },
          },
          trust: {
            pen_test: fact({
              status: 'published',
              items: [{ date: '2024-04' }, { date: '2022' }, { date: '2025-02-14' }],
            }),
            proof_of_reserves: fact({ status: 'published', latest_date: '2026-11' }),
          },
        }),
      ),
    ).toEqual([]);
    expect(
      messages(
        offer({
          profile: { founded: value(1399), form: value('wallet') },
          access: { account_types: value(['other']) },
          trust: {
            pen_test: fact({ status: 'published', items: [{ date: '2024-13' }] }),
            proof_of_reserves: fact({ status: 'published', latest_date: '2026-02-30' }),
          },
        }),
      ),
    ).toEqual([
      'access.account_types.value[0]: Invalid option: expected one of "individual"|"business"|"retirement"|"trust"',
      'profile.form.value: Invalid option: expected one of "order-book"|"broker"|"bank-app"|"payment-app"|"hybrid"',
      'profile.founded.value: must be 1400 or later',
      'trust.pen_test.items[0].date: must be a date (YYYY, YYYY-MM or YYYY-MM-DD)',
      'trust.proof_of_reserves.latest_date: must be a date (YYYY, YYYY-MM or YYYY-MM-DD)',
    ]);
  });

  it('takes a detail line, the head office and test assets (PP-M3), within their limits', () => {
    expect(
      messages(
        offer({
          profile: { head_office: value({ city: 'Amsterdam', country: 'NL' }) },
          breadth: {
            test_assets: {
              checked_on: DATE,
              evidence: ['ev-1'],
              withdrawable: 14,
              listed_not_withdrawable: 2,
              not_listed: ['XMR', 'ZEC'],
            },
          },
          products: { recurring_buy: fact({ detail: '30 assets, daily to monthly' }) },
        }),
      ),
    ).toEqual([]);
    expect(
      messages(
        offer({
          profile: { head_office: value({ city: 'Amsterdam', country: 'Netherlands' }) },
          breadth: {
            test_assets: {
              checked_on: DATE,
              withdrawable: 0,
              listed_not_withdrawable: 0,
              not_listed: [],
              evidence: [],
            },
          },
          products: { recurring_buy: fact({ detail: 'x'.repeat(81) }) },
        }),
      ),
    ).toEqual([
      'breadth.test_assets.evidence: must cite at least one evidence item',
      'breadth.test_assets: must count at least one test asset',
      'products.recurring_buy.detail: must be at most 80 characters',
      expect.stringMatching(/^profile\.head_office\.value\.country: /),
    ]);
  });

  it('refuses duplicate rails and withdrawal fees, a deposit fee without a fee and a float fee', () => {
    const rail = fact({ rail: 'sepa', currency: 'EUR' });
    const fee = { asset: 'BTC', network: 'bitcoin', fee: '0.1', unit: 'BTC', checked_on: DATE, evidence: ['ev-1'] };
    expect(
      messages(
        offer({
          payment_rails: { deposit: [rail, rail] },
          fees: {
            withdrawal: [fee, fee],
            deposit: [{ rail: 'sepa', checked_on: DATE, evidence: ['ev-1'] }],
          },
        }),
      ),
    ).toEqual([
      'fees.deposit[0]: needs fee_pct or fee_fixed',
      'fees.withdrawal[1]: duplicate asset and network (BTC bitcoin)',
      'payment_rails.deposit[1]: duplicate rail and currency (sepa EUR)',
    ]);
    expect(messages(offer({ fees: { withdrawal: [{ ...fee, fee: 0.1 }] } }))).toEqual([
      'fees.withdrawal[0].fee: must be a decimal string (quoted)',
    ]);
  });

  it('needs a sub-field in apps and two_fa, and evidence once one asserts', () => {
    expect(
      messages(
        offer({
          access: {
            apps: { checked_on: DATE, evidence: [] },
            languages: value(['EN']),
          },
          account_security: {
            two_fa: { app: 'yes', checked_on: DATE, evidence: [] },
          },
        }),
      ),
    ).toEqual([
      'access.apps: must name at least one of ios, android, web, desktop',
      'access.languages.value[0]: must be a BCP 47 primary language tag (en, de)',
      'account_security.two_fa.evidence: must cite at least one evidence item',
    ]);
    expect(
      messages(offer({ access: { apps: { ios: 'unknown', checked_on: DATE, evidence: [] } } })),
    ).toEqual([]);
    expect(messages(offer({ profile: { founded: value(1399, { evidence: [] }) } }))).toEqual([
      'profile.founded.evidence: must cite at least one evidence item',
      'profile.founded.value: must be 1400 or later',
    ]);
  });

  it('refuses by_market for the own market, an empty entry and offered with sections', () => {
    expect(
      messages(
        offer({
          by_market: {
            DE: { products: { staking: fact({ status: 'no' }) } },
            US: { offered: fact({ status: 'no' }), products: { spot: fact() } },
            GB: {},
          },
        }),
      ),
    ).toEqual([
      "by_market.DE: never the file's own market (DE)",
      'by_market.GB: must hold offered or a section',
      'by_market.US.offered: offered stands alone',
    ]);
    expect(messages(offer({ by_market: { Europe: { offered: fact({ status: 'no' }) } } }))).toEqual([
      'by_market.Europe: invalid key: must be EEA, EU or an ISO 3166-1 alpha-2 code',
    ]);
  });
});

describe('offer: desk-only fields and persons by name', () => {
  it('names searched, note and the person keys besides the shared ones', () => {
    expect(
      offerDeskIssues({
        searched: ['terms'],
        products: { spot: { note: 'x', tier: 'T1' } },
        trust: { team_page: { ceo: 'A. Person', contacts: [] } },
        by_market: { GB: { founders: [] } },
      }).map((issue) => `${issue.path}: ${issue.message}`),
    ).toEqual([
      'searched: desk-only field (ADR-155): never in the reference repository',
      'products.spot.note: desk-only field (ADR-155): never in the reference repository',
      'products.spot.tier: desk-only field (ADR-155): never in the reference repository',
      'trust.team_page.ceo: no natural persons: an entity is a legal person',
      'trust.team_page.contacts: no natural persons: an entity is a legal person',
      'by_market.GB.founders: no natural persons: an entity is a legal person',
    ]);
  });
});
