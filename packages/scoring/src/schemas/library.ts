import { z } from 'zod';
import {
  checkUniqueIds,
  contentIdSchema,
  dateSchema,
  httpUrlSchema,
  INCIDENT_ID,
  incidentIdSchema,
  institutionIdSchema,
  jurisdictionSchema,
  kebabIdSchema,
  regionSchema,
  seriesIdSchema,
  sourceIdSchema,
  termIdSchema,
  textSchema,
  uniqueList,
} from './ids.ts';

/** How one glossary term relates to another. */
export const TERM_RELATIONS = ['related', 'broader', 'narrower', 'contrast'] as const;

/** glossary/terms/<term-id>.yaml */
export const glossaryTermSchema = z
  .strictObject({
    id: termIdSchema,
    /** The English display form, e.g. "Money supply (M1, M2, M3)". */
    term: textSchema,
    /** The canonical English definition: short, neutral, no sales intent. */
    definition: textSchema,
    /** Glossary section, kebab-case (e.g. money-and-macro, ownership-and-custody). */
    category: kebabIdSchema,
    relations: z
      .array(z.strictObject({ type: z.enum(TERM_RELATIONS), term: termIdSchema }))
      .default([]),
    /** Confusions the term resolves ("coin versus token"). */
    confusions: z
      .array(z.strictObject({ term: termIdSchema, explanation: textSchema }))
      .default([]),
    /** The explainer that treats the term in depth, e.g. explainer/seed-phrase. */
    explainer: contentIdSchema.optional(),
  })
  .superRefine((entry, ctx) => {
    const others = [
      ...entry.relations.map((relation, i) => ['relations', i, relation.term] as const),
      ...entry.confusions.map((confusion, i) => ['confusions', i, confusion.term] as const),
    ];
    for (const [list, index, term] of others) {
      if (term === entry.id) {
        ctx.addIssue({
          code: 'custom',
          message: 'a term cannot refer to itself',
          path: [list, index, 'term'],
        });
      }
    }
  })
  .meta({ title: 'Glossary term', description: 'One glossary registry entry (EN canonical).' });

export const SOURCE_CADENCES = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'annually',
  'on_publication',
  'on_change',
  'one_off',
] as const;

/** sources/<source-id>.yaml (architecture §9.1). */
export const sourceSchema = z
  .strictObject({
    id: sourceIdSchema,
    publisher: textSchema,
    title: textSchema,
    url: httpUrlSchema,
    /** The publisher's dataset code, when the source is a data series. */
    dataset_code: textSchema.optional(),
    /** Series drawn from this source. */
    series: uniqueList(seriesIdSchema).optional(),
    /** Licence as published (SPDX id where one exists). */
    licence: textSchema,
    /** Whether exports, the API and embeds may pass the data on. */
    redistributable: z.boolean(),
    /** Attribution text required by the licence; null when none is required. */
    attribution: textSchema.nullable(),
    cadence: z.enum(SOURCE_CADENCES),
    /** Responsible person or role. */
    owner: textSchema,
    /** Ingestion adapter name, when the platform retrieves the source automatically. */
    adapter: kebabIdSchema.optional(),
    /** Editorial note: open licence questions, series scope, retrieval caveats. */
    note: textSchema.optional(),
  })
  .meta({ title: 'Source', description: 'A source register entry.' });

/** Kinds of sovereignty incident (concept §11). */
export const INCIDENT_KINDS = [
  'freeze',
  'devaluation',
  'restriction',
  'abolition',
  'loss',
] as const;

/** incidents/<incident-id>.yaml */
export const incidentSchema = z
  .strictObject({
    id: incidentIdSchema,
    title: textSchema,
    /** The day the incident began. */
    date: dateSchema,
    /** The day it ended; null while ongoing or open-ended. */
    end_date: dateSchema.nullable().default(null),
    /** Affected jurisdictions; empty for incidents without a territory (e.g. address blacklists). */
    jurisdictions: uniqueList(jurisdictionSchema),
    kinds: uniqueList(z.enum(INCIDENT_KINDS)).min(1),
    /** What happened. */
    summary: textSchema,
    /** Who was affected. */
    affected: textSchema,
    /** Forms of money affected and not affected (kebab ids, e.g. bank-deposits, cash). */
    money_affected: uniqueList(kebabIdSchema).min(1),
    money_not_affected: uniqueList(kebabIdSchema).default([]),
    sources: uniqueList(sourceIdSchema).min(1, { error: 'must cite at least one source' }),
  })
  .superRefine((incident, ctx) => {
    const match = INCIDENT_ID.exec(incident.id);
    if (!match) return;
    const [, year, country] = match;
    if (year !== incident.date.slice(0, 4)) {
      ctx.addIssue({
        code: 'custom',
        message: `the year in the id must match date (${incident.date.slice(0, 4)})`,
        path: ['id'],
      });
    }
    const countries = incident.jurisdictions.map((code) => code.toLowerCase());
    const valid = country === 'xx' ? countries.length !== 1 : countries.includes(country ?? '');
    if (!valid) {
      ctx.addIssue({
        code: 'custom',
        message:
          'the country in the id must be one of the jurisdictions (xx only when there is none or several)',
        path: ['id'],
      });
    }
    if (incident.end_date !== null && incident.end_date < incident.date) {
      ctx.addIssue({ code: 'custom', message: 'must not be before date', path: ['end_date'] });
    }
    const affected = new Set(incident.money_affected);
    incident.money_not_affected.forEach((form, index) => {
      if (affected.has(form)) {
        ctx.addIssue({
          code: 'custom',
          message: `${JSON.stringify(form)} is listed as affected and as not affected`,
          path: ['money_not_affected', index],
        });
      }
    });
  })
  .meta({ title: 'Incident', description: 'A sovereignty incidents database entry.' });

/** Who holds the money, the matrix's second axis (curriculum §10.9 (a)). */
export const HOLDING_ARRANGEMENTS = [
  /** A bearer instrument, or a key the holder controls. */
  'held-by-you',
  /** A bank, an e-money institution or a licensed crypto provider holds it for the holder. */
  'regulated-intermediary',
  /** A custodian outside financial supervision holds it. */
  'unregulated-custodian',
] as const;

/** `*`: the cell or row variant for every jurisdiction without one of its own. */
export const ANY_JURISDICTION = '*';

/** Whether a form of money exists in a jurisdiction (the CBDC row states an absence, rule 4). */
export const ROW_VARIANT_STATUSES = ['present', 'absent', 'to_verify'] as const;

const matrixAxisSchema = z.strictObject({ id: kebabIdSchema, name: textSchema });

const sourced = <T extends { sources: readonly string[]; as_of: string | null }>(
  entry: T,
  ctx: z.RefinementCtx,
  what: string,
) => {
  if (entry.sources.length === 0) {
    ctx.addIssue({ code: 'custom', message: `${what} needs a source`, path: ['sources'] });
  }
  if (entry.as_of === null) {
    ctx.addIssue({ code: 'custom', message: `${what} needs a date`, path: ['as_of'] });
  }
};

/**
 * A row of the matrix: one form of money under one holding arrangement, only for combinations
 * that exist (a bitcoin under your own key, a bitcoin at a provider). `charts` are the dated
 * purchasing-power and denominator charts the row links to: what happened, not a cell value.
 */
export const matrixRowSchema = z.strictObject({
  id: kebabIdSchema,
  form: kebabIdSchema,
  arrangement: z.enum(HOLDING_ARRANGEMENTS),
  name: textSchema,
  charts: uniqueList(kebabIdSchema).default([]),
});

/**
 * A row in one jurisdiction: its local name (the digital euro, the digital pound), or the
 * statement that it does not exist there. An absence is a sourced, dated fact; `to_verify`
 * marks a claim the research has not confirmed yet (shown as "not yet sourced").
 */
export const matrixRowVariantSchema = z
  .strictObject({
    row: kebabIdSchema,
    jurisdiction: jurisdictionSchema,
    status: z.enum(ROW_VARIANT_STATUSES),
    name: textSchema.nullable().default(null),
    statement: textSchema.nullable().default(null),
    sources: uniqueList(sourceIdSchema).default([]),
    as_of: dateSchema.nullable().default(null),
  })
  .superRefine((variant, ctx) => {
    if (variant.status === 'absent') {
      if (variant.statement === null) {
        ctx.addIssue({
          code: 'custom',
          message: 'an absence states what is missing',
          path: ['statement'],
        });
      }
      sourced(variant, ctx, 'an absence');
    }
    if (variant.status === 'present' && variant.name === null) {
      ctx.addIssue({ code: 'custom', message: 'a present row needs its name', path: ['name'] });
    }
  });

/**
 * One cell of the "Money in everyday life" matrix: a row against a property, for every
 * jurisdiction (`*`) or for one. `value` stays null until sourced; a value needs at least one
 * source and an as-of date.
 */
export const matrixCellSchema = z
  .strictObject({
    row: kebabIdSchema,
    property: kebabIdSchema,
    jurisdiction: z.union([z.literal(ANY_JURISDICTION), jurisdictionSchema]).default('*'),
    value: textSchema.nullable(),
    sources: uniqueList(sourceIdSchema).default([]),
    /** The date the value was last checked against its sources. */
    as_of: dateSchema.nullable().default(null),
  })
  .superRefine((cell, ctx) => {
    if (cell.value === null) return;
    sourced(cell, ctx, 'a value');
  })
  .meta({ title: 'Matrix cell', description: 'A value with its sources and date, or null.' });

/**
 * matrix/<id>.yaml (curriculum §10.9, ADR-106): rows (form × holding arrangement) against
 * properties, one cell for every row and property for all jurisdictions (`*`), plus cells and row
 * variants of their own where a jurisdiction differs.
 */
export const matrixSchema = z
  .strictObject({
    id: kebabIdSchema,
    title: textSchema,
    forms: z.array(matrixAxisSchema).min(1),
    rows: z.array(matrixRowSchema).min(1),
    properties: z.array(matrixAxisSchema).min(1),
    row_variants: z.array(matrixRowVariantSchema).default([]),
    cells: z.array(matrixCellSchema),
  })
  .superRefine((matrix, ctx) => {
    checkUniqueIds(matrix.forms, ctx, ['forms']);
    checkUniqueIds(matrix.rows, ctx, ['rows']);
    checkUniqueIds(matrix.properties, ctx, ['properties']);
    const forms = new Set(matrix.forms.map((form) => form.id));
    const rows = new Set(matrix.rows.map((row) => row.id));
    const properties = new Set(matrix.properties.map((property) => property.id));
    const used = new Set<string>();
    matrix.rows.forEach((row, index) => {
      if (!forms.has(row.form)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown form ${JSON.stringify(row.form)}`,
          path: ['rows', index, 'form'],
        });
      }
      const pair = `${row.form} × ${row.arrangement}`;
      if (used.has(pair)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate row ${pair}`,
          path: ['rows', index],
        });
      }
      used.add(pair);
    });
    for (const form of forms) {
      if (!matrix.rows.some((row) => row.form === form)) {
        ctx.addIssue({ code: 'custom', message: `form ${form} has no row`, path: ['forms'] });
      }
    }
    const variants = new Set<string>();
    matrix.row_variants.forEach((variant, index) => {
      if (!rows.has(variant.row)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown row ${JSON.stringify(variant.row)}`,
          path: ['row_variants', index, 'row'],
        });
      }
      const key = `${variant.row} @ ${variant.jurisdiction}`;
      if (variants.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate row variant ${key}`,
          path: ['row_variants', index],
        });
      }
      variants.add(key);
    });
    const seen = new Set<string>();
    matrix.cells.forEach((cell, index) => {
      if (!rows.has(cell.row)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown row ${JSON.stringify(cell.row)}`,
          path: ['cells', index, 'row'],
        });
      }
      if (!properties.has(cell.property)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown property ${JSON.stringify(cell.property)}`,
          path: ['cells', index, 'property'],
        });
      }
      const key = `${cell.row} × ${cell.property} @ ${cell.jurisdiction}`;
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', message: `duplicate cell ${key}`, path: ['cells', index] });
      }
      seen.add(key);
    });
    for (const row of rows) {
      for (const property of properties) {
        if (!seen.has(`${row} × ${property} @ ${ANY_JURISDICTION}`)) {
          ctx.addIssue({
            code: 'custom',
            message: `missing cell ${row} × ${property} for every jurisdiction (write value: null until sourced)`,
            path: ['cells'],
          });
        }
      }
    }
  })
  .meta({ title: 'Matrix', description: 'The "Money in everyday life" matrix.' });

/** What the register holds (curriculum §10.6 rule 3). */
export const INSTITUTION_KINDS = ['institution', 'law', 'standard'] as const;

/**
 * The tier of a law or institution (curriculum §10.6 rule 3, ADR-105):
 * - `global`: its decisions or standards move markets or shape rules beyond its jurisdiction;
 *   named in the core in every language;
 * - `regional_reference`: binding in one region and used elsewhere as a model, or with
 *   cross-border effect; a labelled comparative example in the core;
 * - `local`: matters to residents of one jurisdiction only; localisation layer only (a core
 *   lesson may name it only as a country's case).
 */
export const INSTITUTION_TIERS = ['global', 'regional_reference', 'local'] as const;

/** `first_classification` until the country editor confirmed the entry. */
export const INSTITUTION_STATUSES = ['first_classification', 'confirmed'] as const;

/** The launch jurisdictions every local item maps an equivalent for (rule 4). */
export const LAUNCH_JURISDICTIONS = ['US', 'GB', 'DE', 'AT', 'CH', 'ES'] as const;

/**
 * registers/institutions/<id>.yaml: a law, institution or standard that lessons name, with its
 * tier and who assigned it. Country editors assign tiers, the editor-in-chief decides disputes.
 */
export const institutionSchema = z
  .strictObject({
    id: institutionIdSchema,
    kind: z.enum(INSTITUTION_KINDS),
    name: textSchema,
    /** Where it applies: an ISO code, `EU`, `EA` or `INT`. */
    jurisdiction: regionSchema,
    tier: z.enum(INSTITUTION_TIERS),
    /** One line: why this tier (the test of rule 3). */
    reason: textSchema,
    status: z.enum(INSTITUTION_STATUSES),
    /** The role that assigned the tier (`country-editor-de`, `editor-in-chief`). */
    assigned_by: kebabIdSchema,
    assigned_at: dateSchema,
    /** A dispute about the tier, decided by the editor-in-chief. */
    dispute: z
      .strictObject({ decided_by: kebabIdSchema, decided_at: dateSchema, note: textSchema })
      .nullable()
      .default(null),
    /**
     * Its counterpart in each launch jurisdiction (rule 4): another entry's id, or `none` when
     * the jurisdiction has none (the absence is information). Missing: not researched yet.
     */
    equivalents: z
      .partialRecord(z.enum(LAUNCH_JURISDICTIONS), z.union([institutionIdSchema, z.literal('none')]))
      .default({}),
    sources: uniqueList(sourceIdSchema).default([]),
  })
  .superRefine((entry, ctx) => {
    if (entry.status === 'confirmed' && entry.sources.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'a confirmed entry needs a source',
        path: ['sources'],
      });
    }
    if (entry.tier !== 'local' && Object.keys(entry.equivalents).length > 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'only local entries map equivalents',
        path: ['equivalents'],
      });
    }
    if (Object.values(entry.equivalents).includes(entry.id)) {
      ctx.addIssue({
        code: 'custom',
        message: 'an entry is not its own equivalent',
        path: ['equivalents'],
      });
    }
  })
  .meta({
    title: 'Institution',
    description: 'A law, institution or standard with its tier (institutions register).',
  });

/** What a market symbol feeds (ADR-090, ADR-108). */
export const MARKET_SYMBOL_KINDS = [
  /** A daily close of an asset in a quote currency (data.market_quotes). */
  'asset_quote',
  /** A daily series of its own, stored raw-first like any series (data.series). */
  'series',
] as const;

/** How a venue adjusts its history (none for spot pairs and indices as the data provider serves them). */
export const MARKET_SYMBOL_ADJUSTMENTS = ['none', 'split_adjusted', 'continuous_contract'] as const;

/** A market-data symbol: `EXCHANGE:TICKER` (`CRYPTO:BTCUSD`, `KRAKEN:BTCEUR`, `EXAMPLE:GOLD`). */
const MARKET_SYMBOL = /^[A-Z0-9_]+:[A-Z0-9_.!]+$/;
/** A course code of the academy catalogue (`MKT 201`). */
const COURSE_CODE = /^[A-Z]{2,3} \d{3}$/;

/**
 * registers/market-symbols/<id>.yaml (curriculum §10.8, ADR-108): a market data symbol the daily
 * worker reads, registered like any series: what it is, which venue or index, which currency,
 * which timezone defines its daily close, how its history is adjusted, and which courses need it.
 * The pull dates are runtime facts and live in the platform, not here.
 */
export const marketSymbolSchema = z
  .strictObject({
    id: kebabIdSchema,
    symbol: z.string().regex(MARKET_SYMBOL, { error: 'EXCHANGE:TICKER in upper case' }),
    /** The exchange or index whose price this is: "price" on a chart always names its venue. */
    venue: textSchema,
    kind: z.enum(MARKET_SYMBOL_KINDS),
    /** `asset_quote`: the asset (data.assets id) and the symbol for its market cap and volume. */
    asset: kebabIdSchema.nullable().default(null),
    levels_symbol: z
      .string()
      .regex(MARKET_SYMBOL, { error: 'EXCHANGE:TICKER in upper case' })
      .nullable()
      .default(null),
    /** `series`: the series it feeds. */
    series: seriesIdSchema.nullable().default(null),
    /** ISO 4217 code of the quote currency. */
    quote_currency: z.string().regex(/^[A-Z]{3}$/, { error: 'an ISO 4217 code' }),
    /**
     * `series`: the unit of the values when it is not the quote currency (`index points`,
     * `percent`); absent: the quote currency (ADR-158). The platform's series catalogue derives the
     * series' unit from it, so a new series symbol needs no code change.
     */
    unit: textSchema.max(100, { error: 'at most 100 characters' }).optional(),
    /** IANA timezone whose day boundary closes the daily bar (`UTC`, `America/New_York`). */
    close_timezone: z.string().regex(/^(?:UTC|[A-Z][A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)$/, {
      error: 'an IANA timezone (UTC, Region/City)',
    }),
    adjustment: z.enum(MARKET_SYMBOL_ADJUSTMENTS),
    source: sourceIdSchema,
    /** Course codes that need the symbol (course research, curriculum §10.8). */
    courses: uniqueList(z.string().regex(COURSE_CODE, { error: 'a course code (MKT 201)' })).default(
      [],
    ),
    added_at: dateSchema,
    note: textSchema.nullable().default(null),
  })
  .superRefine((entry, ctx) => {
    if (entry.kind === 'asset_quote') {
      if (entry.asset === null) {
        ctx.addIssue({ code: 'custom', message: 'an asset quote names its asset', path: ['asset'] });
      }
      if (entry.series !== null) {
        ctx.addIssue({ code: 'custom', message: 'an asset quote feeds no series', path: ['series'] });
      }
      if (entry.unit !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'an asset quote is priced in its quote currency',
          path: ['unit'],
        });
      }
    } else {
      if (entry.series === null) {
        ctx.addIssue({ code: 'custom', message: 'a series symbol names its series', path: ['series'] });
      }
      if (entry.asset !== null || entry.levels_symbol !== null) {
        ctx.addIssue({
          code: 'custom',
          message: 'a series symbol has no asset or levels symbol',
          path: ['asset'],
        });
      }
    }
  })
  .meta({ title: 'Market symbol', description: 'A market data symbol of the daily worker.' });

export type GlossaryTerm = z.infer<typeof glossaryTermSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Incident = z.infer<typeof incidentSchema>;
export type MatrixCell = z.infer<typeof matrixCellSchema>;
export type MatrixRow = z.infer<typeof matrixRowSchema>;
export type MatrixRowVariant = z.infer<typeof matrixRowVariantSchema>;
export type Matrix = z.infer<typeof matrixSchema>;
export type Institution = z.infer<typeof institutionSchema>;
export type MarketSymbol = z.infer<typeof marketSymbolSchema>;
