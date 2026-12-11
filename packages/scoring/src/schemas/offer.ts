import { z } from 'zod';
import type { SchemaIssue } from './errors.ts';
import {
  dateSchema,
  evidenceIdSchema,
  httpUrlSchema,
  jurisdictionSchema,
  kebabIdSchema,
  productIdSchema,
  textSchema,
  uniqueList,
  ASSET_SYMBOL,
  ASSET_SYMBOL_RULE,
} from './ids.ts';
import { deskOnlyIssues, partialDateSchema } from './research.ts';

/*
 * products/<category>/<name>/offer.yaml (schema `offer/1`, PF-M1 of the platform): what a product
 * offers in its rated market, fact by fact. Every section and fact is optional and an absent one
 * reads as unknown, never as "no". Every leaf fact is dated (`checked_on`) and sourced (evidence
 * ids of the product's evidence.yaml; at least one for every status that asserts something). Not a
 * score input: the scoring core never reads it. Third-party values never enter it (ADR-199,
 * ADR-200 of the platform), nor desk-only fields or natural persons (`offerDeskIssues`).
 */

export const OFFER_SCHEMA = 'offer/1';

/** Every status word of an offer fact. */
export const OFFER_STATUSES = ['yes', 'no', 'not-found', 'unknown', 'published', 'claimed'] as const;
/** Whether something is offered: products, account security, apps, API, certifications, pages, … */
export const AVAILABILITY_STATUSES = ['yes', 'no', 'not-found', 'unknown'] as const;
/** Whether something is published: cold storage, protection fund, listing policy, pen test, PoR, … */
export const PUBLICATION_STATUSES = ['published', 'claimed', 'no', 'not-found', 'unknown'] as const;
/** The words of a sub-field (`apps.ios`, `api.trading`, `two_fa.app`, PoR `inclusion_check`, …). */
export const SUB_FIELD_STATUSES = AVAILABILITY_STATUSES;
/** Statuses that assert nothing: they need no evidence and may carry a `reason`. */
export const UNASSERTED_STATUSES = ['not-found', 'unknown'] as const;
/** Statuses that say something is there: items, symbols and money go only with them. */
export const POSITIVE_STATUSES = ['yes', 'published', 'claimed'] as const;
/** Where a value holds: the file's market (the default when absent), a region, or everywhere. */
export const OFFER_SCOPES = ['market', 'region', 'global'] as const;
export const ENTITY_SCOPES = ['contracting-entity', 'group', 'other'] as const;
/** Why a fact is unknown or not found (the page has copy for each). */
export const OFFER_REASONS = ['needs-test-account', 'page-blocked', 'not-searched', 'not-public'] as const;
/** How a count was taken. A third-party count never enters the reference (ADR-199, ADR-200). */
export const COUNT_METHODS = ['public-endpoint', 'provider-list', 'provider-claim'] as const;
/** `payment-app`: crypto inside a payments or e-money app (a wallet, a card, transfers), no bank account. */
export const PLATFORM_FORMS = ['order-book', 'broker', 'bank-app', 'payment-app', 'hybrid'] as const;
/** `retirement`: a tax-advantaged retirement account (an IRA); `trust`: an account held by a trust. */
export const ACCOUNT_TYPES = ['individual', 'business', 'retirement', 'trust'] as const;
export const COLD_STORAGE_QUALIFIERS = ['at-least', 'more-than'] as const;
export const BUG_BOUNTY_TYPES = ['paid', 'disclosure'] as const;
export const POR_METHODS = ['merkle', 'attestation', 'on-chain-wallets', 'other'] as const;
export const POR_CADENCES = [
  'real-time',
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'semi-annually',
  'annually',
  'one-time',
  'irregular',
] as const;
export const POR_REPORT_ACCESS = ['public', 'after-login', 'unknown'] as const;
export const POR_USER_SCOPES = ['full', 'partial', 'unknown'] as const;
export const STATEMENT_ACCESS = ['free', 'paid'] as const;

/** The trading products, which may carry asset and pair counts and a maximum leverage. */
export const TRADING_PRODUCTS = ['spot', 'margin', 'perpetuals', 'futures', 'options', 'cfds'] as const;
/** The other products, by status only. */
export const SERVICE_PRODUCTS = [
  'staking',
  'earn',
  'p2p',
  'otc',
  'copy_trading',
  'trading_bots',
  'launchpad',
  'card',
  'recurring_buy',
  'loans',
  'leveraged_tokens',
] as const;
export const ACCOUNT_SECURITY_FACTS = [
  'two_fa_mandatory',
  'withdrawal_allowlist',
  'withdrawal_lock',
  'withdrawal_lock_after_change',
  'anti_phishing_code',
  'device_management',
  'login_notifications',
  'password_rules',
] as const;

export { ASSET_SYMBOL };
/** ISO 4217 or an asset symbol (USDT, USDC, BTC): what an amount is counted in. */
export const MONEY_CURRENCY = ASSET_SYMBOL;
/** `by_market` keys and `region`: EEA, EU or an ISO 3166-1 alpha-2 code. */
export const OFFER_REGION = /^(?:[A-Z]{2}|EEA|EU)$/;
/** A personal title at the start of a name (`Dr. Example`): a person, not a firm. */
export const PERSONAL_TITLE = /^(?:Mr|Mrs|Ms|Dr|Prof)(?:\.|\s|$)/;
/** A non-negative decimal written as a string (`'0.000017'`), never a float. */
export const DECIMAL_STRING = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

const evidenceRefs = uniqueList(evidenceIdSchema);
const currencySchema = z
  .string()
  .regex(MONEY_CURRENCY, {
    error: 'must be an ISO 4217 code or an asset symbol (1 to 15 of A-Z, 0-9, a dot inside)',
  });
const iso4217Schema = z.string().regex(/^[A-Z]{3}$/, { error: 'must be an ISO 4217 code' });
export const assetSymbolSchema = z
  .string()
  .regex(ASSET_SYMBOL, { error: ASSET_SYMBOL_RULE });
const offerRegionSchema = z
  .string()
  .regex(OFFER_REGION, { error: 'must be EEA, EU or an ISO 3166-1 alpha-2 code' });
/** A firm's name: never a natural person (no personal title). */
export const firmNameSchema = textSchema.refine((name) => !PERSONAL_TITLE.test(name), {
  error: 'must be a firm, not a person (no personal title)',
});
const amountSchema = z.number({ error: 'must be a number' }).min(0, { error: 'must not be negative' });
const percentSchema = z
  .number({ error: 'must be a number' })
  .min(0, { error: 'must be at least 0' })
  .max(100, { error: 'must be at most 100' });
const countSchema = z.int({ error: 'must be an integer' }).min(0, { error: 'must not be negative' });
const decimalStringSchema = z
  .string({ error: 'must be a decimal string (quoted)' })
  .regex(DECIMAL_STRING, { error: 'must be a non-negative decimal string (quoted)' });

/** `{ amount, currency }`: an amount always with its currency. */
export const moneySchema = z.strictObject({ amount: amountSchema, currency: currencySchema });

const subField = z.enum(SUB_FIELD_STATUSES).optional();

/** The shared tail of every leaf fact. */
const scopeTail = {
  scope: z.enum(OFFER_SCOPES).optional(),
  /** Only with `scope: region`; without it the region is not named ("eligible countries"). */
  region: offerRegionSchema.optional(),
};
/** A fact's line under its name on the product page ("30 assets, daily to monthly"; PP-M3). */
export const FACT_DETAIL_MAX = 80;
const factTail = {
  /** Shown under the fact; the desk's `note` stays desk-only and is refused. */
  detail: textSchema
    .max(FACT_DETAIL_MAX, { error: `must be at most ${String(FACT_DETAIL_MAX)} characters` })
    .optional(),
  checked_on: dateSchema,
  evidence: evidenceRefs,
};
const statusTail = {
  ...scopeTail,
  /** Only with `unknown` or `not-found`. */
  reason: z.enum(OFFER_REASONS).optional(),
  ...factTail,
};

interface LeafRules {
  /** Keys only with `yes`, `published` or `claimed`. */
  readonly positive?: readonly string[];
  /** Keys only with `published` or `claimed`. */
  readonly published?: readonly string[];
  /** Whether `claim` is allowed (it is required with `claimed` anyway). */
  readonly claim?: boolean;
  /** Sub-fields of a fact without a status: evidence is needed once one of them asserts. */
  readonly subFields?: readonly string[];
}

type LeafInput = {
  readonly status?: string;
  readonly scope?: string | undefined;
  readonly region?: string | undefined;
  readonly reason?: string | undefined;
  readonly claim?: string | undefined;
  readonly evidence: readonly string[];
} & Readonly<Record<string, unknown>>;

const isIn = (list: readonly string[], value: string | undefined) =>
  value !== undefined && list.includes(value);

/** The rules every leaf fact shares: scope and region, reason, claim, evidence, status-only keys. */
function checkLeaf(fact: LeafInput, ctx: z.core.$RefinementCtx, rules: LeafRules = {}): void {
  const issue = (path: PropertyKey[], message: string) =>
    ctx.addIssue({ code: 'custom', message, path });
  if (fact.region !== undefined && fact.scope !== 'region') {
    issue(['region'], 'only with scope region');
  }
  const status = fact.status;
  if (status === undefined) {
    const fields = rules.subFields;
    if (fields !== undefined && !fields.some((key) => fact[key] !== undefined)) {
      issue([], `must name at least one of ${fields.join(', ')}`);
    }
    const asserts =
      fields === undefined || fields.some((key) => isIn(['yes', 'no'], fact[key] as string));
    if (asserts && fact.evidence.length === 0) {
      issue(['evidence'], 'must cite at least one evidence item');
    }
    return;
  }
  const unasserted = isIn(UNASSERTED_STATUSES, status);
  if (fact.reason !== undefined && !unasserted) {
    issue(['reason'], 'only with status unknown or not-found');
  }
  if (status === 'claimed' && fact.claim === undefined) {
    issue(['claim'], "required with status claimed (the provider's own words)");
  }
  if (fact.claim !== undefined && !isIn(POSITIVE_STATUSES, status)) {
    issue(['claim'], 'only with status yes, published or claimed');
  }
  if (!unasserted && fact.evidence.length === 0) {
    issue(['evidence'], `must cite at least one evidence item when ${status}`);
  }
  for (const key of rules.positive ?? []) {
    if (fact[key] !== undefined && !isIn(POSITIVE_STATUSES, status)) {
      issue([key], 'only with status yes, published or claimed');
    }
  }
  for (const key of rules.published ?? []) {
    if (fact[key] !== undefined && !isIn(['published', 'claimed'], status)) {
      issue([key], 'only with status published or claimed');
    }
  }
}

/** `amount` and `currency` side by side go together. */
function checkFlatAmount(
  value: { readonly amount?: number | undefined; readonly currency?: string | undefined },
  ctx: z.core.$RefinementCtx,
  path: readonly PropertyKey[] = [],
): void {
  if ((value.amount === undefined) !== (value.currency === undefined)) {
    ctx.addIssue({
      code: 'custom',
      message: 'amount and currency go together',
      path: [...path, value.amount === undefined ? 'amount' : 'currency'],
    });
  }
}

/** Reports a list entry whose key (built by `key`) repeats an earlier one. */
function checkUniqueBy<T>(
  list: readonly T[],
  key: (item: T) => string,
  name: string,
  ctx: z.core.$RefinementCtx,
): void {
  const seen = new Set<string>();
  list.forEach((item, index) => {
    const k = key(item);
    if (seen.has(k)) {
      ctx.addIssue({ code: 'custom', message: `duplicate ${name} (${k})`, path: [index] });
    }
    seen.add(k);
  });
}

/** A fact with a status word and the shared tail. */
function statusFact<const S extends readonly [string, ...string[]], T extends z.core.$ZodLooseShape>(
  statuses: S,
  extra: T,
  rules: LeafRules = {},
) {
  return z
    .strictObject({
      status: z.enum(statuses),
      ...extra,
      ...(rules.claim === true ? { claim: textSchema.optional() } : {}),
      ...statusTail,
    })
    .superRefine((fact, ctx) => checkLeaf(fact as unknown as LeafInput, ctx, rules));
}

/** A fact with a value: always asserted, so at least one evidence item. */
function valueFact<V extends z.ZodType>(value: V) {
  return z
    .strictObject({ value, ...factTail })
    .superRefine((fact, ctx) => checkLeaf(fact as unknown as LeafInput, ctx));
}

// ---------------------------------------------------------------------------------------------
// profile

export const offerProfileSchema = z.strictObject({
  founded: valueFact(
    z
      .int({ error: 'must be a year' })
      .min(1400, { error: 'must be 1400 or later' })
      .max(2100, { error: 'must be 2100 or earlier' }),
  ).optional(),
  form: valueFact(z.enum(PLATFORM_FORMS)).optional(),
  custodial: statusFact(AVAILABILITY_STATUSES, {}).optional(),
  /** `symbol` only with yes (the only positive availability word). */
  own_token: statusFact(
    AVAILABILITY_STATUSES,
    { symbol: assetSymbolSchema.optional() },
    { positive: ['symbol'] },
  ).optional(),
  /** Where the provider has its head office (PP-M3): a city and an ISO code. */
  head_office: valueFact(z.strictObject({ city: textSchema, country: jurisdictionSchema })).optional(),
  terms_url: valueFact(httpUrlSchema).optional(),
  help_url: valueFact(httpUrlSchema).optional(),
});

// ---------------------------------------------------------------------------------------------
// breadth

/**
 * A count of assets or pairs: an integer, or null with the provider's claim. Without a count
 * (`status: unknown` or `not-found`, with a reason) it carries no value, method or filter.
 */
export const offerCountSchema = z
  .strictObject({
    status: z.enum(UNASSERTED_STATUSES).optional(),
    reason: z.enum(OFFER_REASONS).optional(),
    value: countSchema.nullable().optional(),
    claim: textSchema.optional(),
    method: z
      .enum(COUNT_METHODS, {
        error: (issue) =>
          issue.input === 'third-party'
            ? 'third-party counts never enter the reference (ADR-199, ADR-200)'
            : undefined,
      })
      .optional(),
    /** Whether the count is filtered to what the rated market can trade. */
    market_filtered: z.boolean().optional(),
    ...scopeTail,
    ...factTail,
  })
  .superRefine((fact, ctx) => {
    checkLeaf(fact as unknown as LeafInput, ctx);
    const issue = (key: string, message: string) =>
      ctx.addIssue({ code: 'custom', message, path: [key] });
    if (fact.status !== undefined) {
      for (const key of ['value', 'method', 'market_filtered'] as const) {
        if (fact[key] !== undefined) issue(key, `only without status ${fact.status}`);
      }
      return;
    }
    if (fact.reason !== undefined) issue('reason', 'only with status unknown or not-found');
    if (fact.value === undefined) issue('value', 'required without a status (null with a claim)');
    if (fact.method === undefined) issue('method', 'required with a count');
    if (fact.market_filtered === undefined) issue('market_filtered', 'required with a count');
    if (fact.value === null && fact.claim === undefined) {
      issue('claim', "required when value is null (the provider's own words)");
    }
  });

/**
 * The desk's test assets in the rated market (PP-M3): how many it could withdraw, how many are
 * listed but not withdrawable, and which are not listed. Counted against the desk's test list,
 * which the method does not carry, so a fact rather than a value the platform computes.
 */
export const offerTestAssetsSchema = z
  .strictObject({
    withdrawable: countSchema,
    listed_not_withdrawable: countSchema,
    not_listed: uniqueList(assetSymbolSchema),
    ...factTail,
  })
  .superRefine((fact, ctx) => {
    checkLeaf(fact as unknown as LeafInput, ctx);
    if (fact.withdrawable + fact.listed_not_withdrawable + fact.not_listed.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'must count at least one test asset', path: [] });
    }
  });

export const offerBreadthSchema = z.strictObject({
  test_assets: offerTestAssetsSchema.optional(),
  spot_assets: offerCountSchema.optional(),
  spot_pairs: offerCountSchema.optional(),
  fiat_currencies: valueFact(
    uniqueList(iso4217Schema).min(1, { error: 'must name at least one currency' }),
  ).optional(),
  top20_coverage: z
    .strictObject({
      value: countSchema,
      of: z.int({ error: 'must be an integer' }).min(1, { error: 'must be at least 1' }),
      ...factTail,
    })
    .superRefine((fact, ctx) => {
      checkLeaf(fact as unknown as LeafInput, ctx);
      if (fact.value > fact.of) {
        ctx.addIssue({ code: 'custom', message: 'must be at most of', path: ['value'] });
      }
    })
    .optional(),
});

// ---------------------------------------------------------------------------------------------
// payment rails

export const paymentRailSchema = statusFact(AVAILABILITY_STATUSES, {
  /** `sepa`, `sepa-instant`, `card`, `apple-pay`, `google-pay`, `paypal`, `bank-transfer`, … */
  rail: kebabIdSchema,
  currency: currencySchema,
});

const railList = z
  .array(paymentRailSchema)
  .superRefine((list, ctx) =>
    checkUniqueBy(list, (rail) => `${rail.rail} ${rail.currency}`, 'rail and currency', ctx),
  );

export const offerPaymentRailsSchema = z.strictObject({
  deposit: railList.optional(),
  withdrawal: railList.optional(),
});

// ---------------------------------------------------------------------------------------------
// products

const tradingProductSchema = statusFact(
  AVAILABILITY_STATUSES,
  {
    assets: countSchema.optional(),
    pairs: countSchema.optional(),
    max_leverage: z
      .number({ error: 'must be a number' })
      .positive({ error: 'must be greater than 0' })
      .optional(),
    /** The legal entity that offers it, where the terms name one. */
    entity: textSchema.optional(),
  },
  { positive: ['assets', 'pairs', 'max_leverage'] },
);

const serviceProductSchema = statusFact(AVAILABILITY_STATUSES, {
  entity: textSchema.optional(),
});

const apiProductSchema = statusFact(
  AVAILABILITY_STATUSES,
  {
    rest: subField,
    websocket: subField,
    fix: subField,
    tickers: subField,
    orderbook: subField,
    trades_history: subField,
    ohlc: subField,
    trading: subField,
    docs_url: httpUrlSchema.optional(),
  },
  {
    positive: [
      'rest',
      'websocket',
      'fix',
      'tickers',
      'orderbook',
      'trades_history',
      'ohlc',
      'trading',
    ],
  },
);

export const offerProductsSchema = z.strictObject({
  spot: tradingProductSchema.optional(),
  margin: tradingProductSchema.optional(),
  perpetuals: tradingProductSchema.optional(),
  futures: tradingProductSchema.optional(),
  options: tradingProductSchema.optional(),
  /** Contracts for difference on crypto: a derivative, never the asset itself. */
  cfds: tradingProductSchema.optional(),
  staking: serviceProductSchema.optional(),
  earn: serviceProductSchema.optional(),
  p2p: serviceProductSchema.optional(),
  otc: serviceProductSchema.optional(),
  copy_trading: serviceProductSchema.optional(),
  trading_bots: serviceProductSchema.optional(),
  launchpad: serviceProductSchema.optional(),
  card: serviceProductSchema.optional(),
  recurring_buy: serviceProductSchema.optional(),
  /** Loans against crypto collateral. */
  loans: serviceProductSchema.optional(),
  leveraged_tokens: serviceProductSchema.optional(),
  api: apiProductSchema.optional(),
});

// ---------------------------------------------------------------------------------------------
// fees

const tradingFeeSchema = z
  .strictObject({
    label: textSchema,
    assets: z.union([
      z.literal('all'),
      uniqueList(assetSymbolSchema).min(1, { error: 'must name at least one asset' }),
    ]),
    /** The tier starts at this 30-day volume. */
    volume_from: moneySchema,
    /** Negative for a rebate. */
    maker_pct: z.number({ error: 'must be a number' }).min(-100).max(100),
    taker_pct: z.number({ error: 'must be a number' }).min(-100).max(100),
    ...factTail,
  })
  .superRefine((fact, ctx) => checkLeaf(fact as unknown as LeafInput, ctx));

const withdrawalFeeSchema = z
  .strictObject({
    asset: assetSymbolSchema,
    network: textSchema,
    /** A decimal string, never a float. */
    fee: decimalStringSchema,
    /** An asset symbol or a currency. */
    unit: currencySchema,
    ...factTail,
  })
  .superRefine((fact, ctx) => checkLeaf(fact as unknown as LeafInput, ctx));

const depositFeeSchema = z
  .strictObject({
    rail: kebabIdSchema,
    fee_pct: percentSchema.optional(),
    fee_fixed: moneySchema.optional(),
    ...factTail,
  })
  .superRefine((fact, ctx) => {
    checkLeaf(fact as unknown as LeafInput, ctx);
    if (fact.fee_pct === undefined && fact.fee_fixed === undefined) {
      ctx.addIssue({ code: 'custom', message: 'needs fee_pct or fee_fixed', path: [] });
    }
  });

export const offerFeesSchema = z.strictObject({
  trading: z.array(tradingFeeSchema).optional(),
  withdrawal: z
    .array(withdrawalFeeSchema)
    .superRefine((list, ctx) =>
      checkUniqueBy(list, (fee) => `${fee.asset} ${fee.network}`, 'asset and network', ctx),
    )
    .optional(),
  deposit: z.array(depositFeeSchema).optional(),
});

// ---------------------------------------------------------------------------------------------
// access and account security

const APP_FIELDS = ['ios', 'android', 'web', 'desktop'] as const;
/** `device_bound`: approval in the provider's own app on an enrolled device; `national_eid`: a national eID (BankID, MitID). */
const TWO_FA_FIELDS = [
  'app',
  'sms',
  'email',
  'hardware_key',
  'passkey',
  'device_bound',
  'national_eid',
] as const;
const languageList = uniqueList(
  z.string().regex(/^[a-z]{2,3}$/, { error: 'must be a BCP 47 primary language tag (en, de)' }),
).min(1, { error: 'must name at least one language' });

export const offerAccessSchema = z.strictObject({
  apps: z
    .strictObject({
      ios: subField,
      android: subField,
      web: subField,
      desktop: subField,
      ...factTail,
    })
    .superRefine((fact, ctx) =>
      checkLeaf(fact as unknown as LeafInput, ctx, { subFields: APP_FIELDS }),
    )
    .optional(),
  languages: valueFact(languageList).optional(),
  support_languages: valueFact(languageList).optional(),
  account_types: valueFact(
    uniqueList(z.enum(ACCOUNT_TYPES)).min(1, { error: 'must name at least one account type' }),
  ).optional(),
});

const securityFact = statusFact(AVAILABILITY_STATUSES, {});

export const offerAccountSecuritySchema = z.strictObject({
  two_fa: z
    .strictObject({
      app: subField,
      sms: subField,
      email: subField,
      hardware_key: subField,
      passkey: subField,
      device_bound: subField,
      national_eid: subField,
      ...scopeTail,
      ...factTail,
    })
    .superRefine((fact, ctx) =>
      checkLeaf(fact as unknown as LeafInput, ctx, { subFields: TWO_FA_FIELDS }),
    )
    .optional(),
  two_fa_mandatory: securityFact.optional(),
  withdrawal_allowlist: securityFact.optional(),
  withdrawal_lock: securityFact.optional(),
  withdrawal_lock_after_change: securityFact.optional(),
  anti_phishing_code: securityFact.optional(),
  device_management: securityFact.optional(),
  login_notifications: securityFact.optional(),
  password_rules: securityFact.optional(),
});

// ---------------------------------------------------------------------------------------------
// trust

const insuranceItemSchema = z
  .strictObject({
    /** What the policy covers, in the provider's words. */
    cover: textSchema,
    amount: amountSchema.optional(),
    currency: currencySchema.optional(),
    insurer: firmNameSchema.optional(),
    entity: textSchema.optional(),
    entity_scope: z.enum(ENTITY_SCOPES).optional(),
  })
  .superRefine((item, ctx) => checkFlatAmount(item, ctx));

const certificationItemSchema = z
  .strictObject({
    name: textSchema,
    level: textSchema.optional(),
    entity: textSchema.optional(),
    entity_scope: z.enum(ENTITY_SCOPES).optional(),
    auditor: firmNameSchema.optional(),
    period: textSchema.optional(),
  });

export const offerTrustSchema = z.strictObject({
  cold_storage_share: statusFact(
    PUBLICATION_STATUSES,
    {
      value_pct: percentSchema.optional(),
      /** Only with value_pct: "at least 95 %", "more than 90 %". */
      value_qualifier: z.enum(COLD_STORAGE_QUALIFIERS).optional(),
    },
    { claim: true, published: ['value_pct'] },
  )
    .superRefine((fact, ctx) => {
      if (fact.value_qualifier !== undefined && fact.value_pct === undefined) {
        ctx.addIssue({ code: 'custom', message: 'only with value_pct', path: ['value_qualifier'] });
      }
    })
    .optional(),
  custodians: statusFact(
    AVAILABILITY_STATUSES,
    {
      items: z
        .array(z.strictObject({ name: firmNameSchema, role: textSchema }))
        .min(1, { error: 'leave it out instead' })
        .optional(),
    },
    { positive: ['items'] },
  ).optional(),
  insurance: statusFact(
    OFFER_STATUSES,
    {
      items: z.array(insuranceItemSchema).min(1, { error: 'leave it out instead' }).optional(),
    },
    { claim: true, positive: ['items'] },
  ).optional(),
  account_guarantee: statusFact(
    OFFER_STATUSES,
    { amount: amountSchema.optional(), currency: currencySchema.optional() },
    { claim: true, positive: ['amount', 'currency'] },
  )
    .superRefine((fact, ctx) => checkFlatAmount(fact, ctx))
    .optional(),
  protection_fund: statusFact(
    PUBLICATION_STATUSES,
    {
      name: textSchema.optional(),
      amount: amountSchema.optional(),
      currency: currencySchema.optional(),
    },
    { claim: true, positive: ['amount', 'currency'] },
  )
    .superRefine((fact, ctx) => checkFlatAmount(fact, ctx))
    .optional(),
  pen_test: statusFact(
    PUBLICATION_STATUSES,
    {
      items: z
        .array(
          z.strictObject({
            firm: firmNameSchema.optional(),
            /** Reduced precision as published (`'2024'`, `'2024-04'`): no day is invented. */
            date: partialDateSchema.optional(),
            report_public: z.boolean().optional(),
            url: httpUrlSchema.optional(),
          }),
        )
        .min(1, { error: 'leave it out instead' })
        .optional(),
    },
    { claim: true, positive: ['items'] },
  ).optional(),
  bug_bounty: statusFact(
    AVAILABILITY_STATUSES,
    {
      type: z.enum(BUG_BOUNTY_TYPES).optional(),
      platform: firmNameSchema.optional(),
      min_payout: moneySchema.optional(),
      max_payout: moneySchema.optional(),
      last_updated: dateSchema.optional(),
      url: httpUrlSchema.optional(),
    },
    { positive: ['min_payout', 'max_payout'] },
  )
    .superRefine((fact, ctx) => {
      const { min_payout: min, max_payout: max } = fact;
      if (min === undefined || max === undefined) return;
      if (min.currency !== max.currency) {
        ctx.addIssue({
          code: 'custom',
          message: 'must be the currency of min_payout',
          path: ['max_payout', 'currency'],
        });
      } else if (max.amount < min.amount) {
        ctx.addIssue({
          code: 'custom',
          message: 'must be at least min_payout',
          path: ['max_payout', 'amount'],
        });
      }
    })
    .optional(),
  certifications: statusFact(
    AVAILABILITY_STATUSES,
    {
      items: z.array(certificationItemSchema).min(1, { error: 'leave it out instead' }).optional(),
    },
    { positive: ['items'] },
  ).optional(),
  proof_of_reserves: statusFact(
    PUBLICATION_STATUSES,
    {
      method: z.enum(POR_METHODS).optional(),
      auditor: firmNameSchema.optional(),
      /** Reduced precision as published (`'2026-11'`). */
      latest_date: partialDateSchema.optional(),
      cadence: z.enum(POR_CADENCES).optional(),
      liabilities_covered: subField,
      ownership_proof: subField,
      inclusion_check: subField,
      assets_covered: z
        .strictObject({ count: countSchema.optional(), list: uniqueList(assetSymbolSchema).optional() })
        .optional(),
      report_access: z.enum(POR_REPORT_ACCESS).optional(),
      wallet_addresses_published: subField,
      user_scope: z.enum(POR_USER_SCOPES).optional(),
      asset_composition: z
        .strictObject({
          stablecoin_share_pct: percentSchema.optional(),
          own_token_share_pct: percentSchema.optional(),
          claim: textSchema.optional(),
        })
        .optional(),
      url: httpUrlSchema.optional(),
    },
    { claim: true },
  ).optional(),
  listing_policy: statusFact(PUBLICATION_STATUSES, {}).optional(),
  leadership_disclosed: statusFact(AVAILABILITY_STATUSES, {}).optional(),
  ownership_disclosed: statusFact(AVAILABILITY_STATUSES, {}).optional(),
  team_page: statusFact(AVAILABILITY_STATUSES, { url: httpUrlSchema.optional() }).optional(),
  status_page: statusFact(AVAILABILITY_STATUSES, { url: httpUrlSchema.optional() }).optional(),
  financial_statements: statusFact(PUBLICATION_STATUSES, {
    latest_period: textSchema.optional(),
    entity: textSchema.optional(),
    entity_scope: z.enum(ENTITY_SCOPES).optional(),
    access: z.enum(STATEMENT_ACCESS).optional(),
  }).optional(),
});

// ---------------------------------------------------------------------------------------------
// The file

/** The sections of an offer; `by_market` holds any of them, partially. */
const sectionsShape = {
  profile: offerProfileSchema.optional(),
  breadth: offerBreadthSchema.optional(),
  payment_rails: offerPaymentRailsSchema.optional(),
  products: offerProductsSchema.optional(),
  fees: offerFeesSchema.optional(),
  access: offerAccessSchema.optional(),
  account_security: offerAccountSecuritySchema.optional(),
  trust: offerTrustSchema.optional(),
};

/** A market other than the file's: its differences, or `offered: no` alone (no crypto offer there). */
export const offerMarketSchema = z
  .strictObject({
    offered: statusFact(AVAILABILITY_STATUSES, {}).optional(),
    ...sectionsShape,
  })
  .superRefine((entry, ctx) => {
    const keys = Object.keys(entry).filter(
      (key) => entry[key as keyof typeof entry] !== undefined,
    );
    if (keys.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'must hold offered or a section', path: [] });
    }
    if (entry.offered !== undefined && keys.length > 1) {
      ctx.addIssue({ code: 'custom', message: 'offered stands alone', path: ['offered'] });
    }
  });

export const offerFileSchema = z
  .strictObject({
    product_id: productIdSchema,
    schema: z.literal(OFFER_SCHEMA, { error: `must be ${OFFER_SCHEMA}` }),
    as_of: dateSchema,
    /** The rated market: the assessment's `rated_for` (release check). */
    market: jurisdictionSchema,
    ...sectionsShape,
    /** Keyed by EEA, EU or an ISO 3166-1 alpha-2 code; never the file's own market. */
    by_market: z.record(offerRegionSchema, offerMarketSchema).optional(),
  })
  .superRefine((file, ctx) => {
    if (file.by_market !== undefined && Object.hasOwn(file.by_market, file.market)) {
      ctx.addIssue({
        code: 'custom',
        message: `never the file's own market (${file.market})`,
        path: ['by_market', file.market],
      });
    }
  })
  .meta({
    title: 'Offer',
    description:
      'What a product offers in its rated market, fact by fact, each dated and sourced (schema offer/1). Not a score input.',
  });

/** Every evidence id an offer cites, with its path (by_market included), in file order. */
export function offerEvidence(
  file: OfferFile,
): { readonly id: string; readonly path: readonly PropertyKey[] }[] {
  const out: { id: string; path: PropertyKey[] }[] = [];
  const walk = (value: unknown, path: PropertyKey[]) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, [...path, index]));
      return;
    }
    if (value === null || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'evidence' && Array.isArray(item)) {
        item.forEach((id, i) => out.push({ id: String(id), path: [...path, key, i] }));
      } else {
        walk(item, [...path, key]);
      }
    }
  };
  walk(file, []);
  return out;
}

/** Desk keys an offer refuses by name besides the shared ones: the search log and working notes. */
export const OFFER_DESK_KEYS = ['searched', 'note'] as const;
/** Keys that would name a natural person in an offer, besides the shared person keys. */
export const OFFER_PERSON_KEYS = [
  'founder',
  'founders',
  'ceo',
  'director',
  'directors',
  'executive',
  'executives',
  'team_members',
  'people',
  'employee',
  'employees',
  'contact',
  'contacts',
] as const;

/**
 * Desk-only fields and natural persons in a decoded offer file, by name, before the schema runs:
 * those of `deskOnlyIssues`, plus `searched` and `note` and the offer's person keys.
 */
export function offerDeskIssues(input: unknown): SchemaIssue[] {
  return deskOnlyIssues(input, { deskKeys: OFFER_DESK_KEYS, personKeys: OFFER_PERSON_KEYS });
}

export type OfferStatus = (typeof OFFER_STATUSES)[number];
export type Money = z.infer<typeof moneySchema>;
export type OfferCount = z.infer<typeof offerCountSchema>;
export type PaymentRail = z.infer<typeof paymentRailSchema>;
export type OfferProfile = z.infer<typeof offerProfileSchema>;
export type OfferBreadth = z.infer<typeof offerBreadthSchema>;
export type OfferPaymentRails = z.infer<typeof offerPaymentRailsSchema>;
export type OfferProducts = z.infer<typeof offerProductsSchema>;
export type OfferFees = z.infer<typeof offerFeesSchema>;
export type OfferAccess = z.infer<typeof offerAccessSchema>;
export type OfferAccountSecurity = z.infer<typeof offerAccountSecuritySchema>;
export type OfferTrust = z.infer<typeof offerTrustSchema>;
export type OfferMarket = z.infer<typeof offerMarketSchema>;
export type OfferFile = z.infer<typeof offerFileSchema>;
