import { z } from 'zod';
import {
  categoryIdSchema,
  checkUniqueIds,
  confidenceSchema,
  criterionIdSchema,
  dateSchema,
  evidenceIdSchema,
  httpUrlSchema,
  jurisdictionSchema,
  kebabIdSchema,
  PRODUCT_ID,
  productIdSchema,
  semverSchema,
  sourceIdSchema,
  textSchema,
  uniqueList,
} from './ids.ts';
import { productLinksSchema } from './links.ts';
import {
  RATED_FOR_PREAMBLE,
  RATED_OFFER_MAX,
  RATED_OFFER_PREAMBLE,
  reasonsSchema,
} from './reasons.ts';
import { accessSchema, availableJurisdictions, basisSchema, entitiesSchema } from './research.ts';

/** products/<category>/<name>/product.yaml */
export const productSchema = z
  .strictObject({
    id: productIdSchema,
    category: categoryIdSchema,
    name: textSchema,
    /** Retired products keep their history but leave frontiers and rankings. */
    retired: z.boolean().default(false),
    /** Jurisdictions (ISO 3166-1 alpha-2) where the product is available. */
    availability: uniqueList(jurisdictionSchema).default([]),
    /** Neutral vendor links; absent until the research desk has checked them. */
    links: productLinksSchema.optional(),
    /**
     * Whether the provider serves residents, per jurisdiction, by its own pages (RD-M1). Absent
     * jurisdictions are unknown. When present, `availability` is exactly its available ones.
     */
    access: accessSchema.optional(),
    /** Who a customer contracts with, per jurisdiction, and who runs or holds the product. */
    entities: entitiesSchema.optional(),
  })
  .superRefine((product, ctx) => {
    const category = PRODUCT_ID.exec(product.id)?.[1];
    if (category !== undefined && category !== product.category) {
      ctx.addIssue({
        code: 'custom',
        message: `product id must start with its category "${product.category}/"`,
        path: ['id'],
      });
    }
    if (product.access !== undefined) {
      const derived = availableJurisdictions(product.access);
      const listed = [...product.availability].sort();
      const missing = derived.filter((code) => !listed.includes(code));
      const extra = listed.filter((code) => !derived.includes(code));
      if (missing.length > 0 || extra.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: `must be the jurisdictions access records as available (${[
            ...missing.map((code) => `missing ${code}`),
            ...extra.map((code) => `not available in access: ${code}`),
          ].join(', ')})`,
          path: ['availability'],
        });
      }
    }
    // A country page only where the product is recorded as available (when that is recorded).
    const available = new Set(product.availability);
    for (const code of Object.keys(product.links?.official_by_jurisdiction ?? {})) {
      if (available.size > 0 && !available.has(code)) {
        ctx.addIssue({
          code: 'custom',
          message: `not in availability`,
          path: ['links', 'official_by_jurisdiction', code],
        });
      }
    }
  })
  .meta({ title: 'Product', description: 'A rated product (products/<category>/<name>/).' });

/** One sourced fact about a product. */
/** Whose wording an evidence statement is (ADR-193 of the platform). */
export const EVIDENCE_TRANSLATIONS = ['desk', 'official', 'none'] as const;

export const evidenceItemSchema = z
  .strictObject({
    id: evidenceIdSchema,
    statement: textSchema,
    sources: uniqueList(sourceIdSchema).min(1, { error: 'must cite at least one source' }),
    /** The day the sources were read. */
    retrieved_on: dateSchema,
    /** Optional deep link into the source (page, section, release note). */
    url: httpUrlSchema.optional(),
    /** Where in the source: the article, section or paragraph (`§ 27a Abs. 1 Z 2 EStG`). */
    article: textSchema.optional(),
    /** The source's title in its original language. */
    original_title: textSchema.optional(),
    /** The language the source was read in (BCP 47: `de`, `es`, `en`). */
    language: z
      .string()
      .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, { error: 'must be a language tag (en, de, pt-BR)' })
      .optional(),
    /**
     * Whose wording the statement is when the source is in another language: `desk` (the desk's
     * own translation, labelled as such), `official` (an official translation), `none` (same language).
     */
    translation: z.enum(EVIDENCE_TRANSLATIONS).optional(),
    /** For a value read from a dataset: the publisher's series code (`RL.EST`, `v2x_polyarchy`), for the chart's source line. */
    series: textSchema.optional(),
  })
  .meta({ title: 'Evidence item', description: 'A sourced fact with its retrieval date.' });

/** products/<category>/<name>/evidence.yaml */
export const evidenceFileSchema = z
  .strictObject({
    product_id: productIdSchema,
    items: z.array(evidenceItemSchema),
  })
  .superRefine((file, ctx) => checkUniqueIds(file.items, ctx, ['items']))
  .meta({ title: 'Evidence', description: 'The evidence items of one product.' });

/** A sub-score that does not apply to the product (method 1.5.0, rule 8), apart from `null`. */
export const NOT_APPLICABLE = 'na';

/** Integer sub-score, `null` (not rated) or `"na"` (does not apply, method 1.5.0 and later). */
const subScoresSchema = z.record(
  kebabIdSchema,
  z.union([z.int().min(0), z.literal(NOT_APPLICABLE)]).nullable(),
);
const evidenceRefsSchema = uniqueList(evidenceIdSchema);

/**
 * A scored criterion: an integer score, a confidence label and the reasons behind it, per
 * sub-criterion (`reasons`) or as one text (`rationale`). With `reasons`, the rationale is optional
 * and holds only what applies to the criterion as a whole.
 */
const ratedCriterionSchema = z
  .strictObject({
  confidence: confidenceSchema,
  score: z
    .int({
      error: (issue) =>
        issue.input === null
          ? 'must be set when confidence is set (both are null when not assessed)'
          : 'must be an integer',
    })
    .min(0, { error: 'must be at least 0' })
    .max(100, { error: 'must be at most 100' }),
  rationale: textSchema.optional(),
  evidence: evidenceRefsSchema.optional(),
  sub_scores: subScoresSchema.optional(),
  /** The basis of each sub-criterion fact (RD-M1); not a score input. */
  basis: basisSchema.optional(),
  /** Why each sub-criterion sits at its step; checked against the method by `reasonsIssues`. */
  reasons: reasonsSchema.optional(),
  /**
   * Scored on part of its sub-criteria (method 1.5.0, `partial_low_scores_count_up_to`): the rated
   * sub-criteria carry less than the minimum share, and every rated sub-score is at most the cap.
   * Required exactly then, with confidence low; absent otherwise.
   */
  partial: z
    .literal(true, { error: 'only true (leave it out when the criterion is fully scored)' })
    .optional(),
  })
  .superRefine((entry, ctx) => {
    if (entry.rationale === undefined && entry.reasons === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'required when the criterion has no reasons',
        path: ['rationale'],
      });
    }
  });

/**
 * Not assessed: score and confidence are both `null` (shown as "not tested", never as 0). With
 * `applicable: false` the criterion does not apply to the product (method 1.5.0, rule 8: none of
 * its sub-criteria applies) and needs a rationale; absent means applicable.
 */
const unratedCriterionSchema = z
  .strictObject({
    confidence: z.null(),
    score: z.null({ error: 'must be null when confidence is null' }),
    applicable: z
      .literal(false, { error: 'only false (leave it out when the criterion applies)' })
      .optional(),
    rationale: textSchema.optional(),
    evidence: evidenceRefsSchema.optional(),
    sub_scores: subScoresSchema.optional(),
    basis: basisSchema.optional(),
    reasons: reasonsSchema.optional(),
  })
  .superRefine((entry, ctx) => {
    if (
      entry.applicable === false &&
      entry.rationale === undefined &&
      entry.reasons === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'required when the criterion is not applicable and has no reasons',
        path: ['rationale'],
      });
    }
  });

/** score null ⇔ confidence null, expressed as a union on `confidence` so JSON Schema carries it. */
export const assessmentCriterionSchema = z.discriminatedUnion(
  'confidence',
  [ratedCriterionSchema, unratedCriterionSchema],
  { error: 'confidence must be high, medium, low, estimate, or null when not assessed' },
);

/** products/<category>/<name>/assessment.yaml (architecture, Appendix A). */
export const assessmentSchema = z
  .strictObject({
    product_id: productIdSchema,
    method_version: semverSchema,
    /**
     * The jurisdiction the assessment is rated for (rule 5); one of the product's availability
     * codes. Absent for categories not rated per market (hardware wallets).
     */
    rated_for: jurisdictionSchema.optional(),
    /**
     * The offer the assessment rates where a product has several (an on-ramp's checkout and payment
     * method, a broker's crypto product), and why that one. Absent where there is no choice.
     */
    rated_offer: textSchema
      .max(RATED_OFFER_MAX, { error: `must be at most ${String(RATED_OFFER_MAX)} characters` })
      .optional(),
    criteria: z
      .record(criterionIdSchema, assessmentCriterionSchema)
      .refine((criteria) => Object.keys(criteria).length > 0, {
        error: 'must assess at least one criterion',
      }),
  })
  .superRefine((assessment, ctx) => {
    // rated_for and rated_offer replace the "Rated for <J> (rule 5)." and "Rated offer: …" preambles.
    const preambles: { readonly field: string; readonly text: RegExp }[] = [
      ...(assessment.rated_for === undefined ? [] : [{ field: 'rated_for', text: RATED_FOR_PREAMBLE }]),
      ...(assessment.rated_offer === undefined
        ? []
        : [{ field: 'rated_offer', text: RATED_OFFER_PREAMBLE }]),
    ];
    if (preambles.length === 0) return;
    for (const [criterion, entry] of Object.entries(assessment.criteria)) {
      const texts: [string | undefined, PropertyKey[]][] = [
        [entry.rationale, ['criteria', criterion, 'rationale']],
        ...Object.entries(entry.reasons ?? {}).flatMap(
          ([key, reason]): [string | undefined, PropertyKey[]][] => [
            [reason.reason, ['criteria', criterion, 'reasons', key, 'reason']],
            [reason.not_higher, ['criteria', criterion, 'reasons', key, 'not_higher']],
          ],
        ),
      ];
      for (const [text, path] of texts) {
        for (const preamble of preambles) {
          if (text !== undefined && preamble.text.test(text)) {
            const words = preamble.field === 'rated_for' ? 'Rated for' : 'Rated offer';
            ctx.addIssue({
              code: 'custom',
              message: `must not start with "${words}": ${preamble.field} says it`,
              path,
            });
          }
        }
      }
    }
  })
  .meta({
    title: 'Assessment',
    description:
      'Criterion scores (integers 0..100 or null) with confidence, reasons or a rationale, and evidence ids.',
  });

export type Product = z.infer<typeof productSchema>;
export type EvidenceItem = z.infer<typeof evidenceItemSchema>;
export type EvidenceFile = z.infer<typeof evidenceFileSchema>;
export type AssessmentCriterion = z.infer<typeof assessmentCriterionSchema>;
export type Assessment = z.infer<typeof assessmentSchema>;
