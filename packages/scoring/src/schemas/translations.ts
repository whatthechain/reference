import { z } from 'zod';
import { categoryIdSchema, criterionIdSchema, semverSchema, textSchema } from './ids.ts';

/**
 * translations/<language>.yaml: the criterion names and descriptions of the method in one
 * other language (ADR-167 of the platform). They live beside the method versions, never inside
 * one: a translation changes no rating, so it needs no committee vote and no method tag. The
 * language's reviewer approves it in the pull request (`state: approved`); only approved texts
 * reach readers.
 *
 * `method_version` names the version the texts were translated from. A bundle carries each text
 * with the English it was made from (`source_text`), so a consumer sees when a newer method
 * version changed the English and the translation is stale.
 */

export const TRANSLATION_LANGUAGES = ['de', 'es'] as const;
export type TranslationLanguage = (typeof TRANSLATION_LANGUAGES)[number];

/** `draft` and `reviewed` are work in progress; `approved` is what readers see. */
export const TRANSLATION_STATES = ['draft', 'reviewed', 'approved'] as const;
export type TranslationState = (typeof TRANSLATION_STATES)[number];

/** The fields of a criterion a translation carries. */
export const CRITERION_TRANSLATION_FIELDS = ['name', 'description'] as const;
export type CriterionTranslationField = (typeof CRITERION_TRANSLATION_FIELDS)[number];

export const criterionTranslationSchema = z
  .strictObject({
    name: textSchema.optional(),
    description: textSchema.optional(),
    state: z.enum(TRANSLATION_STATES),
  })
  .superRefine((entry, ctx) => {
    if (entry.name === undefined && entry.description === undefined) {
      ctx.addIssue({ code: 'custom', message: 'a translation needs a name or a description' });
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
  .meta({
    title: 'Method translations',
    description: 'The criterion names and descriptions of the method in one other language.',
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
  /** The English of this field in the method version the text was translated from. */
  source_text: textSchema,
});

export type CriterionTranslation = z.infer<typeof criterionTranslationSchema>;
export type MethodTranslations = z.infer<typeof methodTranslationsSchema>;
export type BundleMethodTranslation = z.infer<typeof bundleMethodTranslationSchema>;
