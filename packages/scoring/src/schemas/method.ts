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

/** Criterion scores are integers 0..100 (architecture §8.1). */
export const CRITERION_SCALE = 100;

/**
 * An anchor: a score an assessor may give, and the facts that earn it (method 1.2.0). Anchors make
 * a score checkable: a second assessor reads the facts against the descriptions and arrives at the
 * same anchor.
 */
export const anchorSchema = z
  .strictObject({
    score: z.int().min(0).max(1_000_000),
    description: textSchema,
  })
  .meta({
    title: 'Anchor',
    description: 'A score an assessor may give and the facts that earn it.',
  });

/** Anchors run from 0 to the top of the scale in strictly ascending order. */
function checkAnchors(
  anchors: readonly { score: number }[],
  top: number,
  ctx: z.core.$RefinementCtx,
  path: readonly PropertyKey[],
): void {
  if (anchors[0]?.score !== 0) {
    ctx.addIssue({
      code: 'custom',
      message: 'the first anchor must be 0',
      path: [...path, 0, 'score'],
    });
  }
  if (anchors.at(-1)?.score !== top) {
    ctx.addIssue({
      code: 'custom',
      message: `the last anchor must be ${String(top)}, the top of the scale`,
      path: [...path, anchors.length - 1, 'score'],
    });
  }
  anchors.forEach((anchor, i) => {
    const previous = i > 0 ? anchors[i - 1] : undefined;
    if (previous !== undefined && anchor.score <= previous.score) {
      ctx.addIssue({
        code: 'custom',
        message: 'anchors must be in strictly ascending order of score',
        path: [...path, i, 'score'],
      });
    }
  });
}

/**
 * Sub-criteria refine a criterion on a finer internal integer scale (architecture §8.1). Up to
 * method 1.1.0 they only document how an assessor arrives at the criterion score. From 1.2.0 a
 * catalogue may set `aggregation: weighted_mean`: every sub-criterion then has a weight (summing to
 * 100) and anchors, and the criterion score is the weighted mean of the rated sub-scores, checked
 * by `toProductInput`. The scoring core still never reads sub-scores.
 */
export const subCriterionSchema = z.strictObject({
  id: kebabIdSchema,
  name: textSchema,
  description: textSchema,
  /** Share of the criterion score, 1..100; required with `aggregation`. */
  weight: z.int().min(1).max(100).optional(),
  /** The scores an assessor may give for this sub-criterion and the facts that earn each. */
  anchors: z.array(anchorSchema).min(2).optional(),
});

export const subCriteriaSchema = z
  .strictObject({
    /** Sub-scores are integers 0..scale. */
    scale: z.int().min(1).max(1_000_000),
    /** Absent: assessor judgement (method 1.0.0 and 1.1.0). */
    aggregation: z.literal('weighted_mean').optional(),
    /** With `aggregation`: the criterion is scored only when the rated sub-criteria carry at least this much weight. */
    min_rated_weight: z.int().min(1).max(100).optional(),
    items: z.array(subCriterionSchema).min(1),
  })
  .superRefine((value, ctx) => {
    checkUniqueIds(value.items, ctx, ['items']);
    value.items.forEach((item, i) => {
      if (item.anchors !== undefined)
        checkAnchors(item.anchors, value.scale, ctx, ['items', i, 'anchors']);
    });
    if (value.aggregation === undefined) {
      if (value.min_rated_weight !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'only with aggregation',
          path: ['min_rated_weight'],
        });
      }
      value.items.forEach((item, i) => {
        if (item.weight !== undefined) {
          ctx.addIssue({
            code: 'custom',
            message: 'only with aggregation',
            path: ['items', i, 'weight'],
          });
        }
      });
      return;
    }
    if (value.min_rated_weight === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'required with aggregation',
        path: ['min_rated_weight'],
      });
    }
    let sum = 0;
    value.items.forEach((item, i) => {
      if (item.weight === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'required with aggregation',
          path: ['items', i, 'weight'],
        });
      } else {
        sum += item.weight;
      }
      if (item.anchors === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'required with aggregation',
          path: ['items', i, 'anchors'],
        });
      }
    });
    if (sum !== 100) {
      ctx.addIssue({
        code: 'custom',
        message: `sub-criterion weights must sum to 100, not ${String(sum)}`,
        path: ['items'],
      });
    }
  });

export const criterionSchema = z
  .strictObject({
    id: criterionIdSchema,
    name: textSchema,
    description: textSchema,
    sub_criteria: subCriteriaSchema.optional(),
    /** Anchors for a criterion without sub-criteria, on the criterion scale 0..100. */
    anchors: z.array(anchorSchema).min(2).optional(),
  })
  .superRefine((criterion, ctx) => {
    if (criterion.anchors === undefined) return;
    if (criterion.sub_criteria !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'a criterion with sub-criteria carries its anchors on the sub-criteria',
        path: ['anchors'],
      });
      return;
    }
    checkAnchors(criterion.anchors, CRITERION_SCALE, ctx, ['anchors']);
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
    /**
     * Who stands behind a product of the category, for the wording around it: a `maker` builds it
     * (wallets), a `provider` runs it as a service (exchanges, brokers, on-ramps). A presentation
     * rule, not a scoring rule. Absent: neither fits (privacy assets) or the file predates the
     * field, and the platform says "maker or provider".
     */
    party: z.enum(['maker', 'provider']).optional().meta({
      description:
        'Who stands behind a product, for the wording: maker (builds it) or provider (runs it as a service). Absent: neither or unknown.',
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

export type Anchor = z.infer<typeof anchorSchema>;
export type SubCriterion = z.infer<typeof subCriterionSchema>;
export type SubCriteria = z.infer<typeof subCriteriaSchema>;
export type Criterion = z.infer<typeof criterionSchema>;
export type WeightsFile = z.infer<typeof weightsSchema>;
export type Category = z.infer<typeof categorySchema>;
export type Catalogue = z.infer<typeof catalogueSchema>;
export type MethodRules = z.infer<typeof methodRulesSchema>;
export type MethodVersion = z.infer<typeof methodVersionSchema>;
