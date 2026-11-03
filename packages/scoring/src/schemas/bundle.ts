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
import { committeeDocumentSchema } from './committee.ts';
import { conflictEntrySchema } from './conflicts.ts';
import { sourceSchema } from './library.ts';
import {
  categorySchema,
  methodRulesSchema,
  methodVersionSchema,
  weightsSchema,
  type MethodVersion,
} from './method.ts';
import { assessmentSchema, evidenceFileSchema, productSchema } from './product.ts';
import { bundleMethodTranslationSchema } from './translations.ts';

const bundleProductSchema = z.strictObject({
  scores: z.record(criterionIdSchema, scoreSchema),
  /** Overall score under the default weighting; null when no weighted criterion has a score. */
  overall_default: scoreSchema,
  confidence: z.record(criterionIdSchema, confidenceSchema.nullable()).optional(),
  overall_confidence: confidenceSchema.nullable().optional(),
  retired: z.boolean().optional(),
  /** Criteria that do not apply (method 1.5.0, rule 8), in method order; absent when none. */
  not_applicable: uniqueList(criterionIdSchema).min(1).optional(),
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

/**
 * Relative, forward-slash path inside the repository (no `..`, no leading slash). `+` is allowed
 * for a method version file with semver build metadata (`method/1.5.0+fixture.yaml`).
 */
const repoPathSchema = z.string().regex(/^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._+\-/]+$/, {
  error: 'must be a relative repository path',
});

/** Code-unit order: the same in every runtime and locale. */
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The sort key of a bundled translation: language, category, criterion, field. */
const translationKey = (entry: {
  language: string;
  category: string;
  criterion: string;
  field: string;
}) => [entry.language, entry.category, entry.criterion, entry.field].join('\u0000');

/** Reports an entry whose key repeats or does not follow the previous one in code-unit order. */
function checkSortedKeys(
  keys: readonly string[],
  ctx: z.core.$RefinementCtx,
  path: readonly PropertyKey[],
  name: string,
): void {
  keys.forEach((key, index) => {
    const previous = keys[index - 1];
    if (previous !== undefined && compareText(previous, key) >= 0) {
      ctx.addIssue({
        code: 'custom',
        message:
          previous === key
            ? `duplicate ${name} ${JSON.stringify(key)}`
            : `must be sorted by ${name} (${JSON.stringify(key)} after ${JSON.stringify(previous)})`,
        path: [...path, index, name],
      });
    }
  });
}

/**
 * The parsed reference files behind the numbers, so that a consumer can load a release without the
 * repository: the active method version and every category, product, assessment (with rationale,
 * confidence and evidence ids), evidence file, source, conflict register entry and committee
 * document. Each list is sorted by id (evidence files and assessments by product_id, committee
 * documents by path).
 */
export const bundleLibrarySchema = z
  .strictObject({
    method: methodVersionSchema,
    categories: z.array(categorySchema),
    /** The products that are scored in this release (those with an assessment). */
    products: z.array(productSchema),
    assessments: z.array(assessmentSchema),
    evidence: z.array(evidenceFileSchema),
    sources: z.array(sourceSchema),
    /**
     * Legacy: bundles built before ADR-162 of the platform (2026-10-28) carried the glossary,
     * matrices, incidents and the institutions and market symbol registers. They are content now
     * and reach the platform from the editorial repository; these keys are accepted, not checked,
     * and ignored, so older bundles still parse. New bundles never carry them.
     */
    glossary: z.array(z.unknown()).optional(),
    matrices: z.array(z.unknown()).optional(),
    incidents: z.array(z.unknown()).optional(),
    institutions: z.array(z.unknown()).optional(),
    market_symbols: z.array(z.unknown()).optional(),
    /**
     * The conflict-of-interest register (registers/conflicts/**). Optional: bundles built before
     * the register existed have none.
     */
    conflicts: z.array(conflictEntrySchema).optional(),
    /**
     * Committee minutes and dispute decisions (committee/**), sorted by path. Optional: bundles
     * built before committee documents were carried have none.
     */
    committee: z.array(committeeDocumentSchema).optional(),
    /**
     * The criterion names and descriptions in other languages (translations/, ADR-167 of
     * the platform), one entry per field, sorted by language, category, criterion and field.
     * Optional: bundles built before translations existed have none.
     */
    method_translations: z.array(bundleMethodTranslationSchema).optional(),
  })
  .superRefine((library, ctx) => {
    const byId = (list: readonly { id: string }[]) => list.map((entry) => entry.id);
    const byProduct = (list: readonly { product_id: string }[]) =>
      list.map((entry) => entry.product_id);
    checkSortedKeys(byId(library.categories), ctx, ['categories'], 'id');
    checkSortedKeys(byId(library.products), ctx, ['products'], 'id');
    checkSortedKeys(byProduct(library.assessments), ctx, ['assessments'], 'product_id');
    checkSortedKeys(byProduct(library.evidence), ctx, ['evidence'], 'product_id');
    checkSortedKeys(byId(library.sources), ctx, ['sources'], 'id');
    checkSortedKeys(byId(library.conflicts ?? []), ctx, ['conflicts'], 'id');
    checkSortedKeys(
      (library.committee ?? []).map((doc) => doc.path),
      ctx,
      ['committee'],
      'path',
    );
    const translations = library.method_translations ?? [];
    translations.forEach((entry, index) => {
      const previous = translations[index - 1];
      const key = translationKey(entry);
      if (previous !== undefined && compareText(translationKey(previous), key) >= 0) {
        ctx.addIssue({
          code: 'custom',
          message:
            translationKey(previous) === key
              ? 'duplicate translation'
              : 'must be sorted by language, category, criterion and field',
          path: ['method_translations', index],
        });
      }
      const catalogue = Object.hasOwn(library.method.catalogues, entry.category)
        ? library.method.catalogues[entry.category]
        : undefined;
      if (!catalogue?.criteria.some((criterion) => criterion.id === entry.criterion)) {
        ctx.addIssue({
          code: 'custom',
          message: `criterion ${JSON.stringify(`${entry.category}/${entry.criterion}`)} is not in library.method`,
          path: ['method_translations', index, 'criterion'],
        });
      }
    });

    const products = new Set(byId(library.products));
    const evidenceIds = new Map(
      library.evidence.map((file) => [file.product_id, new Set(byId(file.items))]),
    );
    library.evidence.forEach((file, index) => {
      if (!products.has(file.product_id)) {
        ctx.addIssue({
          code: 'custom',
          message: `evidence for unknown product ${JSON.stringify(file.product_id)}`,
          path: ['evidence', index, 'product_id'],
        });
      }
    });
    library.assessments.forEach((assessment, index) => {
      if (!products.has(assessment.product_id)) {
        ctx.addIssue({
          code: 'custom',
          message: `assessment for unknown product ${JSON.stringify(assessment.product_id)}`,
          path: ['assessments', index, 'product_id'],
        });
      }
      if (assessment.method_version !== library.method.version) {
        ctx.addIssue({
          code: 'custom',
          message: `must be the method version of the release (${library.method.version})`,
          path: ['assessments', index, 'method_version'],
        });
      }
      const known = evidenceIds.get(assessment.product_id) ?? new Set<string>();
      for (const [criterion, value] of Object.entries(assessment.criteria)) {
        (value.evidence ?? []).forEach((id, i) => {
          if (!known.has(id)) {
            ctx.addIssue({
              code: 'custom',
              message: `unknown evidence id ${JSON.stringify(id)}`,
              path: ['assessments', index, 'criteria', criterion, 'evidence', i],
            });
          }
        });
      }
    });
  })
  .meta({ description: 'The parsed reference files of the release, each list sorted by id.' });

const sameRecord = (a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([key, value]) => Object.hasOwn(b, key) && b[key] === value);

type BundleShape = z.infer<typeof bundleShape>;

/** The library agrees with the numbers: same method, categories, products, scores, confidences. */
function checkLibrary(bundle: BundleShape, ctx: z.core.$RefinementCtx): void {
  const { library } = bundle;
  const method: MethodVersion = library.method;
  if (method.version !== bundle.method_version) {
    ctx.addIssue({
      code: 'custom',
      message: `must be the bundle's method_version (${bundle.method_version})`,
      path: ['library', 'method', 'version'],
    });
  }
  if (bundle.rules !== undefined && !sameRecord(bundle.rules, method.rules)) {
    ctx.addIssue({
      code: 'custom',
      message: "must be the method version's rules",
      path: ['rules'],
    });
  }
  const categories = new Set(library.categories.map((category) => category.id));
  const products = new Map(library.products.map((product) => [product.id, product]));
  const assessments = new Map(library.assessments.map((entry) => [entry.product_id, entry]));
  const bundled = new Set<string>();

  for (const [id, category] of Object.entries(bundle.categories)) {
    const at = ['categories', id] as const;
    if (!categories.has(id)) {
      ctx.addIssue({
        code: 'custom',
        message: `category ${JSON.stringify(id)} is not in library.categories`,
        path: [...at],
      });
    }
    const catalogue = Object.hasOwn(method.catalogues, id) ? method.catalogues[id] : undefined;
    if (catalogue === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `category ${JSON.stringify(id)} has no catalogue in library.method`,
        path: [...at],
      });
    } else if (!sameRecord(category.default_weights, catalogue.default_weights)) {
      ctx.addIssue({
        code: 'custom',
        message: "must be the method version's default weights",
        path: [...at, 'default_weights'],
      });
    }
    for (const [productId, entry] of Object.entries(category.products)) {
      bundled.add(productId);
      const path = [...at, 'products', productId];
      const product = products.get(productId);
      const assessment = assessments.get(productId);
      if (product === undefined || assessment === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `product ${JSON.stringify(productId)} needs its product and assessment in library`,
          path,
        });
        continue;
      }
      if ((entry.retired ?? false) !== product.retired) {
        ctx.addIssue({
          code: 'custom',
          message: `must match library product retired (${String(product.retired)})`,
          path: [...path, 'retired'],
        });
      }
      const notApplicable = Object.entries(assessment.criteria)
        .filter(([, value]) => value.confidence === null && value.applicable === false)
        .map(([criterion]) => criterion)
        .sort();
      const listed = [...(entry.not_applicable ?? [])].sort();
      if (JSON.stringify(listed) !== JSON.stringify(notApplicable)) {
        ctx.addIssue({
          code: 'custom',
          message: `must list the criteria the assessment marks applicable: false (${notApplicable.join(', ') || 'none'})`,
          path: [...path, 'not_applicable'],
        });
      }
      const criteria = new Set([...Object.keys(entry.scores), ...Object.keys(assessment.criteria)]);
      for (const criterion of criteria) {
        const assessed = Object.hasOwn(assessment.criteria, criterion)
          ? assessment.criteria[criterion]
          : undefined;
        const score = Object.hasOwn(entry.scores, criterion) ? entry.scores[criterion] : null;
        if ((score ?? null) !== (assessed?.score ?? null)) {
          ctx.addIssue({
            code: 'custom',
            message: `score ${String(score ?? null)} differs from the assessment (${String(assessed?.score ?? null)})`,
            path: [...path, 'scores', criterion],
          });
        }
        if (entry.confidence === undefined) continue;
        const confidence = Object.hasOwn(entry.confidence, criterion)
          ? entry.confidence[criterion]
          : null;
        if ((confidence ?? null) !== (assessed?.confidence ?? null)) {
          ctx.addIssue({
            code: 'custom',
            message: `confidence ${String(confidence ?? null)} differs from the assessment (${String(assessed?.confidence ?? null)})`,
            path: [...path, 'confidence', criterion],
          });
        }
      }
    }
  }
  (library.committee ?? []).forEach((doc, index) => {
    const checksum = Object.hasOwn(bundle.checksums, doc.path) ? bundle.checksums[doc.path] : null;
    if (checksum !== doc.sha256) {
      ctx.addIssue({
        code: 'custom',
        message: `must be the bundle's checksum of ${doc.path}`,
        path: ['library', 'committee', index, 'sha256'],
      });
    }
  });
  library.products.forEach((product, index) => {
    if (!bundled.has(product.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `product ${JSON.stringify(product.id)} has no scores in categories`,
        path: ['library', 'products', index, 'id'],
      });
    }
  });
}

const bundleShape = z.strictObject({
  tag: releaseTagSchema,
  method_version: semverSchema,
  /** Version of @whatthechain/scoring that computed the numbers. */
  scoring_version: semverSchema,
  generated_at: timestampSchema,
  /** Data licence of the release, an SPDX identifier (`CC-BY-4.0`). */
  licence: textSchema,
  /** The method version's scoring rules, so a verifier can recompute without the method file. */
  rules: methodRulesSchema.optional(),
  categories: z.record(categoryIdSchema, bundleCategorySchema),
  changes: z.array(bundleChangeSchema).default([]),
  library: bundleLibrarySchema,
  checksums: z.record(repoPathSchema, checksumSchema),
});

/** bundle.json (architecture, Appendix A): one signed release of the reference data. */
export const bundleSchema = bundleShape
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
    checkLibrary(bundle, ctx);
  })
  .meta({ title: 'Release bundle', description: 'bundle.json of a signed reference release.' });

export type BundleProduct = z.infer<typeof bundleProductSchema>;
export type BundleCategory = z.infer<typeof bundleCategorySchema>;
export type BundleChange = z.infer<typeof bundleChangeSchema>;
export type BundleLibrary = z.infer<typeof bundleLibrarySchema>;
export type Bundle = z.infer<typeof bundleSchema>;
