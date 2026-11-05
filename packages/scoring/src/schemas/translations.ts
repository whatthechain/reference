import { z } from 'zod';
import { categoryIdSchema, criterionIdSchema, semverSchema, textSchema } from './ids.ts';

/**
 * translations/<language>.yaml: the criterion names and descriptions of the method in one
 * other language (ADR-167 of the platform), each criterion's short name, the one word that
 * titles it where space is short (a comparison row), and what a high value means on it
 * (`high_means`: every criterion runs from 0 to 100, higher is better for the reader). English
 * has a file too, for its short names and high_means only: the method owns the English names and
 * descriptions. They live beside the method versions, never inside
 * one: a translation changes no rating, so it needs no committee vote and no method tag. The
 * language's reviewer approves it in the pull request (`state: approved`); only approved texts
 * reach readers.
 *
 * `method_version` names the version the texts were translated from. A bundle carries each text
 * with the English it was made from (`source_text`), so a consumer sees when a newer method
 * version changed the English and the translation is stale.
 */

export const TRANSLATION_LANGUAGES = ['de', 'en', 'es'] as const;
export type TranslationLanguage = (typeof TRANSLATION_LANGUAGES)[number];

/** `draft` and `reviewed` are work in progress; `approved` is what readers see. */
export const TRANSLATION_STATES = ['draft', 'reviewed', 'approved'] as const;
export type TranslationState = (typeof TRANSLATION_STATES)[number];

/**
 * The fields of a criterion a translation carries. `short_name` shortens the criterion's name:
 * its English source is the name, so a renamed criterion makes every short name stale.
 * `high_means` says what a high value means for the reader, without the "Higher:" the platform
 * puts before it ("it costs you less: …"): its English source is the description, so a changed
 * description makes it stale.
 */
export const CRITERION_TRANSLATION_FIELDS = [
  'name',
  'description',
  'short_name',
  'high_means',
] as const;

/** One sentence after "Higher:", at most 200 characters, ending with a full stop. */
const highMeansSchema = textSchema
  .check(
    z.regex(/^[^\n]{1,199}\.$/, {
      error: 'must be one line of at most 200 characters ending with a full stop',
    }),
  )
  .refine((text) => !/^(higher|höher|ein höherer|más alto|un valor más alto)\b/i.test(text), {
    error: 'leave out "Higher": the platform puts it before the text',
  });

/** One word (hyphens allowed), at most 20 characters: it titles a criterion in one line. */
const shortNameSchema = textSchema.check(
  z.regex(/^\S{1,20}$/, { error: 'must be one word of at most 20 characters' }),
);
export type CriterionTranslationField = (typeof CRITERION_TRANSLATION_FIELDS)[number];

export const criterionTranslationSchema = z
  .strictObject({
    name: textSchema.optional(),
    description: textSchema.optional(),
    short_name: shortNameSchema.optional(),
    high_means: highMeansSchema.optional(),
    state: z.enum(TRANSLATION_STATES),
  })
  .superRefine((entry, ctx) => {
    if (
      entry.name === undefined &&
      entry.description === undefined &&
      entry.short_name === undefined &&
      entry.high_means === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'a translation needs a name, a description, a short name or high_means',
      });
    }
  });

export const methodTranslationsSchema = z
  .strictObject({
    language: z.enum(TRANSLATION_LANGUAGES),
    /** The method version the texts were translated from. */
    method_version: semverSchema,
    /** Catalogue id → criterion id → its translation. A criterion may be left out. */
    catalogues: z.record(categoryIdSchema, z.record(criterionIdSchema, criterionTranslationSchema)),
  })
  .superRefine((file, ctx) => {
    if (file.language !== 'en') return;
    for (const [category, criteria] of Object.entries(file.catalogues)) {
      for (const [criterion, entry] of Object.entries(criteria)) {
        for (const field of ['name', 'description'] as const) {
          if (entry[field] !== undefined) {
            ctx.addIssue({
              code: 'custom',
              message:
                'English carries short names and high_means only: the method owns the name and description',
              path: ['catalogues', category, criterion, field],
            });
          }
        }
      }
    }
  })
  .meta({
    title: 'Method translations',
    description:
      'The criterion names, descriptions, short names and high_means of the method in one language (English: short names and high_means only).',
  });

/**
 * One translated field in a bundle (`library.method_translations`), with the English it was
 * translated from. Sorted by language, category, criterion and field.
 */
export const bundleMethodTranslationSchema = z.strictObject({
  language: z.enum(TRANSLATION_LANGUAGES),
  category: categoryIdSchema,
  criterion: criterionIdSchema,
  field: z.enum(CRITERION_TRANSLATION_FIELDS),
  text: textSchema,
  state: z.enum(TRANSLATION_STATES),
  /**
   * The English of this field in the method version the text was translated from; for a short
   * name, the criterion's English name; for high_means, its English description.
   */
  source_text: textSchema,
});

export type CriterionTranslation = z.infer<typeof criterionTranslationSchema>;
export type MethodTranslations = z.infer<typeof methodTranslationsSchema>;
export type BundleMethodTranslation = z.infer<typeof bundleMethodTranslationSchema>;
