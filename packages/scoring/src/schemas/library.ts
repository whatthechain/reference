import { z } from 'zod';
import {
  checkUniqueIds,
  contentIdSchema,
  dateSchema,
  httpUrlSchema,
  INCIDENT_ID,
  incidentIdSchema,
  jurisdictionSchema,
  kebabIdSchema,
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

/**
 * One cell of the "Money in everyday life" matrix. `value` stays null until sourced; a value
 * needs at least one source and an as-of date.
 */
export const matrixCellSchema = z
  .strictObject({
    form: kebabIdSchema,
    property: kebabIdSchema,
    value: textSchema.nullable(),
    sources: uniqueList(sourceIdSchema).default([]),
    /** The date the value was last checked against its sources. */
    as_of: dateSchema.nullable().default(null),
  })
  .superRefine((cell, ctx) => {
    if (cell.value === null) return;
    if (cell.sources.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'a value needs a source', path: ['sources'] });
    }
    if (cell.as_of === null) {
      ctx.addIssue({ code: 'custom', message: 'a value needs a date', path: ['as_of'] });
    }
  })
  .meta({ title: 'Matrix cell', description: 'A value with its sources and date, or null.' });

const matrixAxisSchema = z.strictObject({ id: kebabIdSchema, name: textSchema });

/** matrix/<id>.yaml: forms of money (columns) × properties (rows), one cell for each pair. */
export const matrixSchema = z
  .strictObject({
    id: kebabIdSchema,
    title: textSchema,
    forms: z.array(matrixAxisSchema).min(1),
    properties: z.array(matrixAxisSchema).min(1),
    cells: z.array(matrixCellSchema),
  })
  .superRefine((matrix, ctx) => {
    checkUniqueIds(matrix.forms, ctx, ['forms']);
    checkUniqueIds(matrix.properties, ctx, ['properties']);
    const forms = new Set(matrix.forms.map((form) => form.id));
    const properties = new Set(matrix.properties.map((property) => property.id));
    const seen = new Set<string>();
    matrix.cells.forEach((cell, index) => {
      if (!forms.has(cell.form)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown form ${JSON.stringify(cell.form)}`,
          path: ['cells', index, 'form'],
        });
      }
      if (!properties.has(cell.property)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown property ${JSON.stringify(cell.property)}`,
          path: ['cells', index, 'property'],
        });
      }
      const key = `${cell.form} × ${cell.property}`;
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', message: `duplicate cell ${key}`, path: ['cells', index] });
      }
      seen.add(key);
    });
    for (const form of forms) {
      for (const property of properties) {
        if (!seen.has(`${form} × ${property}`)) {
          ctx.addIssue({
            code: 'custom',
            message: `missing cell ${form} × ${property} (write value: null until sourced)`,
            path: ['cells'],
          });
        }
      }
    }
  })
  .meta({ title: 'Matrix', description: 'The "Money in everyday life" matrix.' });

export type GlossaryTerm = z.infer<typeof glossaryTermSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Incident = z.infer<typeof incidentSchema>;
export type MatrixCell = z.infer<typeof matrixCellSchema>;
export type Matrix = z.infer<typeof matrixSchema>;
