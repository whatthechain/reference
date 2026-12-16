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
import { countriesIssues, countriesLibrarySchema } from './countries.ts';
import { conflictEntrySchema } from './conflicts.ts';
import { sourceSchema } from './library.ts';
import {
  catalogueSourceRefs,
  type LicenceCatalogue,
  licenceCatalogueIssues,
  licenceCatalogueSchema,
} from './licences.ts';
import {
  categorySchema,
  methodRulesSchema,
  methodVersionSchema,
  weightsSchema,
  type MethodVersion,
} from './method.ts';
import { catalogueOf } from './adapters.ts';
import { assessmentSchema, evidenceFileSchema, productSchema } from './product.ts';
import {
  basisIssues,
  entityProductRefs,
  entityRegisterRefs,
  eventsFileSchema,
  fileEvidence,
  measurementFileSchema,
  measurementProtocolSchema,
  measurementSnapshotFileSchema,
  openPeriods,
  openSnapshots,
  orderSizeIssues,
  productFactEvidence,
  protocolKind,
  trackerIssues,
  trafficFileSchema,
} from './research.ts';
import { offerEvidence, offerFileSchema } from './offer.ts';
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

type ResearchLibrary = {
  readonly products: readonly z.infer<typeof productSchema>[];
  readonly assessments: readonly z.infer<typeof assessmentSchema>[];
  readonly evidence: readonly z.infer<typeof evidenceFileSchema>[];
  readonly sources: readonly z.infer<typeof sourceSchema>[];
  readonly events?: readonly z.infer<typeof eventsFileSchema>[] | undefined;
  readonly measurement_protocols?: readonly z.infer<typeof measurementProtocolSchema>[] | undefined;
  readonly measurements?: readonly z.infer<typeof measurementFileSchema>[] | undefined;
  readonly traffic?: readonly z.infer<typeof trafficFileSchema>[] | undefined;
  readonly offers?: readonly z.infer<typeof offerFileSchema>[] | undefined;
  readonly measurement_snapshots?:
    readonly z.infer<typeof measurementSnapshotFileSchema>[] | undefined;
};

/**
 * The research data agrees with the rest of the library (RD-M1): every cited evidence id is the
 * product's, every product reference and file is for a bundled product, every measurement names a
 * bundled protocol at its version. Each list is sorted.
 */
function checkResearchData(
  library: ResearchLibrary,
  products: ReadonlySet<string>,
  evidenceIds: ReadonlyMap<string, ReadonlySet<string>>,
  ctx: z.core.$RefinementCtx,
): void {
  const cite = (
    product: string,
    refs: { id: string; path: readonly PropertyKey[] }[],
    at: readonly PropertyKey[],
  ) => {
    const known = evidenceIds.get(product) ?? new Set<string>();
    for (const ref of refs) {
      if (!known.has(ref.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown evidence id ${JSON.stringify(ref.id)}`,
          path: [...at, ...ref.path],
        });
      }
    }
  };
  library.products.forEach((product, index) => {
    cite(product.id, productFactEvidence(product), ['products', index]);
    for (const ref of entityProductRefs(product.entities)) {
      if (!products.has(ref.product)) {
        ctx.addIssue({
          code: 'custom',
          message: `product ${JSON.stringify(ref.product)} is not in this release`,
          path: ['products', index, ...ref.path],
        });
      }
    }
  });
  const files = (
    key: 'events' | 'traffic',
    list: readonly (z.infer<typeof eventsFileSchema> | z.infer<typeof trafficFileSchema>)[],
  ) => {
    checkSortedKeys(
      list.map((file) => file.product_id),
      ctx,
      [key],
      'product_id',
    );
    list.forEach((file, index) => {
      if (!products.has(file.product_id)) {
        ctx.addIssue({
          code: 'custom',
          message: `${key} for unknown product ${JSON.stringify(file.product_id)}`,
          path: [key, index, 'product_id'],
        });
      }
      cite(file.product_id, fileEvidence(file), [key, index]);
    });
  };
  files('events', library.events ?? []);
  const evidenceSources = new Map(
    library.evidence.map((file) => [
      file.product_id,
      new Map(file.items.map((item) => [item.id, item.sources])),
    ]),
  );
  const licences = new Map(library.sources.map((source) => [source.id, source.licence]));
  (library.events ?? []).forEach((file, index) => {
    const items = evidenceSources.get(file.product_id);
    for (const issue of trackerIssues(
      file,
      (id) => items?.get(id),
      (id) => licences.get(id),
    )) {
      ctx.addIssue({
        code: 'custom',
        message: issue.message,
        path: ['events', index, ...issue.path],
      });
    }
  });
  files('traffic', library.traffic ?? []);
  const protocols = library.measurement_protocols ?? [];
  checkSortedKeys(
    protocols.map((entry) => entry.id),
    ctx,
    ['measurement_protocols'],
    'id',
  );
  const byProtocol = new Map(protocols.map((entry) => [entry.id, entry]));
  const versions = new Map(protocols.map((entry) => [entry.id, entry.version]));
  const measurements = library.measurements ?? [];
  const snapshots = library.measurement_snapshots ?? [];
  const snapshotted = new Set(snapshots.map((file) => `${file.protocol}\u0000${file.product_id}`));
  checkSortedKeys(
    measurements.map((file) => `${file.protocol}\u0000${file.product_id}`),
    ctx,
    ['measurements'],
    'protocol and product_id',
  );
  measurements.forEach((file, index) => {
    if (!products.has(file.product_id)) {
      ctx.addIssue({
        code: 'custom',
        message: `measurement for unknown product ${JSON.stringify(file.product_id)}`,
        path: ['measurements', index, 'product_id'],
      });
    }
    const version = versions.get(file.protocol);
    if (version === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `protocol ${JSON.stringify(file.protocol)} is not in measurement_protocols`,
        path: ['measurements', index, 'protocol'],
      });
    } else if (version !== file.protocol_version) {
      ctx.addIssue({
        code: 'custom',
        message: `must be the protocol's version (${version})`,
        path: ['measurements', index, 'protocol_version'],
      });
    }
    if (file.snapshots !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'a bundle carries snapshots in measurement_snapshots',
        path: ['measurements', index, 'snapshots'],
      });
    }
    const protocol = byProtocol.get(file.protocol);
    if (protocol === undefined) return;
    for (const issue of orderSizeIssues(file, protocol)) {
      ctx.addIssue({
        code: 'custom',
        message: issue.message,
        path: ['measurements', index, ...issue.path],
      });
    }
    if (
      protocolKind(protocol) === 'snapshot' &&
      !snapshotted.has(`${file.protocol}\u0000${file.product_id}`)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: `protocol ${file.protocol} takes snapshots: a series alone is refused`,
        path: ['measurements', index],
      });
    }
  });
  checkSortedKeys(
    snapshots.map((file) => `${file.protocol}\u0000${file.product_id}`),
    ctx,
    ['measurement_snapshots'],
    'protocol and product_id',
  );
  snapshots.forEach((file, index) => {
    const at = ['measurement_snapshots', index];
    if (!products.has(file.product_id)) {
      ctx.addIssue({
        code: 'custom',
        message: `snapshots for unknown product ${JSON.stringify(file.product_id)}`,
        path: [...at, 'product_id'],
      });
    }
    const protocol = byProtocol.get(file.protocol);
    if (protocol === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `protocol ${JSON.stringify(file.protocol)} is not in measurement_protocols`,
        path: [...at, 'protocol'],
      });
      return;
    }
    if (protocol.version !== file.protocol_version) {
      ctx.addIssue({
        code: 'custom',
        message: `must be the protocol's version (${protocol.version})`,
        path: [...at, 'protocol_version'],
      });
    }
    if (protocolKind(protocol) !== 'snapshot') {
      ctx.addIssue({
        code: 'custom',
        message: `protocol ${file.protocol} is a series protocol: no snapshots`,
        path: [...at, 'protocol'],
      });
    }
  });
  const offers = library.offers ?? [];
  checkSortedKeys(
    offers.map((file) => file.product_id),
    ctx,
    ['offers'],
    'product_id',
  );
  const ratedFor = new Map(library.assessments.map((entry) => [entry.product_id, entry.rated_for]));
  offers.forEach((file, index) => {
    if (!products.has(file.product_id)) {
      ctx.addIssue({
        code: 'custom',
        message: `offer for unknown product ${JSON.stringify(file.product_id)}`,
        path: ['offers', index, 'product_id'],
      });
      return;
    }
    cite(file.product_id, offerEvidence(file), ['offers', index]);
    const market = ratedFor.get(file.product_id);
    if (market !== file.market) {
      ctx.addIssue({
        code: 'custom',
        message: `must be the assessment's rated_for (${market ?? 'none'})`,
        path: ['offers', index, 'market'],
      });
    }
  });
}

/**
 * The licences agree with the catalogue and the source register (PP-M4): every regime and service
 * of a product's licences is in `library.licences`, every register an entity names and every
 * source the catalogue cites is a bundled source.
 */
function checkLicences(
  library: {
    readonly products: readonly z.infer<typeof productSchema>[];
    readonly sources: readonly { readonly id: string }[];
    readonly licences?: LicenceCatalogue | undefined;
  },
  ctx: z.core.$RefinementCtx,
): void {
  const sources = new Set(library.sources.map((source) => source.id));
  const catalogue = library.licences ?? { regimes: [], services: [] };
  for (const key of ['regimes', 'services'] as const) {
    for (const ref of catalogueSourceRefs(catalogue[key], key)) {
      if (!sources.has(ref.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown source ${JSON.stringify(ref.id)}`,
          path: ['licences', ...ref.path],
        });
      }
    }
  }
  library.products.forEach((product, index) => {
    for (const ref of entityRegisterRefs(product.entities)) {
      if (!sources.has(ref.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `unknown source ${JSON.stringify(ref.id)}`,
          path: ['products', index, ...ref.path],
        });
      }
    }
    for (const issue of licenceCatalogueIssues(product.entities, catalogue)) {
      if (issue.level !== 'error') continue;
      ctx.addIssue({
        code: 'custom',
        message: issue.message,
        path: ['products', index, ...issue.path],
      });
    }
  });
}

/** A register search dated after the bundle was generated (PP-M4). */
function checkRegisterSearchDates(bundle: BundleShape, ctx: z.core.$RefinementCtx): void {
  const on = bundle.generated_at.slice(0, 10);
  bundle.library.products.forEach((product, index) => {
    (product.entities?.contracting ?? []).forEach((entry, e) => {
      (entry.register_checks ?? []).forEach((check, c) => {
        if (check.checked_on > on) {
          ctx.addIssue({
            code: 'custom',
            message: `searched on ${check.checked_on}, after the release of ${on}`,
            path: [
              'library',
              'products',
              index,
              'entities',
              'contracting',
              e,
              'register_checks',
              c,
              'checked_on',
            ],
          });
        }
      });
    });
  });
}

/** Measurement periods that were not closed for publication when the bundle was generated. */
function checkClosedPeriods(bundle: BundleShape, ctx: z.core.$RefinementCtx): void {
  const lags = new Map(
    (bundle.library.measurement_protocols ?? []).map((entry) => [
      entry.id,
      entry.published_after_days,
    ]),
  );
  const on = bundle.generated_at.slice(0, 10);
  (bundle.library.measurements ?? []).forEach((file, index) => {
    const lag = lags.get(file.protocol);
    if (lag === undefined) return;
    for (const open of openPeriods(file, lag, on)) {
      ctx.addIssue({
        code: 'custom',
        message: `period not closed for publication: publishable on ${open.publishableOn}, the release is of ${on}`,
        path: ['library', 'measurements', index, ...open.path],
      });
    }
  });
  (bundle.library.measurement_snapshots ?? []).forEach((file, index) => {
    const lag = lags.get(file.protocol);
    if (lag === undefined) return;
    for (const open of openSnapshots(file, lag, on)) {
      ctx.addIssue({
        code: 'custom',
        message: `snapshot not closed for publication: publishable on ${open.publishableOn}, the release is of ${on}`,
        path: ['library', 'measurement_snapshots', index, ...open.path],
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
    /**
     * Research data beyond the ranking (RD-M1): dated events per product (sorted by product_id;
     * an event's authority is always a list here),
     * the measurement protocols (by id) and series (by protocol, then product_id), and the traffic
     * test summaries (by product_id). Each is optional and absent when the release has none.
     */
    events: z.array(eventsFileSchema).optional(),
    measurement_protocols: z.array(measurementProtocolSchema).optional(),
    measurements: z.array(measurementFileSchema).optional(),
    traffic: z.array(trafficFileSchema).optional(),
    /**
     * Product facts (PF-M1): the offer files of the scored products (by product_id; each market is
     * the assessment's rated_for) and the snapshots per measurement file (by protocol, then
     * product_id; snapshot protocols only, each closed for publication). Each is optional and
     * absent when the release has none. Not score inputs.
     */
    offers: z.array(offerFileSchema).optional(),
    measurement_snapshots: z.array(measurementSnapshotFileSchema).optional(),
    /**
     * The country comparison (ADR-187, ADR-193 of the platform): the facts catalogue, the rows and
     * their facts, evidence and events. Facts only: no row is scored, ranked or in `products`.
     * Optional and absent when the release carries no country.
     */
    countries: countriesLibrarySchema.optional(),
    /**
     * The licence catalogue (licences/, PP-M4 of the platform): the regimes and services the
     * products' licences name, with their labels in en, de and es. Optional and absent when the
     * tree has no catalogue; a product with a licence then fails the release.
     */
    licences: licenceCatalogueSchema.optional(),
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
    checkResearchData(library, products, evidenceIds, ctx);
    checkLicences(library, ctx);
    if (library.countries !== undefined) {
      const sourceIds = new Set(byId(library.sources));
      for (const issue of countriesIssues(library.countries, sourceIds)) {
        ctx.addIssue({
          code: 'custom',
          message: issue.message,
          path: ['countries', ...issue.path],
        });
      }
    }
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
      const product = library.products.find((entry) => entry.id === assessment.product_id);
      if (product !== undefined && Object.hasOwn(library.method.catalogues, product.category)) {
        const catalogue = catalogueOf(library.method, product.category);
        for (const criterion of catalogue.criteria) {
          if (!Object.hasOwn(assessment.criteria, criterion.id)) continue;
          for (const issue of basisIssues(criterion, assessment.criteria[criterion.id] ?? {}, [
            'assessments',
            index,
            'criteria',
            criterion.id,
          ])) {
            ctx.addIssue({ code: 'custom', message: issue.message, path: [...issue.path] });
          }
        }
      }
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
    checkClosedPeriods(bundle, ctx);
    checkRegisterSearchDates(bundle, ctx);
  })
  .meta({ title: 'Release bundle', description: 'bundle.json of a signed reference release.' });

export type BundleProduct = z.infer<typeof bundleProductSchema>;
export type BundleCategory = z.infer<typeof bundleCategorySchema>;
export type BundleChange = z.infer<typeof bundleChangeSchema>;
export type BundleLibrary = z.infer<typeof bundleLibrarySchema>;
export type Bundle = z.infer<typeof bundleSchema>;
