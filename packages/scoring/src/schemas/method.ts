import { z } from 'zod';
import {
  categoryIdSchema,
  checkUniqueIds,
  criterionIdSchema,
  kebabIdSchema,
  semverSchema,
  textSchema,
  weightSchema,
} from './ids.ts';

/**
 * Sub-criteria refine a criterion on a finer internal integer scale (architecture §8.1). They are
 * documentation of how an assessor arrives at the criterion score; the published criterion score
 * stays the integer 0..100 in the assessment, and the core never reads sub-scores.
 */
export const subCriterionSchema = z.strictObject({
  id: kebabIdSchema,
  name: textSchema,
  description: textSchema,
});

export const subCriteriaSchema = z
  .strictObject({
    /** Sub-scores are integers 0..scale. */
    scale: z.int().min(1).max(1_000_000),
    items: z.array(subCriterionSchema).min(1),
  })
  .superRefine((value, ctx) => checkUniqueIds(value.items, ctx, ['items']));

export const criterionSchema = z
  .strictObject({
    id: criterionIdSchema,
    name: textSchema,
    description: textSchema,
    sub_criteria: subCriteriaSchema.optional(),
  })
  .meta({ title: 'Criterion', description: 'One criterion of a category catalogue.' });

/** A weighting: criterion id → non-negative integer. Normalised to 100 by the core. */
export const weightsSchema = z
  .record(criterionIdSchema, weightSchema)
  .meta({ title: 'Weights', description: 'Criterion id to non-negative integer weight.' });

export const categorySchema = z
  .strictObject({
    id: categoryIdSchema,
    name: textSchema,
    description: textSchema,
    /**
     * Information only (architecture risk 7, concept Q8): the category is rated and shown, but
     * never with an availability block, access routes or any commercial decoration. Absent means
     * false, so files and bundles written before the flag existed keep their meaning.
     */
    information_only: z.boolean().optional().meta({
      description:
        'Information only: rated and shown, but never with availability, access routes or commercial decorations. Absent means false.',
    }),
  })
  .meta({ title: 'Category', description: 'A product category (categories/<id>.yaml).' });

/**
 * The criteria catalogue of one category inside a method version: criteria in method order and
 * the default weighting. Default weights name every criterion (zero allowed) and sum to 100, so
 * the published default is already in canonical form.
 */
export const catalogueSchema = z
  .strictObject({
    criteria: z.array(criterionSchema).min(1),
    default_weights: weightsSchema,
  })
  .superRefine((catalogue, ctx) => {
    checkUniqueIds(catalogue.criteria, ctx, ['criteria']);
    const ids = new Set(catalogue.criteria.map((criterion) => criterion.id));
    let sum = 0;
    for (const [criterion, weight] of Object.entries(catalogue.default_weights)) {
      sum += weight;
      if (!ids.has(criterion)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown criterion ${JSON.stringify(criterion)}`,
          path: ['default_weights', criterion],
        });
      }
    }
    for (const criterion of ids) {
      if (!Object.hasOwn(catalogue.default_weights, criterion)) {
        ctx.addIssue({
          code: 'custom',
          message: `missing default weight for ${JSON.stringify(criterion)} (write 0 to exclude it)`,
          path: ['default_weights'],
        });
      }
    }
    if (sum !== 100) {
      ctx.addIssue({
        code: 'custom',
        message: `default weights must sum to 100, not ${String(sum)}`,
        path: ['default_weights'],
      });
    }
  });

/** Scoring rules (architecture §8.1); each is a closed enum so a new rule is a method change. */
export const methodRulesSchema = z.strictObject({
  rounding: z.literal('half_even'),
  tie_break: z.literal('product_id_ascii'),
  /** Products with a weighted `null`: ranked with a gap marker, or listed below as not fully rated. */
  null_policy: z.enum(['ranked_with_gap', 'not_fully_rated']),
  /** The lowest confidence label among criteria with weight > 0 and a score. */
  overall_confidence: z.literal('lowest_weighted'),
});

/**
 * A method version (method/versions/<semver>/): the rules and one criteria catalogue per category.
 * Categories that share a catalogue (hardware and mobile wallets) list the same criteria ids.
 */
export const methodVersionSchema = z
  .strictObject({
    version: semverSchema,
    rules: methodRulesSchema,
    catalogues: z
      .record(categoryIdSchema, catalogueSchema)
      .refine((catalogues) => Object.keys(catalogues).length > 0, {
        error: 'must define at least one category catalogue',
      }),
  })
  .meta({
    title: 'Method version',
    description: 'Scoring rules and the criteria catalogue per category of one method version.',
  });

export type SubCriterion = z.infer<typeof subCriterionSchema>;
export type Criterion = z.infer<typeof criterionSchema>;
export type WeightsFile = z.infer<typeof weightsSchema>;
export type Category = z.infer<typeof categorySchema>;
export type Catalogue = z.infer<typeof catalogueSchema>;
export type MethodRules = z.infer<typeof methodRulesSchema>;
export type MethodVersion = z.infer<typeof methodVersionSchema>;
