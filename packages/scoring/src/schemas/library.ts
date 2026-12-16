import { z } from 'zod';
import { TRANSLATION_STATES } from './translations.ts';
import {
  httpUrlSchema,
  kebabIdSchema,
  seriesIdSchema,
  sourceIdSchema,
  textSchema,
  uniqueList,
} from './ids.ts';

/*
 * The reference's library: the sources a rating cites (evidence, changes). The glossary, incidents,
 * the money matrix and the institutions and market symbol registers are content and live in the
 * editorial repository with their schemas in the platform (ADR-161 and ADR-162 of the platform).
 */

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

/**
 * A register's name as the reader sees it in English, German and Spanish: a plain noun phrase
 * with no leading article, on one line ("ESMA interim MiCA register"). The platform shows it as
 * a label before the date of a register check ("ESMA interim MiCA register: no entry on 16 Dec
 * 2026") and falls back to the source's title where a source has none. The research desk writes
 * the names; the founder approves them (`state`), and only approved names reach readers.
 */
const registerNameTextSchema = textSchema
  .check(z.regex(/^[^\n]{1,100}$/, { error: 'must be one line of at most 100 characters' }))
  .refine(
    (text) => !/^(the|a|an|der|die|das|dem|den|des|ein|eine|el|la|los|las|lo|un|una)\s/i.test(text),
    { error: 'must start without an article: the name is a label, not part of a sentence' },
  )
  .refine((text) => !/[.:;,]$/.test(text), { error: 'must not end with punctuation' });

export const registerNameSchema = z.strictObject({
  en: registerNameTextSchema,
  de: registerNameTextSchema,
  es: registerNameTextSchema,
  state: z.enum(TRANSLATION_STATES),
});

export type RegisterName = z.infer<typeof registerNameSchema>;

/** sources/<source-id>.yaml (architecture §9.1). */
export const sourceSchema = z
  .strictObject({
    id: sourceIdSchema,
    publisher: textSchema,
    /** The publisher's shorthand a chart shows as its credit (ADR-203 of the platform). */
    short_name: z.string().regex(/^[A-Z][A-Z0-9]{1,11}$/).optional(),
    title: textSchema,
    url: httpUrlSchema,
    /**
     * The English-language page of the same document, when `url` is in another language: the
     * same publisher and the same text, in English (as the editorial library's `url_en`). Absent
     * when `url` is in English or the publisher has no English page.
     */
    url_en: httpUrlSchema.optional(),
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
    /**
     * The publisher's stance, for an index or a ranking (ADR-187 of the platform): who publishes
     * it, how it is built, what it leans towards. Shown beside the value.
     */
    stance: textSchema.optional(),
    /**
     * Only on a register the research desk checks entries in (a regulator's list of authorised
     * firms): the register's name in en, de and es, see `registerNameSchema`.
     */
    register_name: registerNameSchema.optional(),
  })
  .meta({ title: 'Source', description: 'A source register entry.' });

export type Source = z.infer<typeof sourceSchema>;
