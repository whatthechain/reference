import { z } from 'zod';
import {
  checkUniqueIds,
  criterionIdSchema,
  dateSchema,
  EVENT_ID,
  evidenceIdSchema,
  jurisdictionSchema,
  kebabIdSchema,
  semverSchema,
  textSchema,
  uniqueList,
} from './ids.ts';
import { evidenceFileSchema } from './product.ts';
import {
  AMOUNT_BASES,
  CURRENCY,
  partialDateSchema,
  periodFirstDay,
  periodLastDay,
} from './research.ts';

/*
 * The country comparison's facts (ADR-187, ADR-193 of the platform): sourced, dated facts per tax
 * jurisdiction, no scores. A release carries them in `library.countries`, apart from the rated
 * products: a country row has no assessment, no availability and no place in a ranking.
 *
 * Files (repository root):
 *   countries/catalogue.yaml          the facts catalogue (no anchors, weights or direction)
 *   countries/<cc>/row.yaml           id, name, retired
 *   countries/<cc>/facts.yaml         profile and one fact per sub-criterion
 *   countries/<cc>/evidence.yaml      the row's evidence items
 *   countries/<cc>/events.yaml        optional: dated events with the country kinds
 */

// ---------------------------------------------------------------------------------------------
// Ids and value lists

/** `countries/<iso-3166-1-alpha-2 in lower case>`. */
export const COUNTRY_ID = /^countries\/([a-z]{2})$/;
export const countryIdSchema = z
  .string()
  .regex(COUNTRY_ID, { error: 'must be countries/<ISO 3166-1 alpha-2 in lower case>' });

export const SUB_CRITERION_KINDS = ['scored-candidate', 'orientation', 'fact-only'] as const;
export const FACT_SPEEDS = ['full', 'bulk'] as const;
export const SCOPE_AXES = ['livelihood', 'passport', 'destination', 'partnership', 'route'] as const;
export type ScopeAxis = (typeof SCOPE_AXES)[number];
export const LIVELIHOOD_KEYS = ['all', 'employed', 'remote', 'self-employed', 'savings-pension'] as const;
export const PARTNERSHIP_KEYS = ['all', 'married', 'registered', 'unmarried', 'same-sex'] as const;
/** A passport key: `all`, `EU-EEA-CH` (any EU, EEA or Swiss passport) or an ISO alpha-2 code. */
export const PASSPORT_KEY = /^(?:all|EU-EEA-CH|[A-Z]{2})$/;
/** A destination key: `all`, `schengen` or an ISO alpha-2 code. */
export const DESTINATION_KEY = /^(?:all|schengen|[A-Z]{2})$/;

export const FACT_STATUSES = ['found', 'none_in_law', 'not_found', 'not_applicable'] as const;
export const PENDING_STAGES = ['drafted', 'in-parliament', 'enacted', 'announced', 'signed'] as const;
export const SUBNATIONAL_BASES = ['read', 'derived', 'complete-list'] as const;

export const COUNTRY_EVENT_KINDS = [
  'rule-change',
  'restriction',
  'capital-control',
  'freeze',
  'currency',
  'bank-failure',
  'expropriation',
  'default',
  'listing',
  'state-control',
  'state-rescue',
] as const;
export const COUNTRY_EVENT_SUBJECTS = [
  'residents',
  'depositors',
  'holders',
  'providers',
  'currency',
  'state',
] as const;

/** A shared-record citation inlined at export (`eu/<fact id>`). */
const SHARED_REF = /^eu\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** BCP 47 language tag, as far as the files need it (`en`, `de`, `pt-BR`). */
export const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
/** An ISO 639 language code (two letters where ISO 639-1 has one, else three): no region or script. */
export const LANGUAGE_CODE = /^[a-z]{2,3}$/;

/**
 * The types of a catalogue-declared field.
 *
 * Filter fields: values the platform's filters decide on, carried in a fact's `details` and required
 * on every found or none-in-law fact. `boolean`: true or false. `languages`: a non-empty list of
 * `{ code, regional? }`, each code once.
 *
 * Chart fields (desk prompt of 2026-12-02): the typed value a chart draws, carried in a fact's
 * `fields`, never required (a value the summary does not state stays untyped). `number`: one number
 * with a period and what it covers. `category`: one code of the catalogue's ordered answer list.
 * `amount`: an amount in the source's currency, never converted. `series`: year to number, at most
 * ten years. `steps`: rising thresholds with a label or rate each (a rule bar).
 */
export const FILTER_FIELD_TYPES = ['boolean', 'languages'] as const;
export const CHART_FIELD_TYPES = ['number', 'category', 'amount', 'series', 'steps'] as const;
export const FIELD_TYPES = [...FILTER_FIELD_TYPES, ...CHART_FIELD_TYPES] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export type FilterFieldType = (typeof FILTER_FIELD_TYPES)[number];
export type ChartFieldType = (typeof CHART_FIELD_TYPES)[number];
/** The unit tokens of number, series and steps fields; the reader sees `unit_words`, never the token. */
export const FIELD_UNITS = ['percent', 'years', 'months', 'index', 'points', 'per-100k', 'per-1000', 'per-100', 'ug-m3', 'usd', 'count', 'entries'] as const;
export const STEP_UNITS = ['months', 'years', 'currency', 'date'] as const;
/** What a number covers when strips compare it: the whole country, the federal part only, or a range inside it. */
export const COVERAGES = ['national', 'federal-only', 'range'] as const;
/**
 * The chart forms (desk prompt of 2026-12-02; mock-ups wave 10): `strip` (position strip), `count`
 * (count row), `history` (history line), `recorded` (amounts as recorded), `rule` (rule bar), `stage`
 * (stage track), `tally` (a register's count, shown and never compared), `none` (the fact stays text).
 */
export const CHART_FORMS = ['strip', 'count', 'history', 'recorded', 'rule', 'stage', 'tally', 'none'] as const;
/** Which field types each form draws. */
export const FORM_FIELD_TYPES: Readonly<Record<Exclude<(typeof CHART_FORMS)[number], 'none'>, readonly FieldType[]>> = {
  strip: ['number'],
  count: ['category', 'boolean'],
  history: ['series'],
  recorded: ['amount'],
  rule: ['steps'],
  stage: ['category'],
  tally: ['number'],
};
const snakeKey = z.string().regex(/^[a-z]+(?:_[a-z]+)*$/, { error: 'must be snake_case' });

/** Plain JSON data (string, number, boolean, null, list, map): a fact's recorded value. */
const isJson = (value: unknown): boolean =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value)) ||
  (Array.isArray(value) && value.every(isJson)) ||
  (typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.values(value as Record<string, unknown>).every(isJson));
const jsonValueSchema = z
  .unknown()
  .refine(isJson, { error: 'must be plain data (text, number, true/false, list or map)' })
  .meta({ description: 'Plain data: text, number, boolean, null, list or map.' });

/** One language of a `languages` field. `regional`: only in part of the country. */
export const fieldLanguageSchema = z.strictObject({
  code: z.string().regex(LANGUAGE_CODE, { error: 'must be an ISO 639 code (two or three lower-case letters)' }),
  regional: z.literal(true).optional(),
});

const finite = z.number().refine(Number.isFinite, { error: 'must be a finite number' });
/** The year or date a typed value holds for (`2026`, `'2025'`, `'2026-11-26'`). */
const periodSchema = z.union([z.int().min(1900).max(2100), partialDateSchema]);
const scopeKeyRef = z.string().regex(/^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/, { error: 'must be a scope key' });
const currencyCode = z.string().regex(/^[A-Z]{3}$/, { error: 'must be an ISO 4217 code' });

export const numberValueSchema = z
  .strictObject({
    value: finite.optional(),
    period: periodSchema,
    coverage: z.enum(COVERAGES),
    /** coverage range only: the lowest and highest value inside the country. */
    low: finite.optional(),
    high: finite.optional(),
    /** For a scoped fact: the key whose value this is (`all`, `employed`). */
    scope_key: scopeKeyRef.optional(),
    note: textSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.coverage === 'range') {
      if (v.value !== undefined) ctx.addIssue({ code: 'custom', message: 'coverage range has low and high, no value', path: ['value'] });
      if (v.low === undefined || v.high === undefined) ctx.addIssue({ code: 'custom', message: 'coverage range needs low and high', path: ['low'] });
      else if (v.low > v.high) ctx.addIssue({ code: 'custom', message: 'low above high', path: ['low'] });
    } else {
      if (v.value === undefined) ctx.addIssue({ code: 'custom', message: 'required (or coverage range with low and high)', path: ['value'] });
      if (v.low !== undefined || v.high !== undefined) ctx.addIssue({ code: 'custom', message: 'low and high only with coverage range', path: ['low'] });
    }
  });
export const amountValueSchema = z.strictObject({
  amount: finite,
  currency: currencyCode,
  per: textSchema.optional(),
  period: periodSchema.optional(),
  scope_key: scopeKeyRef.optional(),
  note: textSchema.optional(),
});
export const seriesValueSchema = z.strictObject({
  series: z
    .record(z.string().regex(/^\d{4}$/, { error: 'must be a year' }), finite.nullable())
    .refine((s) => Object.keys(s).length >= 1 && Object.keys(s).length <= 10, { error: 'one to ten years' }),
  note: textSchema.optional(),
});
const stepSchema = z.strictObject({
  from: z.union([finite, partialDateSchema]),
  to: z.union([finite, partialDateSchema]).optional(),
  rate: finite.optional(),
  rate_from: finite.optional(),
  rate_to: finite.optional(),
  label: textSchema.optional(),
  note: textSchema.optional(),
});
export const stepsValueSchema = z.strictObject({
  steps: z.array(stepSchema).min(1),
  currency: currencyCode.optional(),
  period: periodSchema.optional(),
  scope_key: scopeKeyRef.optional(),
  note: textSchema.optional(),
});

const fieldValueSchemas = {
  boolean: z.boolean(),
  languages: z
    .array(fieldLanguageSchema)
    .min(1)
    .refine((list) => new Set(list.map((entry) => entry.code)).size === list.length, { error: 'each code once' }),
  number: numberValueSchema,
  category: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'must be an answer code' }),
  amount: amountValueSchema,
  series: seriesValueSchema,
  steps: stepsValueSchema,
} as const satisfies Record<FieldType, z.ZodType>;

const issueText = (issue: { path: readonly PropertyKey[]; message: string }) =>
  issue.path.length > 0 ? `${issue.path.map(String).join('.')}: ${issue.message}` : issue.message;

/** The problems of a field's value (empty: valid), as messages. A category's code is checked against its list by the caller. */
export function fieldValueIssues(type: FieldType, value: unknown): string[] {
  const result = fieldValueSchemas[type].safeParse(value);
  return result.success ? [] : result.error.issues.map(issueText);
}

const unitWords = textSchema.refine((text) => !/\b(?:GDP|PPP|CPI)\b/.test(text), {
  error: 'say the unit as a reader does: no bare GDP, PPP or CPI',
});
const answerSchema = z.strictObject({ code: kebabIdSchema, label: textSchema });

export const countryFieldSchema = z
  .discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('boolean'),
      /** What the field records, and what decides it. */
      description: textSchema,
      /** The words a count row shows for each value. */
      labels: z.strictObject({ true: textSchema, false: textSchema }).optional(),
    }),
    z.strictObject({ type: z.literal('languages'), description: textSchema }),
    z.strictObject({
      type: z.literal('number'),
      description: textSchema.optional(),
      unit: z.enum(FIELD_UNITS),
      unit_words: unitWords,
      decimals: z.int().min(0).max(4).optional(),
      /** A none-in-law fact: no value and the reason printed (`omit`), or a real 0 (`zero`). */
      none_in_law: z.enum(['omit', 'zero']).optional(),
    }),
    z.strictObject({
      type: z.literal('category'),
      description: textSchema.optional(),
      /** In the order the reader sees them: never ordered by size or by preference. */
      answers: z
        .array(answerSchema)
        .min(2)
        .refine((list) => new Set(list.map((a) => a.code)).size === list.length, { error: 'each code once' }),
      /** The code a none-in-law fact takes. */
      none_in_law: kebabIdSchema.optional(),
    }),
    z.strictObject({ type: z.literal('amount'), description: textSchema.optional(), per: textSchema.optional() }),
    z.strictObject({
      type: z.literal('series'),
      description: textSchema.optional(),
      unit: z.enum(FIELD_UNITS),
      unit_words: unitWords,
      decimals: z.int().min(0).max(4).optional(),
    }),
    z.strictObject({ type: z.literal('steps'), description: textSchema.optional(), unit: z.enum(STEP_UNITS), unit_words: unitWords }),
  ])
  .superRefine((field, ctx) => {
    if (field.type === 'category' && field.none_in_law !== undefined && !field.answers.some((a) => a.code === field.none_in_law)) {
      ctx.addIssue({ code: 'custom', message: `${field.none_in_law} is not one of the answers`, path: ['none_in_law'] });
    }
  });
export type CountryField = z.infer<typeof countryFieldSchema>;

/** Which chart a sub-criterion gets, and the field it draws first. */
export const countryChartSchema = z.strictObject({
  form: z.enum(CHART_FORMS),
  /** The field the card draws first; required unless the form is none. */
  field: snakeKey.optional(),
  /** The chart's title: the question a newcomer would ask, in plain words. */
  question: textSchema.optional(),
  /** The further fields the card shows under it. */
  more: uniqueList(snakeKey).min(1).optional(),
  /** For a sub-criterion in parts: the part whose fields the chart shows. */
  part: kebabIdSchema.optional(),
});

// ---------------------------------------------------------------------------------------------
// countries/catalogue.yaml

export const countrySubCriterionSchema = z
  .strictObject({
    id: kebabIdSchema,
    name: textSchema,
    /** What is recorded (the research prompt's "Record" column). */
    description: textSchema,
    kind: z.enum(SUB_CRITERION_KINDS),
    speed: z.enum(FACT_SPEEDS),
    /** A found fact needs `in_force_from` or `in_force_not_later_than` (law and tax facts). */
    dated: z.boolean().optional(),
    /** The axes a value may be keyed by, in nesting order. */
    scope: uniqueList(z.enum(SCOPE_AXES)).min(1).optional(),
    /** The route keys when `scope` names `route`. */
    route_keys: uniqueList(kebabIdSchema).min(1).optional(),
    /** The separate questions the sub-criterion holds; each is recorded as its own fact. */
    parts: uniqueList(kebabIdSchema).min(2).optional(),
    /**
     * Fields every found or none-in-law fact of the sub-criterion carries in `details`, typed, so
     * the platform decides on them without reading the summary or the value's prose.
     */
    fields: z.record(snakeKey, countryFieldSchema).optional(),
    /** Which chart the sub-criterion gets (desk prompt of 2026-12-02). */
    chart: countryChartSchema.optional(),
  })
  .superRefine((sub, ctx) => {
    const fields = sub.fields ?? {};
    if (sub.fields !== undefined && Object.keys(sub.fields).length === 0) {
      ctx.addIssue({ code: 'custom', message: 'declare at least one field, or leave fields out', path: ['fields'] });
    }
    if (sub.parts !== undefined) {
      for (const [name, field] of Object.entries(fields)) {
        if ((FILTER_FIELD_TYPES as readonly string[]).includes(field.type)) {
          ctx.addIssue({ code: 'custom', message: 'a filter field is declared on a sub-criterion without parts', path: ['fields', name] });
        }
      }
      if (sub.fields !== undefined && sub.chart?.part === undefined) {
        ctx.addIssue({ code: 'custom', message: 'chart fields of a sub-criterion in parts need chart.part', path: ['chart', 'part'] });
      }
    }
    const chart = sub.chart;
    if (chart !== undefined) {
      if (chart.form === 'none') {
        for (const key of ['field', 'question', 'more', 'part'] as const) {
          if (chart[key] !== undefined) ctx.addIssue({ code: 'custom', message: 'only with a form other than none', path: ['chart', key] });
        }
      } else {
        if (chart.field === undefined) ctx.addIssue({ code: 'custom', message: 'required with a form other than none', path: ['chart', 'field'] });
        if (chart.question === undefined) ctx.addIssue({ code: 'custom', message: 'required with a form other than none', path: ['chart', 'question'] });
        else if (!chart.question.trim().endsWith('?')) ctx.addIssue({ code: 'custom', message: 'must be a question', path: ['chart', 'question'] });
        for (const name of [chart.field, ...(chart.more ?? [])]) {
          if (name !== undefined && !(name in fields)) ctx.addIssue({ code: 'custom', message: `field ${name} is not declared`, path: ['chart'] });
        }
        const drawn = chart.field === undefined ? undefined : fields[chart.field];
        if (drawn !== undefined && !FORM_FIELD_TYPES[chart.form].includes(drawn.type)) {
          ctx.addIssue({ code: 'custom', message: `form ${chart.form} draws ${FORM_FIELD_TYPES[chart.form].join(' or ')}, not ${drawn.type}`, path: ['chart', 'field'] });
        }
        if (chart.part !== undefined && !(sub.parts ?? []).includes(chart.part)) {
          ctx.addIssue({ code: 'custom', message: `${chart.part} is not a part of the sub-criterion`, path: ['chart', 'part'] });
        }
        if (sub.parts !== undefined && chart.part === undefined) {
          ctx.addIssue({ code: 'custom', message: 'a sub-criterion in parts names the part its chart shows', path: ['chart', 'part'] });
        }
      }
    }
    const hasRoute = sub.scope?.includes('route') ?? false;
    if (hasRoute && sub.route_keys === undefined) {
      ctx.addIssue({ code: 'custom', message: 'required with scope route', path: ['route_keys'] });
    }
    if (!hasRoute && sub.route_keys !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'only with scope route', path: ['route_keys'] });
    }
    if (sub.dated === true && sub.speed === 'bulk') {
      ctx.addIssue({ code: 'custom', message: 'bulk values carry data_year, not an in-force date', path: ['dated'] });
    }
  });

export const countryCriterionSchema = z
  .strictObject({
    id: criterionIdSchema,
    name: textSchema,
    description: textSchema,
    /**
     * `platform`: the platform fetches this criterion's values; they never travel in a release and
     * rows record no fact for it (the criterion economy, founder decision of 2026-12-02).
     */
    values: z.literal('platform').optional(),
    sub_criteria: z.array(countrySubCriterionSchema).min(1),
  })
  .superRefine((criterion, ctx) => checkUniqueIds(criterion.sub_criteria, ctx, ['sub_criteria']));

/** The facts catalogue: no anchors, weights or direction (the committee's, second release). */
export const countryCatalogueSchema = z
  .strictObject({
    version: semverSchema,
    criteria: z.array(countryCriterionSchema).min(1),
  })
  .superRefine((catalogue, ctx) => checkUniqueIds(catalogue.criteria, ctx, ['criteria']))
  .meta({
    title: 'Country catalogue',
    description: 'The criteria and sub-criteria of the country comparison: facts only, no anchors or weights.',
  });

// ---------------------------------------------------------------------------------------------
// countries/<cc>/row.yaml

export const countryRowSchema = z
  .strictObject({
    id: countryIdSchema,
    name: textSchema,
    retired: z.boolean().default(false),
  })
  .meta({ title: 'Country row', description: 'One jurisdiction of the country comparison.' });

// ---------------------------------------------------------------------------------------------
// countries/<cc>/facts.yaml

const evidenceRefs = uniqueList(evidenceIdSchema);
const someEvidence = evidenceRefs.min(1, { error: 'must cite at least one evidence item' });
/** A component key of a fact: kebab or snake case, or a code (`AT`, `bna_s6`, `cash-access`). */
const componentKey = z
  .string()
  .regex(/^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/, { error: 'must be a component key (letters, digits, - or _)' });
/** A date, or a year or month where the day is not known (`'2016-06'`, `'1977'`; quoted in YAML). */
const factDate = partialDateSchema;
const dateOrMap = z.union([factDate, z.record(componentKey, factDate.nullable())]);

const subnationalEndSchema = z.strictObject({
  unit: textSchema,
  value: jsonValueSchema,
  evidence: evidenceRefs.optional(),
});

export const subnationalNoteSchema = z
  .strictObject({
    /** The kind of unit: Länder, cantons, states, autonomous communities. */
    units: textSchema,
    units_total: z.int().min(1),
    /** The unit codes read (ISO 3166-2 where one exists), or `all` with basis complete-list. */
    units_read: z.union([uniqueList(textSchema), z.literal('all')]),
    year: z.int().nullable(),
    basis: z.enum(SUBNATIONAL_BASES),
    /** What `low`, `high` and `values` measure. */
    measure: textSchema.optional(),
    low: subnationalEndSchema.nullable().optional(),
    high: subnationalEndSchema.nullable().optional(),
    values: z.array(subnationalEndSchema).optional(),
    note: textSchema.optional(),
    evidence: evidenceRefs.optional(),
  })
  .superRefine((note, ctx) => {
    if (note.units_read === 'all') {
      if (note.basis !== 'complete-list') {
        ctx.addIssue({ code: 'custom', message: 'all only with basis complete-list', path: ['units_read'] });
      }
      return;
    }
    if (note.basis === 'read' && note.units_read.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'basis read with no unit read', path: ['units_read'] });
    }
    if (note.units_read.length > note.units_total) {
      ctx.addIssue({ code: 'custom', message: 'more units read than units_total', path: ['units_read'] });
    }
  });

/** One structured note, or named notes (a fact whose components vary on different units). */
const subnationalSchema = z.union([subnationalNoteSchema, z.record(kebabIdSchema, subnationalNoteSchema)]);

export const pendingChangeSchema = z.strictObject({
  stage: z.enum(PENDING_STAGES),
  /** The day it takes effect; null when not set. */
  effective: dateSchema.nullable(),
  summary: textSchema,
  evidence: someEvidence,
  /** The proposed typed values, with the fact's field names (a bare number for a proposed number). */
  fields: z.record(snakeKey, jsonValueSchema).optional(),
});

export const countryFactSchema = z
  .strictObject({
    status: z.enum(FACT_STATUSES),
    /** What a reader sees; for not_found, what was not found. */
    summary: textSchema,
    /** not_applicable only: why it does not apply. */
    reason: textSchema.optional(),
    value: jsonValueSchema.optional(),
    /**
     * Further recorded components that are not keyed by the fact's scope (fees, processing times,
     * contributions, a note on how to read the value): component key → plain data.
     */
    details: z.record(componentKey, jsonValueSchema).optional(),
    /** The typed chart values the catalogue declares (desk prompt of 2026-12-02): field name → value. */
    fields: z.record(snakeKey, jsonValueSchema).optional(),
    /** The axes `value` is keyed by, in nesting order: a leading subset of the catalogue's scope. */
    scope: uniqueList(z.enum(SCOPE_AXES)).min(1).optional(),
    in_force_from: dateOrMap.optional(),
    /** The day of the version read, when the first day in force is not known. */
    in_force_not_later_than: dateSchema.optional(),
    applies_from: dateOrMap.optional(),
    /** Bulk values: the dataset's year, or one per component (one per index). */
    data_year: z
      .union([z.int().min(1900).max(2100), z.record(componentKey, z.int().min(1900).max(2100))])
      .optional(),
    pending: z.array(pendingChangeSchema).optional(),
    subnational: subnationalSchema.nullable().optional(),
    evidence: evidenceRefs.optional(),
    /** Shared-record facts whose text and evidence were inlined at export (`eu/<id>`). */
    shared_from: uniqueList(z.string().regex(SHARED_REF, { error: 'must be eu/<fact id>' }))
      .min(1)
      .optional(),
    /** Distinct source entries behind the fact; 0 for not_found. */
    independent_sources: z.int().min(0),
    checked_on: dateSchema,
  })
  .superRefine((fact, ctx) => {
    const issue = (message: string, path: string) => ctx.addIssue({ code: 'custom', message, path: [path] });
    if (fact.status === 'not_applicable' && fact.reason === undefined) issue('required with not_applicable', 'reason');
    if (fact.status !== 'not_applicable' && fact.reason !== undefined) issue('only with not_applicable', 'reason');
    if ((fact.status === 'found' || fact.status === 'none_in_law') && (fact.evidence ?? []).length === 0) {
      issue(`${fact.status} needs evidence`, 'evidence');
    }
    if (fact.status === 'not_found') {
      if (fact.value !== undefined && fact.value !== null) issue('a not_found fact has no value', 'value');
      if (fact.independent_sources !== 0) issue('0 for a not_found fact', 'independent_sources');
      if (fact.scope !== undefined) issue('a not_found fact has no value to scope', 'scope');
      if (fact.details !== undefined) issue('a not_found fact has no details', 'details');
    }
    if ((fact.status === 'not_found' || fact.status === 'not_applicable') && fact.fields !== undefined) {
      issue(`a ${fact.status} fact has no typed value`, 'fields');
    }
    if (fact.scope !== undefined && (typeof fact.value !== 'object' || fact.value === null || Array.isArray(fact.value))) {
      issue('scope needs a value keyed by its axes', 'value');
    }
    if (
      typeof fact.in_force_from === 'string' &&
      fact.in_force_not_later_than !== undefined &&
      fact.in_force_not_later_than < periodFirstDay(fact.in_force_from)
    ) {
      issue('must not be before in_force_from', 'in_force_not_later_than');
    }
    if (typeof fact.in_force_from === 'object' && fact.in_force_not_later_than === undefined) {
      for (const [part, date] of Object.entries(fact.in_force_from)) {
        if (date === null) {
          ctx.addIssue({
            code: 'custom',
            message: 'null only beside in_force_not_later_than',
            path: ['in_force_from', part],
          });
        }
      }
    }
  });

/** A sub-criterion recorded in parts: one fact per part, and the count across the parts. */
export const countryFactPartsSchema = z.strictObject({
  parts: z
    .record(kebabIdSchema, countryFactSchema)
    .refine((parts) => Object.keys(parts).length > 0, { error: 'must hold at least one part' }),
  /** What splits the sub-criterion into these parts (an acquisition date, a transition rule). */
  summary: textSchema.optional(),
  evidence: evidenceRefs.optional(),
  /** Distinct source entries cited across the parts. */
  independent_sources: z.int().min(0).optional(),
  checked_on: dateSchema.optional(),
});

const countryFactEntrySchema = z.union([countryFactSchema, countryFactPartsSchema]);
export type CountryFact = z.infer<typeof countryFactSchema>;
export type CountryFactParts = z.infer<typeof countryFactPartsSchema>;
export type CountryFactEntry = z.infer<typeof countryFactEntrySchema>;
export const isFactParts = (entry: CountryFactEntry): entry is CountryFactParts => 'parts' in entry;

export const countryProfileSchema = z.strictObject({
  official_name: textSchema,
  official_name_en: textSchema,
  iso_alpha2: jurisdictionSchema,
  /** What the tax jurisdiction covers, in a line. */
  tax_jurisdiction: textSchema,
  /** The row this jurisdiction belongs to (a territory's state); null when none. */
  parent: countryIdSchema.nullable(),
  currency: z.string().regex(CURRENCY, { error: 'must be an ISO 4217 code' }),
  official_languages: uniqueList(z.string().regex(LANGUAGE_TAG, { error: 'must be a language tag' })).min(1),
  /** Role → authority name: financial_supervisor, central_bank, tax_authority. */
  authorities: z.record(snakeKey, textSchema),
  /** Which levels below the nation make rules that the facts note. */
  subnational: textSchema.nullable(),
  evidence: someEvidence,
});

export const countryFactsFileSchema = z
  .strictObject({
    product_id: countryIdSchema,
    profile: countryProfileSchema,
    criteria: z.record(criterionIdSchema, z.record(kebabIdSchema, countryFactEntrySchema)),
  })
  .meta({
    title: 'Country facts',
    description:
      'The sourced, dated facts of one jurisdiction, one per sub-criterion (no scores, no search logs, no desk fields).',
  });
export type CountryFactsFile = z.infer<typeof countryFactsFileSchema>;

// ---------------------------------------------------------------------------------------------
// countries/<cc>/events.yaml

export const countryEventSchema = z
  .strictObject({
    id: z.string().regex(EVENT_ID, { error: 'must be evt-<slug>' }),
    kind: z.enum(COUNTRY_EVENT_KINDS),
    start: partialDateSchema,
    end: partialDateSchema.optional(),
    ongoing: z.literal(true, { error: 'only true (leave it out otherwise)' }).optional(),
    amount: z.int().min(0).optional(),
    currency: z.string().regex(CURRENCY, { error: 'must be an ISO 4217 code' }).optional(),
    amount_usd: z.int().min(0).optional(),
    amount_basis: z.enum(AMOUNT_BASES).optional(),
    subject: z.enum(COUNTRY_EVENT_SUBJECTS).optional(),
    summary: textSchema,
    evidence: someEvidence,
  })
  .superRefine((event, ctx) => {
    if (event.end !== undefined && periodLastDay(event.end) < periodFirstDay(event.start)) {
      ctx.addIssue({ code: 'custom', message: 'must not be before start', path: ['end'] });
    }
    if (event.end !== undefined && event.ongoing !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'not with an end', path: ['ongoing'] });
    }
    if ((event.amount === undefined) !== (event.currency === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'amount and currency go together',
        path: [event.amount === undefined ? 'amount' : 'currency'],
      });
    }
    const anyAmount = event.amount !== undefined || event.amount_usd !== undefined;
    if (anyAmount !== (event.amount_basis !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: anyAmount ? 'required with an amount' : 'only with amount or amount_usd',
        path: ['amount_basis'],
      });
    }
  });

export const countryEventCoverageSchema = z
  .strictObject({
    kinds: uniqueList(z.enum(COUNTRY_EVENT_KINDS)).min(1, { error: 'must name at least one kind' }),
    from: dateSchema,
    to: dateSchema,
  })
  .superRefine((entry, ctx) => {
    if (entry.to < entry.from) ctx.addIssue({ code: 'custom', message: 'must not be before from', path: ['to'] });
  });

export const countryEventsFileSchema = z
  .strictObject({
    product_id: countryIdSchema,
    /** Per kind, the period searched; a kind in no entry was not searched. */
    coverage: z.array(countryEventCoverageSchema).min(1),
    events: z.array(countryEventSchema),
  })
  .superRefine((file, ctx) => {
    checkUniqueIds(file.events, ctx, ['events']);
    const covered = new Map<string, { from: string; to: string }>();
    file.coverage.forEach((entry, index) => {
      entry.kinds.forEach((kind, k) => {
        const earlier = covered.get(kind);
        if (earlier === entry) return;
        if (earlier !== undefined) {
          ctx.addIssue({ code: 'custom', message: `kind ${kind} is covered twice`, path: ['coverage', index, 'kinds', k] });
        } else covered.set(kind, entry);
      });
    });
    file.events.forEach((event, index) => {
      const previous = file.events[index - 1];
      if (previous !== undefined && (previous.start > event.start || (previous.start === event.start && previous.id > event.id))) {
        ctx.addIssue({ code: 'custom', message: 'events must be sorted by start, then id', path: ['events', index] });
      }
      const period = covered.get(event.kind);
      if (period === undefined) {
        ctx.addIssue({ code: 'custom', message: `kind ${event.kind} is not in coverage`, path: ['events', index, 'kind'] });
      } else if (periodFirstDay(event.start) < period.from || periodFirstDay(event.start) > period.to) {
        ctx.addIssue({
          code: 'custom',
          message: `outside the coverage of ${event.kind} (${period.from} to ${period.to})`,
          path: ['events', index, 'start'],
        });
      }
    });
  })
  .meta({
    title: 'Country events',
    description: 'Dated events of one jurisdiction (what the state did to money and its holders) and the periods searched per kind.',
  });
export type CountryEventsFile = z.infer<typeof countryEventsFileSchema>;

// ---------------------------------------------------------------------------------------------
// The countries of a release (bundle `library.countries`)

export const countriesLibrarySchema = z.strictObject({
  catalogue: countryCatalogueSchema,
  /** Sorted by id. */
  rows: z.array(countryRowSchema),
  /** Sorted by product_id; one per row. */
  facts: z.array(countryFactsFileSchema),
  /** Sorted by product_id; one per row. */
  evidence: z.array(evidenceFileSchema),
  /** Sorted by product_id; optional per row. */
  events: z.array(countryEventsFileSchema).optional(),
});
export type CountriesLibrary = z.infer<typeof countriesLibrarySchema>;
export type CountryCatalogue = z.infer<typeof countryCatalogueSchema>;
export type CountryRow = z.infer<typeof countryRowSchema>;

// ---------------------------------------------------------------------------------------------
// Cross-file rules

export interface CountryIssue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

type Catalogue = z.infer<typeof countryCatalogueSchema>;
type SubCriterion = z.infer<typeof countrySubCriterionSchema>;

function scopeKeyOk(axis: ScopeAxis, key: string, sub: SubCriterion): boolean {
  switch (axis) {
    case 'livelihood':
      return (LIVELIHOOD_KEYS as readonly string[]).includes(key);
    case 'partnership':
      return (PARTNERSHIP_KEYS as readonly string[]).includes(key);
    case 'passport':
      return PASSPORT_KEY.test(key);
    case 'destination':
      return DESTINATION_KEY.test(key);
    case 'route':
      return key === 'all' || (sub.route_keys ?? []).includes(key);
  }
}

/** Every evidence id a fact cites (fact, pending items, sub-national notes). */
export function factEvidence(fact: CountryFact): string[] {
  const ids = [...(fact.evidence ?? [])];
  for (const item of fact.pending ?? []) ids.push(...item.evidence);
  const sn = fact.subnational;
  if (sn !== null && sn !== undefined) {
    const notes = 'units' in sn ? [sn as z.infer<typeof subnationalNoteSchema>] : Object.values(sn);
    for (const note of notes) {
      ids.push(...(note.evidence ?? []));
      for (const end of [note.low, note.high, ...(note.values ?? [])]) ids.push(...(end?.evidence ?? []));
    }
  }
  return ids;
}

/**
 * The rules across a row's files: the facts follow the catalogue (every sub-criterion, its parts,
 * its scope keys, dated law and tax facts, bulk years), cite evidence of the row, and count no more
 * independent sources than the distinct source entries they cite; events cite evidence of the row.
 * `sourceOf` gives an evidence item's source ids (undefined: unknown item).
 */
export function countryRowIssues(
  catalogue: Catalogue,
  facts: CountryFactsFile,
  sourceOf: (evidenceId: string) => readonly string[] | undefined,
  events?: CountryEventsFile,
): CountryIssue[] {
  const issues: CountryIssue[] = [];
  const cite = (ids: readonly string[], path: readonly PropertyKey[]) => {
    for (const id of ids) {
      if (sourceOf(id) === undefined) issues.push({ path, message: `unknown evidence id ${JSON.stringify(id)}` });
    }
  };
  const sourcesBehind = (ids: readonly string[]) => new Set(ids.flatMap((id) => sourceOf(id) ?? []));
  cite(facts.profile.evidence, ['profile', 'evidence']);

  const checkFact = (fact: CountryFact, sub: SubCriterion, path: readonly PropertyKey[]) => {
    const cited = factEvidence(fact);
    cite(cited, path);
    if (fact.status === 'found' && sub.dated === true && fact.in_force_from === undefined && fact.in_force_not_later_than === undefined) {
      issues.push({ path: [...path, 'in_force_from'], message: 'a law or tax fact needs in_force_from or in_force_not_later_than' });
    }
    if (fact.status === 'found' && sub.speed === 'bulk' && fact.data_year === undefined) {
      issues.push({ path: [...path, 'data_year'], message: 'a bulk value needs data_year' });
    }
    const declared = sub.fields ?? {};
    const chartValue = (name: string, value: unknown, at: readonly PropertyKey[], proposed: boolean) => {
      const field = declared[name];
      if (field === undefined || (FILTER_FIELD_TYPES as readonly string[]).includes(field.type)) {
        issues.push({ path: at, message: field === undefined ? `field ${name} is not declared for this sub-criterion` : `${name} is a filter field: it belongs in details` });
        return;
      }
      if (proposed && field.type === 'number' && typeof value === 'number') return;
      for (const message of fieldValueIssues(field.type, value)) issues.push({ path: at, message });
      if (field.type === 'category' && typeof value === 'string' && !field.answers.some((a) => a.code === value)) {
        issues.push({ path: at, message: `${JSON.stringify(value)} is not one of ${field.answers.map((a) => a.code).join(', ')}` });
      }
      if (field.type === 'category' && !proposed && fact.status === 'none_in_law' && field.none_in_law !== undefined && value !== field.none_in_law) {
        issues.push({ path: at, message: `a none-in-law fact takes ${field.none_in_law}` });
      }
      if (field.type === 'steps' && typeof value === 'object' && value !== null && Array.isArray((value as { steps?: unknown }).steps)) {
        const froms = ((value as { steps: { from?: unknown }[] }).steps).map((step) => step.from);
        const numeric = field.unit !== 'date';
        froms.forEach((from, i) => {
          if (numeric !== (typeof from === 'number')) issues.push({ path: [...at, 'steps', i, 'from'], message: numeric ? 'a number' : 'a date' });
          const prev = froms[i - 1];
          if (i > 0 && typeof from === typeof prev && (from as number | string) < (prev as number | string)) {
            issues.push({ path: [...at, 'steps', i, 'from'], message: 'steps must rise' });
          }
        });
        if (field.unit === 'currency' && (value as { currency?: unknown }).currency === undefined) {
          issues.push({ path: [...at, 'currency'], message: 'currency steps need a currency' });
        }
      }
    };
    for (const [name, value] of Object.entries(fact.fields ?? {})) chartValue(name, value, [...path, 'fields', name], false);
    (fact.pending ?? []).forEach((item, i) => {
      for (const [name, value] of Object.entries(item.fields ?? {})) chartValue(name, value, [...path, 'pending', i, 'fields', name], true);
    });
    const filters = Object.entries(declared).filter(([, field]) => (FILTER_FIELD_TYPES as readonly string[]).includes(field.type));
    if (filters.length > 0 && (fact.status === 'found' || fact.status === 'none_in_law')) {
      for (const [name, field] of filters) {
        const at = [...path, 'details', name];
        if (fact.details === undefined || !(name in fact.details)) {
          issues.push({ path: at, message: `required: the catalogue declares the ${field.type} field ${name}` });
          continue;
        }
        for (const message of fieldValueIssues(field.type, fact.details[name])) issues.push({ path: at, message });
      }
    }
    const distinct = sourcesBehind(cited).size;
    if (fact.independent_sources > distinct) {
      issues.push({
        path: [...path, 'independent_sources'],
        message: `${String(fact.independent_sources)} is more than the ${String(distinct)} source entries cited`,
      });
    }
    if (fact.scope !== undefined) {
      const declared = sub.scope ?? [];
      if (fact.scope.some((axis, i) => declared[i] !== axis)) {
        issues.push({ path: [...path, 'scope'], message: `must be a leading part of the catalogue's scope (${declared.join(', ') || 'none'})` });
        return;
      }
      const walk = (node: unknown, depth: number, at: readonly PropertyKey[]) => {
        if (depth === fact.scope!.length) return;
        const axis = fact.scope![depth] as ScopeAxis;
        if (typeof node !== 'object' || node === null || Array.isArray(node)) {
          issues.push({ path: at, message: `must be a map keyed by ${axis}` });
          return;
        }
        for (const [key, child] of Object.entries(node)) {
          if (!scopeKeyOk(axis, key, sub)) issues.push({ path: [...at, key], message: `unknown ${axis} key ${JSON.stringify(key)}` });
          else walk(child, depth + 1, [...at, key]);
        }
      };
      walk(fact.value, 0, [...path, 'value']);
    }
  };

  const recorded = new Set<string>();
  for (const [criterionId, subs] of Object.entries(facts.criteria)) {
    const criterion = catalogue.criteria.find((entry) => entry.id === criterionId);
    if (criterion === undefined) {
      issues.push({ path: ['criteria', criterionId], message: `criterion ${JSON.stringify(criterionId)} is not in the catalogue` });
      continue;
    }
    if (criterion.values === 'platform') {
      issues.push({ path: ['criteria', criterionId], message: 'the platform fetches this criterion: a release records no fact for it' });
      continue;
    }
    for (const [subId, entry] of Object.entries(subs)) {
      const path = ['criteria', criterionId, subId] as const;
      const sub = criterion.sub_criteria.find((s) => s.id === subId);
      if (sub === undefined) {
        issues.push({ path, message: `sub-criterion ${JSON.stringify(`${criterionId}.${subId}`)} is not in the catalogue` });
        continue;
      }
      recorded.add(`${criterionId}.${subId}`);
      if (!isFactParts(entry)) {
        if (sub.parts !== undefined) issues.push({ path, message: `must be recorded in parts (${sub.parts.join(', ')})` });
        checkFact(entry, sub, path);
        continue;
      }
      const names = Object.keys(entry.parts);
      if (sub.parts !== undefined) {
        for (const name of sub.parts) if (!names.includes(name)) issues.push({ path: [...path, 'parts'], message: `part ${name} missing` });
        for (const name of names) if (!sub.parts.includes(name)) issues.push({ path: [...path, 'parts', name], message: `unknown part ${JSON.stringify(name)}` });
      }
      const all: string[] = [...(entry.evidence ?? [])];
      cite(entry.evidence ?? [], [...path, 'evidence']);
      for (const [name, fact] of Object.entries(entry.parts)) {
        checkFact(fact, sub, [...path, 'parts', name]);
        if (fact.status !== 'not_found') all.push(...factEvidence(fact));
      }
      if (entry.independent_sources !== undefined && entry.independent_sources > sourcesBehind(all).size) {
        issues.push({
          path: [...path, 'independent_sources'],
          message: `${String(entry.independent_sources)} is more than the ${String(sourcesBehind(all).size)} source entries cited across the parts`,
        });
      }
    }
  }
  for (const criterion of catalogue.criteria) {
    if (criterion.values === 'platform') continue;
    for (const sub of criterion.sub_criteria) {
      if (!recorded.has(`${criterion.id}.${sub.id}`)) {
        issues.push({ path: ['criteria', criterion.id, sub.id], message: 'missing: every sub-criterion of the catalogue is recorded' });
      }
    }
  }
  if (events !== undefined) {
    events.events.forEach((event, index) => cite(event.evidence, ['events', index, 'evidence']));
  }
  return issues;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The countries of a release agree with themselves and with the library's sources: lists sorted,
 * one facts and one evidence file per row and nothing for a row the release does not carry, the
 * row rules of `countryRowIssues`, and every evidence source in the library.
 */
export function countriesIssues(countries: CountriesLibrary, sourceIds: ReadonlySet<string>): CountryIssue[] {
  const issues: CountryIssue[] = [];
  const sorted = (keys: readonly string[], at: string) =>
    keys.forEach((key, index) => {
      const previous = keys[index - 1];
      if (previous !== undefined && compareText(previous, key) >= 0) {
        issues.push({ path: [at, index], message: previous === key ? `duplicate ${JSON.stringify(key)}` : `must be sorted (${JSON.stringify(key)} after ${JSON.stringify(previous)})` });
      }
    });
  sorted(countries.rows.map((row) => row.id), 'rows');
  sorted(countries.facts.map((file) => file.product_id), 'facts');
  sorted(countries.evidence.map((file) => file.product_id), 'evidence');
  sorted((countries.events ?? []).map((file) => file.product_id), 'events');
  const rows = new Set(countries.rows.map((row) => row.id));
  const facts = new Map(countries.facts.map((file) => [file.product_id, file]));
  const evidence = new Map(countries.evidence.map((file) => [file.product_id, file]));
  const events = new Map((countries.events ?? []).map((file) => [file.product_id, file]));
  for (const [key, list] of [['facts', countries.facts], ['evidence', countries.evidence], ['events', countries.events ?? []]] as const) {
    list.forEach((file, index) => {
      if (!rows.has(file.product_id)) {
        issues.push({ path: [key, index, 'product_id'], message: `${key} for a row the release does not carry (${file.product_id})` });
      }
    });
  }
  countries.evidence.forEach((file, index) =>
    file.items.forEach((item, i) =>
      item.sources.forEach((source, s) => {
        if (!sourceIds.has(source)) issues.push({ path: ['evidence', index, 'items', i, 'sources', s], message: `unknown source ${JSON.stringify(source)}` });
      }),
    ),
  );
  countries.rows.forEach((row, index) => {
    const file = facts.get(row.id);
    const items = evidence.get(row.id);
    if (file === undefined || items === undefined) {
      issues.push({ path: ['rows', index], message: `${row.id} needs its facts and evidence` });
      return;
    }
    const byId = new Map(items.items.map((item) => [item.id, item.sources]));
    const at = countries.facts.indexOf(file);
    for (const issue of countryRowIssues(countries.catalogue, file, (id) => byId.get(id), events.get(row.id))) {
      const head = issue.path[0] === 'events' ? ['events', (countries.events ?? []).indexOf(events.get(row.id)!)] : ['facts', at];
      const rest = issue.path;
      issues.push({ path: [...head, ...rest], message: issue.message });
    }
  });
  return issues;
}
