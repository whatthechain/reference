import { z } from 'zod';
import {
  categoryIdSchema,
  checksumSchema,
  confidenceSchema,
  criterionIdSchema,
  PRODUCT_ID,
  productIdSchema,
  releaseTagSchema,
  scoreSchema,
  semverSchema,
  sourceIdSchema,
  textSchema,
  timestampSchema,
  uniqueList,
} from './ids.ts';
import { CHANGE_EVENT_TYPES } from './changes.ts';
import { methodRulesSchema, weightsSchema } from './method.ts';

const bundleProductSchema = z.strictObject({
  scores: z.record(criterionIdSchema, scoreSchema),
  /** Overall score under the default weighting; null when no weighted criterion has a score. */
  overall_default: scoreSchema,
  confidence: z.record(criterionIdSchema, confidenceSchema.nullable()).optional(),
  overall_confidence: confidenceSchema.nullable().optional(),
  retired: z.boolean().optional(),
});

const bundleCategorySchema = z.strictObject({
  default_weights: weightsSchema,
  /** Maximum per criterion over non-retired products with a score; null when there is none. */
  frontier: z.record(criterionIdSchema, scoreSchema),
  /** Products keyed by id; each id starts with the parent category key (checked below). */
  products: z.record(productIdSchema, bundleProductSchema),
});

const bundleChangeSchema = z.strictObject({
  product: productIdSchema,
  criterion: criterionIdSchema,
  old: scoreSchema,
  new: scoreSchema,
  reason: textSchema,
  sources: uniqueList(sourceIdSchema),
  /** Why the score changed, from the changes/*.yaml entry. */
  event_type: z.enum(CHANGE_EVENT_TYPES).optional(),
});

/** Relative, forward-slash path inside the repository (no `..`, no leading slash). */
const repoPathSchema = z.string().regex(/^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._\-/]+$/, {
  error: 'must be a relative repository path',
});

/** bundle.json (architecture, Appendix A): one signed release of the reference data. */
export const bundleSchema = z
  .strictObject({
    tag: releaseTagSchema,
    method_version: semverSchema,
    /** Version of @whatthechain/scoring that computed the numbers. */
    scoring_version: semverSchema,
    generated_at: timestampSchema,
    /** Data licence of the release. TODO(to be provided by the client): the open-data licence. */
    licence: textSchema,
    /** The method version's scoring rules, so a verifier can recompute without the method file. */
    rules: methodRulesSchema.optional(),
    categories: z.record(categoryIdSchema, bundleCategorySchema),
    changes: z.array(bundleChangeSchema).default([]),
    checksums: z.record(repoPathSchema, checksumSchema),
  })
  .superRefine((bundle, ctx) => {
    for (const [category, entry] of Object.entries(bundle.categories)) {
      for (const product of Object.keys(entry.products)) {
        if (PRODUCT_ID.exec(product)?.[1] !== category) {
          ctx.addIssue({
            code: 'custom',
            message: `product ${JSON.stringify(product)} is not in category ${JSON.stringify(category)}`,
            path: ['categories', category, 'products', product],
          });
        }
      }
    }
  })
  .meta({ title: 'Release bundle', description: 'bundle.json of a signed reference release.' });

export type BundleProduct = z.infer<typeof bundleProductSchema>;
export type BundleCategory = z.infer<typeof bundleCategorySchema>;
export type BundleChange = z.infer<typeof bundleChangeSchema>;
export type Bundle = z.infer<typeof bundleSchema>;
