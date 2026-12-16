import { z } from 'zod';
import type { SchemaIssue } from './errors.ts';
import { formatPath } from './errors.ts';
import {
  checkUniqueIds,
  dateSchema,
  evidenceIdSchema,
  EVENT_ID,
  httpUrlSchema,
  jurisdictionSchema,
  kebabIdSchema,
  productIdSchema,
  semverSchema,
  sourceIdSchema,
  textSchema,
  uniqueList,
  ASSET_SYMBOL,
  ASSET_SYMBOL_RULE,
  ASSET_SYMBOL_SOURCE,
} from './ids.ts';

/*
 * Research data beyond the ranking (RD-M1 of the platform, research data views): access per
 * jurisdiction, the entities behind a product, the basis of each sub-criterion fact, dated events,
 * measurement series and traffic test summaries. Every block and file is optional, none of it is a
 * score input, and desk-only fields (research tiers, reach, desk ceilings, gaps) never enter it
 * (ADR-155 of the platform): `deskOnlyIssues` refuses them by name.
 */

const evidenceRefs = uniqueList(evidenceIdSchema);
const someEvidence = evidenceRefs.min(1, { error: 'must cite at least one evidence item' });

const PARTIAL_DATE = /^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/;

export const QUOTED_DATE_MESSAGE = "must be a quoted date ('2021', '2021-05' or '2021-05-14')";

export const partialDateSchema = z
  .string({ error: QUOTED_DATE_MESSAGE })
  .regex(PARTIAL_DATE, { error: 'must be a date (YYYY, YYYY-MM or YYYY-MM-DD)' })
  .refine((date) => date.length !== 10 || dateSchema.safeParse(date).success, {
    error: 'must be a date (YYYY, YYYY-MM or YYYY-MM-DD)',
  })
  .meta({
    description: 'ISO 8601 reduced precision: YYYY, YYYY-MM or YYYY-MM-DD (a calendar date).',
  });

// ---------------------------------------------------------------------------------------------
// product.yaml → access

export const ACCESS_STATUSES = ['available', 'excluded', 'unknown'] as const;
/** Where an access fact comes from: the provider's own pages. There is no store basis. */
export const ACCESS_BASES = ['provider-terms', 'provider-help', 'provider-country-list'] as const;
export const ACCESS_SIDES = ['buy', 'sell'] as const;

export const accessCellSchema = z
  .strictObject({
    status: z.enum(ACCESS_STATUSES),
    /** Only with `available`: the terms serve residents on this side only. */
    side: z.enum(ACCESS_SIDES).optional(),
    basis: z.enum(ACCESS_BASES),
    /** At least one for `available` and `excluded`; optional for `unknown` (terms silent). */
    evidence: evidenceRefs.optional(),
    checked_on: dateSchema,
    /** Only with `excluded`: an app store lists the product in the market anyway (a signal, never a fact). */
    store_disagrees: z
      .literal(true, { error: 'only true (leave it out when the stores agree)' })
      .optional(),
  })
  .superRefine((cell, ctx) => {
    if (cell.side !== undefined && cell.status !== 'available') {
      ctx.addIssue({ code: 'custom', message: 'only with status available', path: ['side'] });
    }
    if (cell.store_disagrees !== undefined && cell.status !== 'excluded') {
      ctx.addIssue({
        code: 'custom',
        message: 'only with status excluded',
        path: ['store_disagrees'],
      });
    }
    if (cell.status !== 'unknown' && (cell.evidence ?? []).length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: `must cite at least one evidence item when ${cell.status}`,
        path: ['evidence'],
      });
    }
  })
  .meta({
    description: 'Whether the provider serves residents of one jurisdiction, by its own pages.',
  });

/** Keyed by jurisdiction; an absent jurisdiction is unknown (not read). */
export const accessSchema = z.record(jurisdictionSchema, accessCellSchema);

/** The jurisdictions `access` records as available, sorted. */
export const availableJurisdictions = (access: Readonly<Record<string, AccessCell>>) =>
  Object.entries(access)
    .filter(([, cell]) => cell.status === 'available')
    .map(([code]) => code)
    .sort();

// ---------------------------------------------------------------------------------------------
// product.yaml → entities

/** ISO 17442: 18 alphanumerics and two check digits (ISO 7064 MOD 97-10). */
export const LEI = /^[A-Z0-9]{18}[0-9]{2}$/;

/** True when the LEI's check digits are right (the number, letters A=10..Z=35, mod 97 is 1). */
export function isValidLei(lei: string): boolean {
  if (!LEI.test(lei)) return false;
  let rest = 0;
  for (const char of lei) {
    const digits = String(Number.parseInt(char, 36));
    for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

export const leiSchema = z
  .string()
  .regex(LEI, { error: 'must be an LEI (18 letters or digits and 2 check digits)' })
  .refine(isValidLei, { error: 'LEI check digits do not match (ISO 7064 MOD 97-10)' });

const registerKeySchema = z.strictObject({
  /** The register in the source register (`sources/`). */
  source: sourceIdSchema,
  /** The register's own key for the entity, as text. */
  entry: textSchema,
});

const legalEntityShape = {
  name: textSchema,
  /** Where the entity is registered (ISO 3166-1 alpha-2). */
  country: jurisdictionSchema,
  lei: leiSchema.optional(),
  register: registerKeySchema.optional(),
};

/** A legal person (never a natural person): a name, a country and optionally its register keys. */
export const legalEntitySchema = z.strictObject(legalEntityShape);

/**
 * `service-provider`: an affiliate that provides single products of the brand under its own
 * licence (Bitvavo Custody B.V.: lending and margin), with the `services` it provides (PP-M3).
 */
export const CONTRACTING_ROLES = [
  'terms',
  'fiat-funds',
  'app-publisher',
  'service-provider',
] as const;
export const ALL_JURISDICTIONS = 'all';

/**
 * A licence, authorisation or registration an entity holds (PP-M3 of the platform): the regime
 * (an id of `licences/regimes.yaml`: `mica`, `gb-fca-cryptoasset-registration`, …), its type in
 * words, the supervising authority, the services it covers (ids of `licences/services.yaml`), the
 * register entry, since when, the state it is limited to, and the jurisdictions it is passported
 * to. A fact with evidence, never a judgement of whether the licence suffices. The catalogue
 * checks (PP-M4) run where the catalogue is at hand: `licenceCatalogueIssues` in licences.ts.
 */
export const licenceSchema = z
  .strictObject({
    regime: kebabIdSchema,
    /** In words: "CASP authorisation", "VASP registration". */
    type: textSchema,
    /** The authority's name as it calls itself ("AFM", "BaFin"). */
    supervisor: textSchema,
    /** What the licence covers, as kebab ids (`custody`, `exchange`, `transfer`, …). */
    services: uniqueList(kebabIdSchema)
      .min(1, { error: 'must name at least one service' })
      .optional(),
    register: registerKeySchema.optional(),
    since: partialDateSchema.optional(),
    /**
     * The state or emirate a licence is limited to, as ISO 3166-2 (`US-TX`), under a regime of
     * that country granted per state (`us-money-transmitter-licence`). PP-M4.
     */
    subdivision: z
      .string()
      .regex(/^[A-Z]{2}-[A-Z0-9]{1,3}$/, { error: 'must be an ISO 3166-2 code (US-TX)' })
      .optional(),
    /** ISO codes of the jurisdictions the licence is passported to (never the home country). */
    passported_to: uniqueList(jurisdictionSchema)
      .min(1, { error: 'must name at least one jurisdiction' })
      .optional(),
    evidence: someEvidence,
  })
  .meta({ description: 'A licence, authorisation or registration a contracting entity holds.' });

/**
 * A search of a register that found no entry for the entity (PP-M4 of the platform): the register
 * (a source), the day of the search, what was searched, and the evidence. Only negative results:
 * an entry found is a licence. The page says what was found ("No entry in … on …"), never that the
 * entity holds no licence (`LEGAL_REVIEW(register-statements)` of the platform).
 */
export const REGISTER_CHECK_RESULTS = ['no-entry'] as const;

export const registerCheckSchema = z
  .strictObject({
    /** The register searched, in the source register (`sources/`). */
    register: sourceIdSchema,
    /** The day of the search: a full date, since the page names the day. */
    checked_on: dateSchema,
    result: z.enum(REGISTER_CHECK_RESULTS),
    /** What was searched (the entity's name, LEI or registration number), as text. */
    query: textSchema.optional(),
    evidence: someEvidence,
  })
  .meta({ description: 'A register search that found no entry for the entity.' });

export const contractingEntitySchema = z
  .strictObject({
    /** `[all]`, or ISO codes; an entry for a code overrides `all` there (same role). */
    jurisdictions: uniqueList(z.union([z.literal(ALL_JURISDICTIONS), jurisdictionSchema])).min(1, {
      error: 'must name at least one jurisdiction (or all)',
    }),
    role: z.enum(CONTRACTING_ROLES).default('terms'),
    ...legalEntityShape,
    /** Only with `service-provider`: the brand's products it provides (`lending`, `margin`, …). */
    services: uniqueList(kebabIdSchema)
      .min(1, { error: 'must name at least one service' })
      .optional(),
    licences: z.array(licenceSchema).min(1, { error: 'must name at least one licence' }).optional(),
    /** Registers searched without an entry for the entity (PP-M4). */
    register_checks: z
      .array(registerCheckSchema)
      .min(1, { error: 'must name at least one register check' })
      .optional(),
    evidence: someEvidence,
  })
  .superRefine((entry, ctx) => {
    const issue = (path: PropertyKey[], message: string) =>
      ctx.addIssue({ code: 'custom', message, path });
    if (entry.jurisdictions.includes(ALL_JURISDICTIONS) && entry.jurisdictions.length > 1) {
      issue(['jurisdictions'], 'all stands alone');
    }
    if (entry.role === 'service-provider' && entry.services === undefined) {
      issue(['services'], 'required with role service-provider (the products it provides)');
    }
    if (entry.role !== 'service-provider' && entry.services !== undefined) {
      issue(['services'], 'only with role service-provider');
    }
    const seen = new Set<string>();
    (entry.licences ?? []).forEach((licence, index) => {
      if (licence.passported_to?.includes(entry.country) === true) {
        issue(
          ['licences', index, 'passported_to'],
          `must not name the entity's own country (${entry.country})`,
        );
      }
      const key = `${licence.regime}\u0000${licence.type}\u0000${licence.supervisor}\u0000${licence.subdivision ?? ''}`;
      if (seen.has(key)) issue(['licences', index], 'the same licence twice');
      seen.add(key);
    });
    // A register the entity has an entry in: its own register key, or a licence's entry.
    const held = new Set([
      ...(entry.register === undefined ? [] : [entry.register.source]),
      ...(entry.licences ?? []).flatMap((licence) =>
        licence.register === undefined ? [] : [licence.register.source],
      ),
    ]);
    const searched = new Set<string>();
    (entry.register_checks ?? []).forEach((check, index) => {
      if (searched.has(check.register)) {
        issue(['register_checks', index, 'register'], 'the same register twice');
      }
      searched.add(check.register);
      if (held.has(check.register)) {
        issue(
          ['register_checks', index, 'register'],
          'the entity has an entry in this register (its own register key or a licence)',
        );
      }
    });
  });

/** An infrastructure provider or custodian: a product of the tree, or a named legal entity. */
export const linkedPartySchema = z
  .strictObject({
    product: productIdSchema.optional(),
    entity: legalEntitySchema.optional(),
    evidence: someEvidence,
  })
  .superRefine((party, ctx) => {
    if ((party.product === undefined) === (party.entity === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'needs exactly one of product or entity',
        path: [],
      });
    }
  });

/** The same legal person, whatever the case and spacing of its name. */
const entityKey = (entity: { readonly name: string; readonly country: string }): string =>
  `${entity.name.trim().replace(/\s+/g, ' ').toLowerCase()}\u0000${entity.country}`;

const partyKey = (party: LinkedParty): string =>
  party.product !== undefined
    ? `product\u0000${party.product}`
    : `entity\u0000${entityKey(party.entity ?? { name: '', country: '' })}`;

/**
 * One party, or several (a brand run on two providers' infrastructure, or held by two custodians),
 * in file order; the same party twice is refused.
 */
export const linkedPartiesSchema = z
  .union([
    linkedPartySchema,
    z.array(linkedPartySchema).min(1, { error: 'must name at least one party' }),
  ])
  .superRefine((parties, ctx) => {
    if (!Array.isArray(parties)) return;
    const seen = new Set<string>();
    parties.forEach((party, index) => {
      if (party.product === undefined && party.entity === undefined) return;
      const key = partyKey(party);
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', message: 'the same party twice', path: [index] });
      }
      seen.add(key);
    });
  });

export const entitiesSchema = z
  .strictObject({
    contracting: z.array(contractingEntitySchema).min(1, {
      error: 'must name at least one contracting entity',
    }),
    infrastructure_provider: linkedPartiesSchema.optional(),
    custodian: linkedPartiesSchema.optional(),
  })
  .superRefine((entities, ctx) => {
    // Several entities may share a role and a jurisdiction (joint counterparties); the same
    // entity twice for one role and jurisdiction is refused.
    const seen = new Set<string>();
    entities.contracting.forEach((entry, index) => {
      entry.jurisdictions.forEach((code, j) => {
        const key = `${entry.role}\u0000${code}\u0000${entityKey(entry)}`;
        if (seen.has(key)) {
          ctx.addIssue({
            code: 'custom',
            message: `the same ${entry.role} entity twice for ${code}`,
            path: ['contracting', index, 'jurisdictions', j],
          });
        }
        seen.add(key);
      });
    });
  })
  .meta({
    description: 'Who a customer contracts with, per jurisdiction, and who runs or holds it.',
  });

export const PARTY_ROLES = ['infrastructure_provider', 'custodian'] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];

/**
 * The parties of a role with the path of each: one party at `entities.<role>`, several at
 * `entities.<role>[i]`; empty when the role is absent.
 */
export function partiesOf(
  entities: Entities | undefined,
  role: PartyRole,
): { readonly party: LinkedParty; readonly path: readonly PropertyKey[] }[] {
  const value = entities?.[role];
  if (value === undefined) return [];
  return Array.isArray(value)
    ? value.map((party, i) => ({ party, path: ['entities', role, i] }))
    : [{ party: value, path: ['entities', role] }];
}

/** The products an `entities` block refers to (infrastructure provider, custodian), with their path. */
export function entityProductRefs(
  entities: Entities | undefined,
): { readonly product: string; readonly path: readonly PropertyKey[] }[] {
  return PARTY_ROLES.flatMap((role) =>
    partiesOf(entities, role).flatMap(({ party, path }) =>
      party.product === undefined ? [] : [{ product: party.product, path: [...path, 'product'] }],
    ),
  );
}

/**
 * The registers an `entities` block names, with their path: an entity's own register key, its
 * licences' register entries and its register searches (PP-M4), and the linked parties' keys.
 * Each must be a source of the tree.
 */
export function entityRegisterRefs(
  entities: Entities | undefined,
): { readonly id: string; readonly path: readonly PropertyKey[] }[] {
  if (entities === undefined) return [];
  const out: { id: string; path: PropertyKey[] }[] = [];
  entities.contracting.forEach((entry, e) => {
    const at = ['entities', 'contracting', e];
    if (entry.register !== undefined) {
      out.push({ id: entry.register.source, path: [...at, 'register', 'source'] });
    }
    (entry.licences ?? []).forEach((licence, l) => {
      if (licence.register !== undefined) {
        out.push({
          id: licence.register.source,
          path: [...at, 'licences', l, 'register', 'source'],
        });
      }
    });
    (entry.register_checks ?? []).forEach((check, c) =>
      out.push({ id: check.register, path: [...at, 'register_checks', c, 'register'] }),
    );
  });
  for (const role of PARTY_ROLES) {
    for (const { party, path } of partiesOf(entities, role)) {
      if (party.entity?.register !== undefined) {
        out.push({
          id: party.entity.register.source,
          path: [...path, 'entity', 'register', 'source'],
        });
      }
    }
  }
  return out;
}

/** Every evidence id an access or entities block cites, with its path. */
export function productFactEvidence(product: {
  readonly access?: Readonly<Record<string, AccessCell>> | undefined;
  readonly entities?: Entities | undefined;
}): { readonly id: string; readonly path: readonly PropertyKey[] }[] {
  const out: { id: string; path: PropertyKey[] }[] = [];
  for (const [code, cell] of Object.entries(product.access ?? {})) {
    (cell.evidence ?? []).forEach((id, i) =>
      out.push({ id, path: ['access', code, 'evidence', i] }),
    );
  }
  const entities = product.entities;
  if (entities !== undefined) {
    entities.contracting.forEach((entry, index) => {
      entry.evidence.forEach((id, i) =>
        out.push({ id, path: ['entities', 'contracting', index, 'evidence', i] }),
      );
      (entry.licences ?? []).forEach((licence, l) =>
        licence.evidence.forEach((id, i) =>
          out.push({
            id,
            path: ['entities', 'contracting', index, 'licences', l, 'evidence', i],
          }),
        ),
      );
      (entry.register_checks ?? []).forEach((check, c) =>
        check.evidence.forEach((id, i) =>
          out.push({
            id,
            path: ['entities', 'contracting', index, 'register_checks', c, 'evidence', i],
          }),
        ),
      );
    });
    for (const role of PARTY_ROLES) {
      for (const { party, path } of partiesOf(entities, role)) {
        party.evidence.forEach((id, i) => out.push({ id, path: [...path, 'evidence', i] }));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// assessment.yaml → basis

export const BASIS_STATUSES = [
  'found',
  'not_found',
  'needs_test',
  'provider_states_none',
  'not_applicable',
] as const;

/** What the desk knows about one sub-criterion fact, and how. Not a score input. */
export const factBasisSchema = z.strictObject({
  status: z.enum(BASIS_STATUSES),
  /** Sources independent of the provider. */
  independent_sources: z
    .int({ error: 'must be an integer' })
    .min(0, { error: 'must not be negative' }),
  checked_on: dateSchema,
});

/** Keyed by sub-criterion id; the criterion id itself for a criterion without sub-criteria. */
export const basisSchema = z.record(kebabIdSchema, factBasisSchema);

/**
 * The basis keys a criterion allows: its sub-criterion ids, or its own id when it has none. Returns
 * an issue per key outside them and per disagreement with `sub_scores` (`not_applicable` ⇔ `na`).
 */
export function basisIssues(
  criterion: {
    readonly id: string;
    readonly sub_criteria?: { readonly items: readonly { readonly id: string }[] } | undefined;
  },
  entry: {
    readonly basis?: Readonly<Record<string, FactBasis>> | undefined;
    readonly sub_scores?: Readonly<Record<string, number | string | null>> | undefined;
  },
  path: readonly PropertyKey[],
): { readonly path: readonly PropertyKey[]; readonly message: string }[] {
  const allowed = criterion.sub_criteria?.items.map((item) => item.id) ?? [criterion.id];
  const issues: { path: readonly PropertyKey[]; message: string }[] = [];
  for (const [key, fact] of Object.entries(entry.basis ?? {})) {
    const at = [...path, 'basis', key];
    if (!allowed.includes(key)) {
      issues.push({
        path: at,
        message: `not a sub-criterion of ${criterion.id} (has: ${allowed.join(', ')})`,
      });
      continue;
    }
    const sub = entry.sub_scores;
    if (sub !== undefined && Object.hasOwn(sub, key)) {
      if ((sub[key] === 'na') !== (fact.status === 'not_applicable')) {
        issues.push({
          path: [...at, 'status'],
          message:
            sub[key] === 'na'
              ? 'must be not_applicable: the sub-score is na'
              : 'not_applicable needs the sub-score na',
        });
      }
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------------------------
// products/<category>/<name>/events.yaml

/** Theft includes loss. Supervisor warnings are not events (they arrive with the register stream). */
export const EVENT_KINDS = [
  'theft',
  'data',
  'suspension',
  'restriction',
  'outage',
  'insolvency',
  'enforcement',
  'vulnerability',
  'interface-compromise',
] as const;
/** Who stated an amount. A tracker must be a source with a stated licence (`trackerIssues`). */
export const AMOUNT_BASES = [
  'provider',
  'authority',
  'court',
  'on-chain',
  'tracker',
  'press',
] as const;
export const COMPENSATIONS = ['full', 'partial', 'pledged', 'none', 'unknown'] as const;
/** What the event hit. `single-account` never identifies the account holder. */
export const EVENT_SUBJECTS = [
  'platform',
  'users',
  'single-account',
  'group',
  'protocol',
  'interface',
  'device',
  'app',
  'partner',
] as const;
/** What an authority did, against the legal entity only (never a natural person). */
export const ENFORCEMENT_ACTIONS = [
  'conviction',
  'guilty-plea',
  'fine',
  'settlement',
  'licence-withdrawal',
  'order',
  'deferred-prosecution',
  'prosecution',
  'reprimand',
] as const;
/** As the advisory states it. */
export const SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;
export const CURRENCY = /^[A-Z]{3}$/;

/** The fields only one kind may carry. */
const KIND_ONLY = {
  compensation: 'theft',
  action: 'enforcement',
  authority: 'enforcement',
  reported: 'vulnerability',
  disclosed: 'vulnerability',
  fixed: 'vulnerability',
  unfixed: 'vulnerability',
  severity: 'vulnerability',
} as const;

const wholeAmount = z
  .int({ error: 'must be an integer (whole units)' })
  .min(0, { error: 'must not be negative' });

/**
 * An event's `start` or `end` at the precision the source gives (ISO 8601 reduced precision):
 * `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. No day is ever invented. Always a quoted string in YAML: an
 * unquoted `2021` is a number (refused here), and the release check refuses any unquoted `start` or
 * `end` (`QUOTED_DATE_MESSAGE`).
 */

export const DATE_PRECISIONS = ['year', 'month', 'day'] as const;
export type DatePrecision = (typeof DATE_PRECISIONS)[number];

/** The precision of a partial date (`2021` year, `2021-05` month, `2021-05-14` day). */
export function datePrecision(date: string): DatePrecision {
  return date.length === 4 ? 'year' : date.length === 7 ? 'month' : 'day';
}

/** The first day of the period a partial date names (`2021-05` is `2021-05-01`). */
export function periodFirstDay(date: string): string {
  return date.length === 4 ? `${date}-01-01` : date.length === 7 ? `${date}-01` : date;
}

/** The last day of the period a partial date names (`2021` is `2021-12-31`, `2024-02` is `2024-02-29`). */
export function periodLastDay(date: string): string {
  if (date.length === 4) return `${date}-12-31`;
  if (date.length !== 7) return date;
  const [year, month] = date.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${date}-${String(last).padStart(2, '0')}`;
}

const isPartialDate = (date: unknown) => partialDateSchema.safeParse(date).success;

export const authoritySchema = z.strictObject({
  name: textSchema,
  /** ISO 3166-1 alpha-2, or EU for a Union body. */
  country: jurisdictionSchema,
});

export const eventSchema = z
  .strictObject({
    id: z.string().regex(EVENT_ID, { error: 'must be evt-<slug>' }),
    kind: z.enum(EVENT_KINDS),
    /** At the precision the source gives: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. */
    start: partialDateSchema,
    /**
     * Same precisions as `start`; its last possible day is not before the first possible day of
     * `start`. Neither end nor ongoing: the end is not known.
     */
    end: partialDateSchema.optional(),
    ongoing: z.literal(true, { error: 'only true (leave it out otherwise)' }).optional(),
    /** In whole units of `currency`, as reported. */
    amount: wholeAmount.optional(),
    /** ISO 4217, with `amount`. */
    currency: z.string().regex(CURRENCY, { error: 'must be an ISO 4217 code' }).optional(),
    /** In whole US dollars, as reported (never converted); allowed without `amount`. */
    amount_usd: wholeAmount.optional(),
    /** Required with any amount: who stated it. */
    amount_basis: z.enum(AMOUNT_BASES).optional(),
    /** Theft only: whether the customers were made whole. */
    compensation: z.enum(COMPENSATIONS).optional(),
    subject: z.enum(EVENT_SUBJECTS).optional(),
    /** Enforcement only: one authority or a list, lead authority first; parsed as a list. */
    authority: z
      .union([
        authoritySchema,
        z.array(authoritySchema).min(1, { error: 'must name at least one authority' }),
      ])
      .transform((value) => (Array.isArray(value) ? value : [value]))
      .optional(),
    /** Enforcement only. */
    action: z.enum(ENFORCEMENT_ACTIONS).optional(),
    /** Vulnerability only: when the maker learned of it. */
    reported: dateSchema.optional(),
    /** Vulnerability only: the public advisory. A fix may come before it (coordinated disclosure). */
    disclosed: dateSchema.optional(),
    /** Vulnerability only; not before `reported`. */
    fixed: dateSchema.optional(),
    /** Vulnerability only: no fix shipped. */
    unfixed: z.literal(true, { error: 'only true (leave it out otherwise)' }).optional(),
    severity: z.enum(SEVERITIES).optional(),
    summary: textSchema,
    evidence: someEvidence,
  })
  .superRefine((event, ctx) => {
    if (
      event.end !== undefined &&
      isPartialDate(event.start) &&
      isPartialDate(event.end) &&
      periodLastDay(event.end) < periodFirstDay(event.start)
    ) {
      ctx.addIssue({ code: 'custom', message: 'must not be before start', path: ['end'] });
    }
    if (event.end !== undefined && event.ongoing !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'not with an end', path: ['ongoing'] });
    }
    if (event.fixed !== undefined && event.unfixed !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'not with a fixed date', path: ['unfixed'] });
    }
    if (event.fixed !== undefined && event.reported !== undefined && event.fixed < event.reported) {
      ctx.addIssue({ code: 'custom', message: 'must not be before reported', path: ['fixed'] });
    }
    if ((event.amount === undefined) !== (event.currency === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'amount and currency go together',
        path: [event.amount === undefined ? 'amount' : 'currency'],
      });
    }
    const anyAmount = event.amount !== undefined || event.amount_usd !== undefined;
    if (anyAmount && event.amount_basis === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'required with an amount',
        path: ['amount_basis'],
      });
    }
    if (!anyAmount && event.amount_basis !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'only with amount or amount_usd',
        path: ['amount_basis'],
      });
    }
    for (const [key, kind] of Object.entries(KIND_ONLY)) {
      if (event[key as keyof typeof KIND_ONLY] !== undefined && event.kind !== kind) {
        ctx.addIssue({ code: 'custom', message: `only for kind ${kind}`, path: [key] });
      }
    }
  });

/** The kinds searched over one period. A kind not listed in any entry was never searched. */
export const eventCoverageSchema = z
  .strictObject({
    kinds: uniqueList(z.enum(EVENT_KINDS)).min(1, { error: 'must name at least one kind' }),
    from: dateSchema,
    to: dateSchema,
  })
  .superRefine((entry, ctx) => {
    if (entry.to < entry.from) {
      ctx.addIssue({ code: 'custom', message: 'must not be before from', path: ['to'] });
    }
  });

export const eventsFileSchema = z
  .strictObject({
    product_id: productIdSchema,
    /**
     * Per kind, the period searched. Absent: a file from before coverage existed, which makes no
     * claim about what was searched (every kind is allowed, a missing event says nothing). Present:
     * every event's kind must be covered and the first day of its start's period must lie in the
     * covered period (not the last day: coverage ends on the search date, so a month-only event of
     * the month searched is inside); an empty event list then means "searched, nothing found".
     */
    coverage: z.array(eventCoverageSchema).min(1, { error: 'leave it out instead' }).optional(),
    events: z.array(eventSchema),
  })
  .superRefine((file, ctx) => {
    checkUniqueIds(file.events, ctx, ['events']);
    const covered = new Map<string, { from: string; to: string }>();
    (file.coverage ?? []).forEach((entry, index) => {
      entry.kinds.forEach((kind, k) => {
        const earlier = covered.get(kind);
        if (earlier === entry) return; // a repeat inside one entry is reported by uniqueList
        if (earlier !== undefined) {
          ctx.addIssue({
            code: 'custom',
            message: `kind ${kind} is covered twice`,
            path: ['coverage', index, 'kinds', k],
          });
        } else {
          covered.set(kind, entry);
        }
      });
    });
    file.events.forEach((event, index) => {
      const previous = file.events[index - 1];
      if (
        previous !== undefined &&
        (previous.start > event.start || (previous.start === event.start && previous.id > event.id))
      ) {
        ctx.addIssue({
          code: 'custom',
          // Plain string order, which also orders the precisions: '2021' < '2021-05' < '2021-05-14'.
          message: 'events must be sorted by start, then id',
          path: ['events', index],
        });
      }
      if (file.coverage === undefined) return;
      const period = covered.get(event.kind);
      if (period === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `kind ${event.kind} is not in coverage`,
          path: ['events', index, 'kind'],
        });
      } else if (
        periodFirstDay(event.start) < period.from ||
        periodFirstDay(event.start) > period.to
      ) {
        ctx.addIssue({
          code: 'custom',
          message: `outside the coverage of ${event.kind} (${period.from} to ${period.to})`,
          path: ['events', index, 'start'],
        });
      }
    });
  })
  .meta({
    title: 'Events',
    description:
      'Dated incidents of one product and the periods searched per kind (no supervisor warnings, no natural persons).',
  });

/** True unless a licence is still a TODO marker. */
export const hasStatedLicence = (licence: string) => !licence.trim().startsWith('TODO(');

/**
 * A tracker amount (DefiLlama and the like) needs its tracker in the source register with its
 * licence: at least one source that the event's evidence cites must state a licence (not a TODO
 * marker). `sourcesOf` gives the sources of an evidence id of the product; `licenceOf` the licence
 * of a registered source, undefined when it is not registered.
 */
export function trackerIssues(
  file: EventsFile,
  sourcesOf: (evidenceId: string) => readonly string[] | undefined,
  licenceOf: (sourceId: string) => string | undefined,
): { readonly path: readonly PropertyKey[]; readonly message: string }[] {
  return file.events.flatMap((event, index) => {
    if (event.amount_basis !== 'tracker') return [];
    const licensed = event.evidence.some((id) =>
      (sourcesOf(id) ?? []).some((source) => {
        const licence = licenceOf(source);
        return licence !== undefined && hasStatedLicence(licence);
      }),
    );
    return licensed
      ? []
      : [
          {
            path: ['events', index, 'amount_basis'],
            message: 'tracker: the evidence must cite a registered source with a stated licence',
          },
        ];
  });
}

// ---------------------------------------------------------------------------------------------
// measurements/<protocol>/protocol.yaml and measurements/<protocol>/<category>/<name>.yaml

/** `series` (assumed when absent): closed periods; `snapshot`: dated observations (PF-M1). */
export const PROTOCOL_KINDS = ['series', 'snapshot'] as const;
export const PROTOCOL_CADENCES = ['4h', 'daily', 'weekly', 'monthly', 'on_publication'] as const;

/** The kind of a protocol: `series` when it names none. */
export const protocolKind = (protocol: {
  readonly kind?: ProtocolKind | undefined;
}): ProtocolKind => protocol.kind ?? 'series';

const orderSizeSchema = z.strictObject({
  amount: z.number({ error: 'must be a number' }).positive({ error: 'must be positive' }),
  currency: z.string().regex(/^[A-Z]{3}$/, { error: 'must be an ISO 4217 code' }),
});

const orderKey = (order: { readonly amount: number; readonly currency: string }) =>
  `${String(order.amount)} ${order.currency}`;

export const measurementProtocolSchema = z
  .strictObject({
    id: kebabIdSchema,
    version: semverSchema,
    name: textSchema,
    description: textSchema,
    /** The published protocol text. */
    url: httpUrlSchema.optional(),
    /** The lag: a period is published only this many days after it closed. */
    published_after_days: z.int({ error: 'must be an integer' }).min(1).max(3650),
    /** `series` or `snapshot`; absent reads as `series` (no default, so older files parse unchanged). */
    kind: z.enum(PROTOCOL_KINDS).optional(),
    /** How often it is taken: one value or a list; parsed as a list. */
    cadence: z
      .union([
        z.enum(PROTOCOL_CADENCES),
        uniqueList(z.enum(PROTOCOL_CADENCES)).min(1, { error: 'must name at least one cadence' }),
      ])
      .transform((value) => (Array.isArray(value) ? value : [value]))
      .optional(),
    /** The order sizes of the protocol: every series `order` must be one of them. */
    order_sizes: z
      .array(orderSizeSchema)
      .min(1, { error: 'leave it out instead' })
      .superRefine((sizes, ctx) => {
        const seen = new Set<string>();
        sizes.forEach((size, index) => {
          if (seen.has(orderKey(size))) {
            ctx.addIssue({
              code: 'custom',
              message: `duplicate order size (${orderKey(size)})`,
              path: [index],
            });
          }
          seen.add(orderKey(size));
        });
      })
      .optional(),
  })
  .meta({
    title: 'Measurement protocol',
    description:
      'How a measurement series or snapshot is taken, how often, and its publication lag.',
  });

/** Sampled metrics: a median and 90th percentile over the snapshots of a period. */
export const SAMPLED_METRICS = ['slippage', 'half_spread', 'depth_1pct', 'quote_cost'] as const;
/** Reported metrics: one reported figure per period (PF-M1). */
export const REPORTED_METRICS = [
  'volume_24h',
  'reserves_value',
  'liabilities_value',
  'reserve_ratio',
  'listed_assets',
] as const;
/** The reserve metrics: per `asset` or in total, always with a `basis`. */
export const RESERVE_METRICS = ['reserves_value', 'liabilities_value', 'reserve_ratio'] as const;
export const MEASUREMENT_METRICS = [...SAMPLED_METRICS, ...REPORTED_METRICS] as const;
/** `asset`: in units of the series' own `asset`. */
export const MEASUREMENT_UNITS = ['bp', 'EUR', 'USD', 'percent', 'BTC', 'count', 'asset'] as const;
/** Where a reserve figure comes from: the provider's report, or balances read on-chain. */
export const MEASUREMENT_BASES = ['report', 'on-chain'] as const;
/** The metrics each PF-M1 protocol holds; a reported metric outside its protocol is refused. */
export const PROTOCOL_METRICS: Readonly<Record<string, readonly MeasurementMetric[]>> = {
  'reported-volume': ['volume_24h'],
  reserves: RESERVE_METRICS,
  'asset-list': ['listed_assets'],
  'web-security': [],
};
/** The protocols whose files hold snapshots, with the payload each one checks. */
export const SNAPSHOT_PROTOCOLS = ['web-security', 'asset-list'] as const;
/**
 * The snapshots a file keeps (the latest): twelve passive web-security scans; four asset lists,
 * whose full snapshot is weekly (about 3.4 MB across 44 exchanges each) while the daily
 * `listed_assets` count carries the days between (asset-list protocol 1.1.0).
 */
export const MAX_SNAPSHOTS: Readonly<Record<SnapshotProtocol, number>> = {
  'web-security': 12,
  'asset-list': 4,
};
export const PAIR = new RegExp(`^${ASSET_SYMBOL_SOURCE}/${ASSET_SYMBOL_SOURCE}$`);
/** A lower-case host name with at least one dot whose last label has a letter (no IP addresses). */
export const HOST_NAME =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?=[a-z0-9-]*[a-z])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const measuredValue = z
  .number({ error: 'must be a number' })
  .min(0, { error: 'must not be negative' });
const SAMPLED_KEYS = ['median', 'p90', 'n', 'not_filled'] as const;

/**
 * One closed period, in one of two shapes: sampled `{start, end, median, p90, n, not_filled}`, or
 * reported `{start, end, value}` (one reported figure; a daily period has start = end). Which shape
 * a metric takes is checked by the series.
 */
export const measurementPeriodSchema = z
  .strictObject({
    start: dateSchema,
    end: dateSchema,
    /** Sampled: null exactly when no snapshot of the period filled (not_filled = n). */
    median: measuredValue.nullable().optional(),
    p90: measuredValue.nullable().optional(),
    /** Sampled: snapshots taken in the period. */
    n: z.int({ error: 'must be an integer' }).min(1).optional(),
    /** Sampled: snapshots in which the order could not be filled. */
    not_filled: z.int({ error: 'must be an integer' }).min(0).optional(),
    /** Reported: the figure the source reported for the period. */
    value: measuredValue.optional(),
  })
  .superRefine((period, ctx) => {
    if (period.end < period.start) {
      ctx.addIssue({ code: 'custom', message: 'must not be before start', path: ['end'] });
    }
    if (period.value !== undefined) {
      for (const key of SAMPLED_KEYS) {
        if (period[key] !== undefined) {
          ctx.addIssue({
            code: 'custom',
            message: 'not in a reported period (value)',
            path: [key],
          });
        }
      }
      return;
    }
    const missing = SAMPLED_KEYS.filter((key) => period[key] === undefined);
    for (const key of missing) {
      ctx.addIssue({
        code: 'custom',
        message: 'required in a sampled period (a reported period has value only)',
        path: [key],
      });
    }
    if (missing.length > 0) return;
    const { median, p90 } = period as SampledPeriod;
    const { n, not_filled: notFilled } = period as SampledPeriod;
    if (notFilled > n) {
      ctx.addIssue({ code: 'custom', message: 'must be at most n', path: ['not_filled'] });
    }
    const none = notFilled === n;
    for (const [key, value] of [
      ['median', median],
      ['p90', p90],
    ] as const) {
      if ((value === null) !== none) {
        ctx.addIssue({
          code: 'custom',
          message: none ? 'must be null: no snapshot filled' : 'must be set: some snapshots filled',
          path: [key],
        });
      }
    }
    if (median !== null && p90 !== null && p90 < median) {
      ctx.addIssue({ code: 'custom', message: 'must be at least the median', path: ['p90'] });
    }
  });

/** True for a reported period (`value`), false for a sampled one. */
export const isReportedPeriod = (period: MeasurementPeriod): period is ReportedPeriod =>
  period.value !== undefined;

const metricIn = (list: readonly string[], metric: string) => list.includes(metric);

export const measurementSeriesSchema = z
  .strictObject({
    metric: z.enum(MEASUREMENT_METRICS),
    unit: z.enum(MEASUREMENT_UNITS),
    /** Required for the sampled metrics, optional for volume_24h (absent: the venue's total). */
    pair: z.string().regex(PAIR, { error: 'must be <BASE>/<QUOTE> in upper case' }).optional(),
    order: orderSizeSchema.optional(),
    /** The asset a figure is for (reserves per asset); required with unit asset. */
    asset: z.string().regex(ASSET_SYMBOL, { error: ASSET_SYMBOL_RULE }).optional(),
    /** The reserve metrics only, and required there. */
    basis: z.enum(MEASUREMENT_BASES).optional(),
    periods: z.array(measurementPeriodSchema).min(1),
  })
  .superRefine((series, ctx) => {
    const issue = (path: PropertyKey[], message: string) =>
      ctx.addIssue({ code: 'custom', message, path });
    const { metric } = series;
    const sampled = metricIn(SAMPLED_METRICS, metric);
    const reserve = metricIn(RESERVE_METRICS, metric);
    if (sampled && series.pair === undefined) issue(['pair'], `required for ${metric}`);
    if ((reserve || metric === 'listed_assets') && series.pair !== undefined) {
      issue(['pair'], `not for ${metric}`);
    }
    if (!sampled && series.order !== undefined) issue(['order'], `not for ${metric}`);
    if (reserve && series.basis === undefined) issue(['basis'], `required for ${metric}`);
    if (!reserve && series.basis !== undefined) issue(['basis'], `not for ${metric}`);
    if (series.unit === 'asset' && series.asset === undefined) {
      issue(['asset'], 'required with unit asset');
    }
    if ((metric === 'listed_assets') !== (series.unit === 'count')) {
      issue(
        ['unit'],
        metric === 'listed_assets' ? 'must be count' : 'count only for listed_assets',
      );
    }
    if (metric === 'reserve_ratio' && series.unit !== 'percent') issue(['unit'], 'must be percent');
    series.periods.forEach((period, index) => {
      const previous = series.periods[index - 1];
      if (previous !== undefined && previous.end >= period.start) {
        issue(['periods', index, 'start'], 'periods must be sorted and must not overlap');
      }
      if (sampled && isReportedPeriod(period)) {
        issue(['periods', index], `a ${metric} period is sampled: median, p90, n and not_filled`);
      } else if (!sampled && !isReportedPeriod(period)) {
        issue(['periods', index], `a ${metric} period is reported: start, end and value`);
      }
    });
  });

/** The identity of a series inside its file: metric, pair and order, then asset and basis. */
export const seriesKey = (series: MeasurementSeries) =>
  [
    series.metric,
    series.pair ?? '',
    series.order?.amount ?? '',
    series.order?.currency ?? '',
    ...(series.asset === undefined ? [] : [series.asset]),
    ...(series.basis === undefined ? [] : [series.basis]),
  ].join(' ');

// Snapshots (PF-M1): dated observations under a snapshot protocol, the payload per protocol id.

export const PRESENCE_STATES = ['present', 'absent', 'unknown'] as const;
export const TLS_VERSIONS = ['1.2', '1.3'] as const;
export const DMARC_POLICIES = ['none', 'quarantine', 'reject'] as const;
export const COOKIE_FLAGS = ['secure', 'httponly', 'samesite'] as const;
export const BLOCKLIST_STATES = ['listed', 'not-listed', 'unknown'] as const;
export const ASSET_LIST_SOURCES = ['public-endpoint', 'provider-list'] as const;

const presence = z.enum(PRESENCE_STATES).optional();

/**
 * LEGAL_REVIEW(passive-scan): what any browser or DNS lookup sees on the provider's public website,
 * with no probing and no login. Each check is optional: an absent check is unknown.
 */
export const webSecurityChecksSchema = z.strictObject({
  tls: z.strictObject({ version: z.enum(TLS_VERSIONS), certificate_valid: z.boolean() }).optional(),
  hsts: presence,
  csp: presence,
  x_frame_options: presence,
  referrer_policy: presence,
  dnssec: presence,
  spf: presence,
  dmarc: z
    .strictObject({ status: z.enum(PRESENCE_STATES), policy: z.enum(DMARC_POLICIES).optional() })
    .superRefine((dmarc, ctx) => {
      if (dmarc.policy !== undefined && dmarc.status !== 'present') {
        ctx.addIssue({ code: 'custom', message: 'only with status present', path: ['policy'] });
      }
    })
    .optional(),
  cdn_waf: z
    .strictObject({ status: z.enum(PRESENCE_STATES), vendor: textSchema.optional() })
    .superRefine((cdn, ctx) => {
      if (cdn.vendor !== undefined && cdn.status !== 'present') {
        ctx.addIssue({ code: 'custom', message: 'only with status present', path: ['vendor'] });
      }
    })
    .optional(),
  cookie_flags: uniqueList(z.enum(COOKIE_FLAGS)).optional(),
  blocklists: z
    .strictObject({
      status: z.enum(BLOCKLIST_STATES),
      lists_checked: z.int({ error: 'must be an integer' }).min(0),
    })
    .optional(),
});

const assetNetworkSchema = z
  .strictObject({
    network: textSchema,
    withdrawable: z.boolean().optional(),
    /** A decimal string, never a float; with its unit. */
    withdrawal_fee: z
      .string({ error: 'must be a decimal string (quoted)' })
      .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/, {
        error: 'must be a non-negative decimal string (quoted)',
      })
      .optional(),
    unit: z.string().regex(ASSET_SYMBOL, { error: ASSET_SYMBOL_RULE }).optional(),
  })
  .superRefine((network, ctx) => {
    if ((network.withdrawal_fee === undefined) !== (network.unit === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'withdrawal_fee and unit go together',
        path: [network.unit === undefined ? 'unit' : 'withdrawal_fee'],
      });
    }
  });

export const listedAssetSchema = z
  .strictObject({
    symbol: z.string().regex(ASSET_SYMBOL, { error: ASSET_SYMBOL_RULE }),
    name: textSchema.optional(),
    pairs: uniqueList(
      z.string().regex(PAIR, { error: 'must be <BASE>/<QUOTE> in upper case' }),
    ).optional(),
    networks: z.array(assetNetworkSchema).optional(),
  })
  .superRefine((asset, ctx) => {
    const seen = new Set<string>();
    (asset.networks ?? []).forEach((network, index) => {
      if (seen.has(network.network)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate network ${JSON.stringify(network.network)}`,
          path: ['networks', index, 'network'],
        });
      }
      seen.add(network.network);
    });
  });

/**
 * One snapshot: `observed_on` and the payload of its protocol (`snapshotIssues`): web-security
 * `domain` and `checks`; asset-list `source` and `assets`.
 */
export const measurementSnapshotSchema = z.strictObject({
  observed_on: dateSchema,
  /** web-security: the provider's public host name. */
  domain: z
    .string()
    .regex(HOST_NAME, { error: 'must be a lower-case host name (no IP address)' })
    .optional(),
  checks: webSecurityChecksSchema.optional(),
  /** asset-list: the provider's own public endpoint or published list (never a third party). */
  source: z.enum(ASSET_LIST_SOURCES).optional(),
  /** asset-list: sorted by symbol, each once. */
  assets: z.array(listedAssetSchema).min(1, { error: 'must list at least one asset' }).optional(),
});

const PAYLOAD_KEYS: Readonly<
  Record<SnapshotProtocol, readonly ('domain' | 'checks' | 'source' | 'assets')[]>
> = {
  'web-security': ['domain', 'checks'],
  'asset-list': ['source', 'assets'],
};

/**
 * The snapshots of a file (or a bundle entry) under `protocol`: the protocol must be a snapshot
 * protocol, each payload is that protocol's, at most `MAX_SNAPSHOTS` of it, sorted by `observed_on`, each date once,
 * and an asset list sorted by unique symbol. Paths are relative to the snapshot list.
 */
export function snapshotIssues(
  protocol: string,
  snapshots: readonly MeasurementSnapshot[],
): { readonly path: readonly PropertyKey[]; readonly message: string }[] {
  const issues: { path: readonly PropertyKey[]; message: string }[] = [];
  if (!(SNAPSHOT_PROTOCOLS as readonly string[]).includes(protocol)) {
    return [
      {
        path: [],
        message: `no snapshots under protocol ${protocol} (only ${SNAPSHOT_PROTOCOLS.join(', ')})`,
      },
    ];
  }
  const own = PAYLOAD_KEYS[protocol as SnapshotProtocol];
  const all = Object.values(PAYLOAD_KEYS).flat();
  const max = MAX_SNAPSHOTS[protocol as SnapshotProtocol];
  if (snapshots.length > max) {
    issues.push({ path: [], message: `at most ${String(max)} snapshots (the latest)` });
  }
  snapshots.forEach((snapshot, index) => {
    for (const key of all) {
      const present = snapshot[key] !== undefined;
      if (own.includes(key) && !present) {
        issues.push({ path: [index, key], message: `required under ${protocol}` });
      } else if (!own.includes(key) && present) {
        issues.push({ path: [index, key], message: `not under ${protocol}` });
      }
    }
    const previous = snapshots[index - 1];
    if (previous !== undefined && previous.observed_on >= snapshot.observed_on) {
      issues.push({
        path: [index, 'observed_on'],
        message: 'snapshots must be sorted by observed_on, each date once',
      });
    }
    (snapshot.assets ?? []).forEach((asset, a) => {
      const before = snapshot.assets?.[a - 1];
      if (before !== undefined && before.symbol >= asset.symbol) {
        issues.push({
          path: [index, 'assets', a, 'symbol'],
          message: 'assets must be sorted by symbol, each once',
        });
      }
    });
  });
  return issues;
}

export const measurementFileSchema = z
  .strictObject({
    product_id: productIdSchema,
    protocol: kebabIdSchema,
    protocol_version: semverSchema,
    /** Closed periods; a snapshot protocol may keep a summary series here (listed_assets). */
    series: z.array(measurementSeriesSchema).min(1).optional(),
    /** Under a snapshot protocol: the latest twelve at most, sorted by observed_on. */
    snapshots: z.array(measurementSnapshotSchema).min(1).optional(),
  })
  .superRefine((file, ctx) => {
    if (file.series === undefined && file.snapshots === undefined) {
      ctx.addIssue({ code: 'custom', message: 'needs series, snapshots or both', path: [] });
    }
    const allowed = Object.hasOwn(PROTOCOL_METRICS, file.protocol)
      ? PROTOCOL_METRICS[file.protocol]
      : undefined;
    const seen = new Set<string>();
    (file.series ?? []).forEach((series, index) => {
      const key = seriesKey(series);
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate series (${key.trim()})`,
          path: ['series', index],
        });
      }
      seen.add(key);
      const owner = Object.entries(PROTOCOL_METRICS).find(([, metrics]) =>
        metrics.includes(series.metric),
      )?.[0];
      if (allowed !== undefined && !allowed.includes(series.metric)) {
        ctx.addIssue({
          code: 'custom',
          message:
            allowed.length === 0
              ? `protocol ${file.protocol} holds no series`
              : `not a metric of protocol ${file.protocol} (holds: ${allowed.join(', ')})`,
          path: ['series', index, 'metric'],
        });
      } else if (owner !== undefined && owner !== file.protocol) {
        ctx.addIssue({
          code: 'custom',
          message: `${series.metric} belongs to protocol ${owner}`,
          path: ['series', index, 'metric'],
        });
      }
    });
    if (file.snapshots !== undefined) {
      for (const issue of snapshotIssues(file.protocol, file.snapshots)) {
        ctx.addIssue({
          code: 'custom',
          message: issue.message,
          path: ['snapshots', ...issue.path],
        });
      }
    }
  })
  .meta({
    title: 'Measurement',
    description:
      'Closed measurement periods and dated snapshots of one product under one protocol.',
  });

/** A bundle's snapshots of one product under one protocol (`library.measurement_snapshots`). */
export const measurementSnapshotFileSchema = z
  .strictObject({
    product_id: productIdSchema,
    protocol: kebabIdSchema,
    protocol_version: semverSchema,
    snapshots: z.array(measurementSnapshotSchema).min(1),
  })
  .superRefine((file, ctx) => {
    for (const issue of snapshotIssues(file.protocol, file.snapshots)) {
      ctx.addIssue({ code: 'custom', message: issue.message, path: ['snapshots', ...issue.path] });
    }
  });

/**
 * The order sizes a protocol does not list, with the path of each series order (empty when the
 * protocol has no `order_sizes`).
 */
export function orderSizeIssues(
  file: MeasurementFile,
  protocol: MeasurementProtocol,
): { readonly path: readonly PropertyKey[]; readonly message: string }[] {
  const sizes = protocol.order_sizes;
  if (sizes === undefined) return [];
  const known = new Set(sizes.map(orderKey));
  return (file.series ?? []).flatMap((series, index) =>
    series.order === undefined || known.has(orderKey(series.order))
      ? []
      : [
          {
            path: ['series', index, 'order'],
            message: `not an order size of protocol ${protocol.id} (${sizes.map(orderKey).join(', ')})`,
          },
        ],
  );
}

/** UTC date `days` after `date` (YYYY-MM-DD). */
export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/**
 * Periods that are not closed for publication on `onDate` (YYYY-MM-DD): their end plus the
 * protocol's lag is after it. No live value enters a release.
 */
export function openPeriods(
  file: { readonly series?: readonly MeasurementSeries[] | undefined },
  lagDays: number,
  onDate: string,
): { readonly path: readonly PropertyKey[]; readonly publishableOn: string }[] {
  return (file.series ?? []).flatMap((series, s) =>
    series.periods.flatMap((period, p) => {
      const publishableOn = addDays(period.end, lagDays);
      return publishableOn > onDate
        ? [{ path: ['series', s, 'periods', p, 'end'], publishableOn }]
        : [];
    }),
  );
}

/** Snapshots not closed for publication on `onDate`: observed_on plus the lag is after it. */
export function openSnapshots(
  file: { readonly snapshots?: readonly MeasurementSnapshot[] | undefined },
  lagDays: number,
  onDate: string,
): { readonly path: readonly PropertyKey[]; readonly publishableOn: string }[] {
  return (file.snapshots ?? []).flatMap((snapshot, index) => {
    const publishableOn = addDays(snapshot.observed_on, lagDays);
    return publishableOn > onDate
      ? [{ path: ['snapshots', index, 'observed_on'], publishableOn }]
      : [];
  });
}

// ---------------------------------------------------------------------------------------------
// products/<category>/<name>/tests/traffic.yaml

export const HOST_KINDS = ['maker', 'address_recipient', 'vendor', 'other'] as const;
export const RECEIVED_DATA = ['address', 'xpub'] as const;
export const APP_PLATFORMS = ['desktop', 'ios', 'android', 'web', 'extension'] as const;
export const ANALYTICS_STATES = ['on', 'off', 'not-offered'] as const;
export const trafficHostSchema = z
  .strictObject({
    host: z.string().regex(HOST_NAME, { error: 'must be a lower-case host name (no IP address)' }),
    kind: z.enum(HOST_KINDS),
    /** The vendor's name; required with kind vendor. */
    vendor: textSchema.optional(),
    requests: z.int({ error: 'must be an integer' }).min(0),
    bytes: z.int({ error: 'must be an integer' }).min(0),
    /** What the host received of the test wallet: its addresses, its extended public key. */
    receives: uniqueList(z.enum(RECEIVED_DATA)).min(1).optional(),
  })
  .superRefine((host, ctx) => {
    if ((host.kind === 'vendor') !== (host.vendor !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: host.kind === 'vendor' ? 'required with kind vendor' : 'only with kind vendor',
        path: ['vendor'],
      });
    }
    if (host.kind === 'address_recipient' && host.receives === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'required with kind address_recipient',
        path: ['receives'],
      });
    }
  });

export const trafficPhaseSchema = z
  .strictObject({
    id: kebabIdSchema,
    name: textSchema,
    analytics: z.enum(ANALYTICS_STATES).optional(),
    evidence: someEvidence,
    /** Empty: no connection observed in the phase. */
    hosts: z.array(trafficHostSchema),
  })
  .superRefine((phase, ctx) => {
    const seen = new Set<string>();
    phase.hosts.forEach((host, index) => {
      if (seen.has(host.host)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate host ${JSON.stringify(host.host)}`,
          path: ['hosts', index, 'host'],
        });
      }
      seen.add(host.host);
    });
  });

export const trafficFileSchema = z
  .strictObject({
    product_id: productIdSchema,
    app: z.strictObject({ platform: z.enum(APP_PLATFORMS), version: textSchema }),
    captured_on: dateSchema,
    phases: z.array(trafficPhaseSchema).min(1),
  })
  .superRefine((file, ctx) => checkUniqueIds(file.phases, ctx, ['phases']))
  .meta({
    title: 'Traffic test',
    description: 'Who an app talks to, per test phase (a summary, never a capture).',
  });

/** Every evidence id an events or traffic file cites, with its path. */
export function fileEvidence(
  file: EventsFile | TrafficFile,
): { readonly id: string; readonly path: readonly PropertyKey[] }[] {
  const items = 'events' in file ? file.events : file.phases;
  const key = 'events' in file ? 'events' : 'phases';
  return items.flatMap((item, index) =>
    item.evidence.map((id, i) => ({ id, path: [key, index, 'evidence', i] })),
  );
}

// ---------------------------------------------------------------------------------------------
// Desk-only fields

/** Keys that belong to the research desk only (ADR-155 of the platform) and never to a release. */
export const DESK_ONLY_KEYS = ['tier', 'reach', 'desk_ceiling', 'gaps'] as const;
const isDeskOnly = (key: string) =>
  (DESK_ONLY_KEYS as readonly string[]).includes(key) || key.startsWith('reach_');
/** Keys that would name a natural person (an event's executive, an account holder). */
export const PERSON_KEYS = ['person', 'persons', 'individual', 'individuals'] as const;
const NO_PERSONS = 'no natural persons: an entity is a legal person';

/** Extra keys a file format refuses by name, on top of the desk-only and person keys. */
export interface DeskOnlyOptions {
  /** More desk-only keys (an offer's `searched` and `note`). */
  readonly deskKeys?: readonly string[];
  /** More keys that would name a natural person (an offer's `founder`, `ceo`, …). */
  readonly personKeys?: readonly string[];
}

/**
 * Desk-only fields and natural persons anywhere in a decoded file: each desk-only key (`tier`,
 * `reach`, `reach_*`, `desk_ceiling`, `gaps`), each `type: person` and each person key (`person`,
 * `persons`, `individual`, `individuals`), plus the extra keys of `options`. Runs before the
 * schema, so a desk export that leaks them fails with a clear message, not as an unknown key.
 */
export function deskOnlyIssues(input: unknown, options: DeskOnlyOptions = {}): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const desk = (key: string) => isDeskOnly(key) || (options.deskKeys ?? []).includes(key);
  const person = (key: string) =>
    (PERSON_KEYS as readonly string[]).includes(key) || (options.personKeys ?? []).includes(key);
  const walk = (value: unknown, path: PropertyKey[]) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, [...path, index]));
      return;
    }
    if (value === null || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      const at = [...path, key];
      if (desk(key)) {
        issues.push({
          path: formatPath(at),
          message: 'desk-only field (ADR-155): never in the reference repository',
        });
      } else if ((key === 'type' && item === 'person') || person(key)) {
        issues.push({ path: formatPath(at), message: NO_PERSONS });
      }
      walk(item, at);
    }
  };
  walk(input, []);
  return issues;
}

export type AccessCell = z.infer<typeof accessCellSchema>;
export type Access = z.infer<typeof accessSchema>;
export type LegalEntity = z.infer<typeof legalEntitySchema>;
export type ContractingEntity = z.infer<typeof contractingEntitySchema>;
export type LinkedParty = z.infer<typeof linkedPartySchema>;
export type Entities = z.infer<typeof entitiesSchema>;
export type FactBasis = z.infer<typeof factBasisSchema>;
export type ProductEvent = z.infer<typeof eventSchema>;
export type EventAuthority = z.infer<typeof authoritySchema>;
export type EventCoverage = z.infer<typeof eventCoverageSchema>;
export type EventsFile = z.infer<typeof eventsFileSchema>;
export type MeasurementProtocol = z.infer<typeof measurementProtocolSchema>;
export type MeasurementPeriod = z.infer<typeof measurementPeriodSchema>;
/** A sampled period: median, p90, n and not_filled. */
export type SampledPeriod = {
  readonly start: string;
  readonly end: string;
  readonly median: number | null;
  readonly p90: number | null;
  readonly n: number;
  readonly not_filled: number;
};
/** A reported period: one figure. */
export type ReportedPeriod = {
  readonly start: string;
  readonly end: string;
  readonly value: number;
};
export type ProtocolKind = (typeof PROTOCOL_KINDS)[number];
export type ProtocolCadence = (typeof PROTOCOL_CADENCES)[number];
export type MeasurementMetric = (typeof MEASUREMENT_METRICS)[number];
export type MeasurementUnit = (typeof MEASUREMENT_UNITS)[number];
export type MeasurementBasis = (typeof MEASUREMENT_BASES)[number];
export type SnapshotProtocol = (typeof SNAPSHOT_PROTOCOLS)[number];
export type WebSecurityChecks = z.infer<typeof webSecurityChecksSchema>;
export type ListedAsset = z.infer<typeof listedAssetSchema>;
export type MeasurementSnapshot = z.infer<typeof measurementSnapshotSchema>;
/** A web-security snapshot: the host name and what a browser or DNS lookup sees. */
export type WebSecuritySnapshot = MeasurementSnapshot & {
  readonly domain: string;
  readonly checks: WebSecurityChecks;
};
/** An asset-list snapshot: the provider's own list. */
export type AssetListSnapshot = MeasurementSnapshot & {
  readonly source: (typeof ASSET_LIST_SOURCES)[number];
  readonly assets: readonly ListedAsset[];
};
export type MeasurementSeries = z.infer<typeof measurementSeriesSchema>;
export type MeasurementFile = z.infer<typeof measurementFileSchema>;
export type MeasurementSnapshotFile = z.infer<typeof measurementSnapshotFileSchema>;
export type TrafficHost = z.infer<typeof trafficHostSchema>;
export type TrafficPhase = z.infer<typeof trafficPhaseSchema>;
export type TrafficFile = z.infer<typeof trafficFileSchema>;
