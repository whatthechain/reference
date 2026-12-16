// Builds the release bundle (architecture Appendix A): dist/bundle.json and dist/SHA256SUMS.
//
// Reproducible: generated_at is the commit time of the tagged commit (or SOURCE_DATE_EPOCH /
// --generated-at), keys are in a fixed order and nothing depends on the clock, the locale or the
// file system order. Two runs on the same commit write byte-identical files.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  catalogueOf,
  CRITERION_TRANSLATION_FIELDS,
  parseBundle,
  RELEASE_TAG,
  type Bundle,
  type BundleLibrary,
  type BundleMethodTranslation,
  type EventsFile,
  type MethodTranslations,
  type OfferFile,
  type TrafficFile,
} from '@whatthechain/scoring/schemas';
import { compareText, loadValidTree, type Content, type Loaded } from './content.ts';
import { commitOf, git, isRepositoryRoot } from './git.ts';
import { scoreContent, serialise } from './score.ts';

/**
 * The data licence of every release (SPDX identifier; decided 2026-10-03, concept Q5): Creative
 * Commons Attribution 4.0, https://creativecommons.org/licenses/by/4.0/. Third-party series keep
 * their own licence, recorded per source in `sources/`.
 */
export const DATA_LICENCE = 'CC-BY-4.0';

const RELEASE_TAG_PATTERNS = ['ratings-*', 'method-v*'];

export const sha256Hex = (data: Uint8Array | string) =>
  createHash('sha256').update(data).digest('hex');

export interface BundleOptions {
  readonly root: string;
  /** The release tag; defaults to $GITHUB_REF_NAME on a tag build, then a release tag at HEAD. */
  readonly tag?: string;
  /** UTC timestamp; defaults to $SOURCE_DATE_EPOCH, then the commit time of HEAD. */
  readonly generatedAt?: string;
  /** The previous release; defaults to the nearest earlier ratings-* or method-v* tag. */
  readonly since?: string;
  readonly env?: NodeJS.ProcessEnv;
}

export class BundleError extends Error {
  override readonly name = 'BundleError';
}

function resolveTag(options: BundleOptions): string {
  const env = options.env ?? process.env;
  let tag = options.tag;
  if (tag === undefined && env['GITHUB_REF_TYPE'] === 'tag') tag = env['GITHUB_REF_NAME'];
  if (tag === undefined) {
    const atHead = (git(options.root, 'tag', '--points-at', 'HEAD') ?? '')
      .split('\n')
      .filter((name) => RELEASE_TAG.test(name));
    if (atHead.length === 1) tag = atHead[0];
    else if (atHead.length > 1) {
      throw new BundleError(`several release tags at HEAD (${atHead.join(', ')}): pass --tag`);
    }
  }
  if (tag === undefined) throw new BundleError('no release tag at HEAD: pass --tag <tag>');
  if (!RELEASE_TAG.test(tag)) {
    throw new BundleError(
      `${JSON.stringify(tag)} is not a release tag (<kind>-<YYYY-MM-DD> or method-v<semver>)`,
    );
  }
  const tagged = commitOf(options.root, `refs/tags/${tag}`);
  if (tagged !== null && tagged !== commitOf(options.root, 'HEAD')) {
    throw new BundleError(`tag ${tag} does not point at HEAD: check out the tagged commit`);
  }
  return tag;
}

const toTimestamp = (seconds: number) =>
  new Date(seconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');

function resolveGeneratedAt(options: BundleOptions): string {
  const env = options.env ?? process.env;
  if (options.generatedAt !== undefined) {
    const seconds = Date.parse(options.generatedAt);
    if (!/Z$/.test(options.generatedAt) || Number.isNaN(seconds)) {
      throw new BundleError(
        `--generated-at must be a UTC timestamp (…T…Z), not ${options.generatedAt}`,
      );
    }
    return toTimestamp(Math.floor(seconds / 1000));
  }
  const epoch = env['SOURCE_DATE_EPOCH'];
  if (epoch !== undefined && epoch !== '') {
    if (!/^\d+$/.test(epoch)) throw new BundleError('SOURCE_DATE_EPOCH must be an integer');
    return toTimestamp(Number(epoch));
  }
  const committed = git(options.root, 'log', '-1', '--format=%ct', 'HEAD');
  if (committed === null || !/^\d+$/.test(committed)) {
    throw new BundleError(
      'no git commit to date the bundle: pass --generated-at or SOURCE_DATE_EPOCH',
    );
  }
  return toTimestamp(Number(committed));
}

/**
 * The change files of this release: those added since the previous release tag. Without git
 * history (a fixture tree or an export) or without an earlier tag, every change file counts.
 */
function releaseChangeFiles(content: Content, tag: string, since: string | undefined): Set<string> {
  const all = new Set(content.changes.map((entry) => entry.file));
  if (!isRepositoryRoot(content.root)) {
    if (since !== undefined) throw new BundleError('--since needs the root of a git work tree');
    return all;
  }
  const match = RELEASE_TAG_PATTERNS.flatMap((pattern) => ['--match', pattern]);
  const previous =
    since ??
    git(content.root, 'describe', '--tags', '--abbrev=0', ...match, '--exclude', tag, 'HEAD');
  if (previous === null) return all;
  if (commitOf(content.root, previous) === null) throw new BundleError(`unknown ref ${previous}`);
  const added = git(
    content.root,
    'diff',
    '--name-only',
    '--diff-filter=A',
    previous,
    'HEAD',
    '--',
    'changes',
  );
  if (added === null) throw new BundleError(`git diff against ${previous} failed`);
  const files = new Set(added.split('\n').filter((line) => line !== ''));
  return new Set([...all].filter((file) => files.has(file)));
}

const sortedById = <T extends { id: string }>(map: ReadonlyMap<string, Loaded<T>>): T[] =>
  [...map.values()].map((entry) => entry.data).sort((a, b) => compareText(a.id, b.id));

/**
 * The parsed files behind the numbers (contract: docs/spec/reference-import.md §2 of the platform):
 * the active method version and the categories, scored products with their assessments and
 * evidence, sources, the conflict register, committee documents and the criterion translations.
 * Every list is sorted by id (committee documents by path, translations by language, category,
 * criterion and field).
 */
function buildLibrary(content: Content, scored: ReadonlySet<string>): BundleLibrary {
  if (content.active === null) throw new BundleError('no method version to bundle');
  const translations = bundleTranslations(content);
  const products = [...content.products.values()]
    .filter((entry) => scored.has(entry.id))
    .sort((a, b) => compareText(a.id, b.id));
  return {
    method: content.active.data,
    categories: sortedById(content.categories),
    products: products.map((entry) => entry.product.data),
    assessments: products.flatMap((entry) => (entry.assessment ? [entry.assessment.data] : [])),
    evidence: products.flatMap((entry) => (entry.evidence ? [entry.evidence.data] : [])),
    sources: sortedById(content.sources),
    conflicts: sortedById(content.conflicts),
    committee: content.committee
      .map((entry) => entry.data)
      .sort((a, b) => compareText(a.path, b.path)),
    ...(translations.length > 0 ? { method_translations: translations } : {}),
    ...researchData(content, products),
    ...countryData(content),
    ...(content.licenceRegimes !== null && content.licenceServices !== null
      ? {
          licences: {
            regimes: content.licenceRegimes.data.regimes,
            services: content.licenceServices.data.services,
          },
        }
      : {}),
  };
}

/**
 * The country comparison (ADR-193 of the platform): the catalogue and every row with its facts,
 * evidence and events, and the shared records (data model of 2026-12-09, §4), each list sorted by id. Absent when the tree has no row, so a tree without
 * countries bundles byte-identically to before.
 */
function countryData(content: Content): Partial<BundleLibrary> {
  const rows = [...content.countries.values()].sort((a, b) => compareText(a.id, b.id));
  if (rows.length === 0 || content.countryCatalogue === null) return {};
  const events = rows.flatMap((entry) => (entry.events ? [entry.events.data] : []));
  const shared = [...content.countryShared.values()]
    .map((entry) => entry.data)
    .sort((a, b) => compareText(a.record, b.record));
  return {
    countries: {
      catalogue: content.countryCatalogue.data,
      rows: rows.map((entry) => entry.row.data),
      facts: rows.flatMap((entry) => (entry.facts ? [entry.facts.data] : [])),
      evidence: rows.flatMap((entry) => (entry.evidence ? [entry.evidence.data] : [])),
      ...(events.length > 0 ? { events } : {}),
      ...(shared.length > 0 ? { shared } : {}),
    },
  };
}

/**
 * The research data of the scored products (RD-M1) and their product facts (PF-M1): events,
 * measurement protocols, series and snapshots, traffic summaries and offers. Each key only when it
 * has entries, so a tree without them bundles byte-identically to before. A measurement file's
 * series go to `measurements` and its snapshots to `measurement_snapshots`; protocols only when a
 * bundled series or snapshot uses them.
 */
function researchData(
  content: Content,
  products: readonly {
    readonly id: string;
    readonly events: Loaded<EventsFile> | undefined;
    readonly traffic: Loaded<TrafficFile> | undefined;
    readonly offer: Loaded<OfferFile> | undefined;
  }[],
): Partial<BundleLibrary> {
  const scored = new Set(products.map((entry) => entry.id));
  const events = products.flatMap((entry) => (entry.events ? [entry.events.data] : []));
  const traffic = products.flatMap((entry) => (entry.traffic ? [entry.traffic.data] : []));
  const offers = products.flatMap((entry) => (entry.offer ? [entry.offer.data] : []));
  const files = content.measurements
    .map((entry) => entry.data)
    .filter((file) => scored.has(file.product_id))
    .sort((a, b) => compareText(a.protocol, b.protocol) || compareText(a.product_id, b.product_id));
  const measurements = files.flatMap(({ snapshots: _, ...file }) =>
    file.series === undefined ? [] : [file],
  );
  const snapshots = files.flatMap((file) =>
    file.snapshots === undefined
      ? []
      : [
          {
            product_id: file.product_id,
            protocol: file.protocol,
            protocol_version: file.protocol_version,
            snapshots: file.snapshots,
          },
        ],
  );
  const used = new Set(files.map((file) => file.protocol));
  const protocols = sortedById(content.measurementProtocols).filter((entry) => used.has(entry.id));
  return {
    ...(events.length > 0 ? { events } : {}),
    ...(protocols.length > 0 ? { measurement_protocols: protocols } : {}),
    ...(measurements.length > 0 ? { measurements } : {}),
    ...(traffic.length > 0 ? { traffic } : {}),
    ...(offers.length > 0 ? { offers } : {}),
    ...(snapshots.length > 0 ? { measurement_snapshots: snapshots } : {}),
  };
}

/**
 * The criterion translations of the tree (translations/, ADR-167 of the platform), one entry
 * per translated field of a criterion the active method has, each with the English of its own
 * method version (`source_text`): a newer method version that changed the English leaves the
 * translation visibly stale. A tree without translations bundles none, so older bundles stay
 * byte-identical.
 */
export function bundleTranslations(content: Content): BundleMethodTranslation[] {
  const active = content.active?.data;
  if (active === undefined) return [];
  const out: BundleMethodTranslation[] = [];
  for (const language of [...content.translations.keys()].sort(compareText)) {
    const { data } = content.translations.get(language) as Loaded<MethodTranslations>;
    const from = content.methods.get(data.method_version)?.data;
    if (from === undefined) continue;
    for (const category of Object.keys(data.catalogues).sort(compareText)) {
      if (!Object.hasOwn(active.catalogues, category)) continue;
      const current = new Set(catalogueOf(active, category).criteria.map((c) => c.id));
      const english = new Map(catalogueOf(from, category).criteria.map((c) => [c.id, c]));
      const criteria = data.catalogues[category] ?? {};
      for (const criterion of Object.keys(criteria).sort(compareText)) {
        const translation = criteria[criterion];
        const source = english.get(criterion);
        if (translation === undefined || source === undefined || !current.has(criterion)) continue;
        for (const field of [...CRITERION_TRANSLATION_FIELDS].sort(compareText)) {
          const text = translation[field];
          if (text === undefined) continue;
          out.push({
            language: data.language,
            category,
            criterion,
            field,
            text,
            state: translation.state,
            source_text:
              field === 'short_name'
                ? source.name
                : field === 'high_means'
                  ? source.description
                  : source[field],
          });
        }
      }
    }
  }
  return out;
}

/** The bundle object for a valid tree. */
export function buildBundle(options: BundleOptions): Bundle {
  const content = loadValidTree(options.root);
  const tag = resolveTag(options);
  const scores = scoreContent(content);
  if (tag.startsWith('method-v') && tag !== `method-v${scores.method_version}`) {
    throw new BundleError(
      `tag ${tag} does not match the active method version ${scores.method_version}`,
    );
  }
  const changeFiles = releaseChangeFiles(content, tag, options.since);
  const changes = content.changes
    .filter((entry) => changeFiles.has(entry.file))
    .sort((a, b) => compareText(a.file, b.file))
    .flatMap((entry) => entry.data.map((change) => ({ ...change, sources: [...change.sources] })));

  const categories: Bundle['categories'] = {};
  for (const [id, category] of Object.entries(scores.categories)) {
    const products: Bundle['categories'][string]['products'] = {};
    for (const [productId, product] of Object.entries(category.products)) {
      products[productId] = {
        scores: product.scores,
        overall_default: product.overall_default,
        confidence: product.confidence,
        overall_confidence: product.overall_confidence,
        retired: product.retired,
        ...(product.not_applicable === undefined ? {} : { not_applicable: product.not_applicable }),
      };
    }
    categories[id] = {
      default_weights: category.default_weights,
      frontier: category.frontier,
      products,
    };
  }

  const scored = new Set(Object.values(categories).flatMap((entry) => Object.keys(entry.products)));
  const library = buildLibrary(content, scored);

  const checksums: Record<string, string> = {};
  for (const file of content.files) {
    checksums[file] = `sha256:${sha256Hex(readFileSync(join(content.root, file)))}`;
  }

  const bundle = {
    tag,
    method_version: scores.method_version,
    scoring_version: scores.scoring_version,
    generated_at: resolveGeneratedAt(options),
    licence: DATA_LICENCE,
    rules: scores.rules,
    categories,
    changes,
    library,
    checksums,
  };
  parseBundle(bundle, 'bundle.json');
  return bundle;
}

export interface BundleFiles {
  readonly bundle: string;
  readonly sums: string;
}

/** bundle.json and SHA256SUMS (`sha256sum -c` format) as text. */
export function renderBundle(bundle: Bundle): BundleFiles {
  const text = serialise(bundle);
  return { bundle: text, sums: `${sha256Hex(text)}  bundle.json\n` };
}

export function writeBundle(options: BundleOptions & { readonly outDir: string }): BundleFiles {
  const files = renderBundle(buildBundle(options));
  mkdirSync(options.outDir, { recursive: true });
  writeFileSync(join(options.outDir, 'bundle.json'), files.bundle);
  writeFileSync(join(options.outDir, 'SHA256SUMS'), files.sums);
  return files;
}
