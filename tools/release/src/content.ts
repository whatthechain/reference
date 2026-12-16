// Loads a reference tree and checks it: every file against its schema, then referential integrity
// across files. Every problem is an Issue with the file (relative to the root) and a JSON path, so
// `pnpm validate` can list them all at once instead of stopping at the first.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isMap, isScalar, isSeq, parse, parseDocument, Scalar } from 'yaml';
import { compareProductIds, type ProductInput } from '@whatthechain/scoring';
import {
  CHANGES_FILE,
  countryRowIssues,
  parseCountryCatalogue,
  parseCountryEvents,
  parseCountryFacts,
  parseCountryRow,
  parseCountrySharedRecord,
  sharedRecordIssues,
  sharedRefIssues,
  type CountryCatalogue,
  type CountryEventsFile,
  type CountryFactsFile,
  type CountryRow,
  type CountrySharedRecord,
  basisIssues,
  reasonsIssues,
  catalogueOf,
  deskOnlyIssues,
  DISPUTE_DECISION_FILE,
  entityProductRefs,
  fileEvidence,
  MINUTES_FILE,
  compareSemver,
  formatPath,
  parseAssessment,
  parseCategory,
  parseChanges,
  parseCommitteeDocument,
  parseCommitteeFrontMatter,
  parseEvidence,
  parseEvents,
  parseConflictEntry,
  parseMeasurement,
  parseMeasurementProtocol,
  parseOffer,
  parseTraffic,
  parseLicenceRegimes,
  parseLicenceServices,
  parseMethodTranslations,
  parseMethodVersion,
  parseProduct,
  parseSource,
  parseWordingList,
  productFactEvidence,
  catalogueSourceRefs,
  entityRegisterRefs,
  licenceCatalogueIssues,
  type LicenceRegimesFile,
  type LicenceServicesFile,
  offerDeskIssues,
  offerEvidence,
  orderSizeIssues,
  protocolKind,
  SchemaError,
  type SchemaIssue,
  toProductInput,
  trackerIssues,
  type Assessment,
  type Category,
  type ChangeEntry,
  type CommitteeDocument,
  type EvidenceFile,
  type EventsFile,
  QUOTED_DATE_MESSAGE,
  type ConflictEntry,
  type MeasurementFile,
  type MeasurementProtocol,
  type MethodTranslations,
  type MethodVersion,
  type OfferFile,
  type Product,
  type Source,
  type TrafficFile,
  type WordingList,
  wordingListFile,
} from '@whatthechain/scoring/schemas';

export interface Issue {
  /** Path relative to the root, forward slashes. */
  readonly file: string;
  /** JSON path inside the file (`criteria.security.evidence[0]`), `(file)` for the file itself. */
  readonly path: string;
  readonly message: string;
}

export const formatIssue = (issue: Issue) => `${issue.file}: ${issue.path}: ${issue.message}`;

/** Code-unit order: the same in every runtime and locale. */
export const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The directories a release is built from. Everything else (fixtures/, golden/, packages/, tools/,
 * docs/) never enters a bundle. The glossary, incidents, the matrix and the institutions and market
 * symbol registers are content and live in the editorial repository (ADR-162 of the platform).
 */
export const CONTENT_DIRS = [
  'categories',
  'changes',
  'committee',
  'countries',
  'licences',
  'measurements',
  'method',
  'products',
  'registers',
  'sources',
  'translations',
  'wording',
] as const;

/**
 * Content that moved to the editorial repository (ADR-161 and ADR-162 of the platform, 2026-10-28):
 * a release refuses a tree that still holds any of it.
 */
export const MOVED_DIRS = [
  'glossary',
  'incidents',
  'matrix',
  'registers/institutions',
  'registers/market-symbols',
] as const;

export interface Loaded<T> {
  readonly file: string;
  readonly data: T;
}

export interface ProductEntry {
  readonly id: string;
  readonly dir: string;
  readonly product: Loaded<Product>;
  /** Missing while the product is not assessed yet: it is then neither scored nor bundled. */
  readonly assessment: Loaded<Assessment> | undefined;
  readonly evidence: Loaded<EvidenceFile> | undefined;
  /** Dated events (events.yaml), optional. */
  readonly events: Loaded<EventsFile> | undefined;
  /** The traffic test summary (tests/traffic.yaml), optional. */
  readonly traffic: Loaded<TrafficFile> | undefined;
  /** What the product offers in its rated market (offer.yaml, PF-M1), optional. */
  readonly offer: Loaded<OfferFile> | undefined;
}

/** One jurisdiction of the country comparison (countries/<cc>/, ADR-193 of the platform). */
export interface CountryEntry {
  readonly id: string;
  readonly dir: string;
  readonly row: Loaded<CountryRow>;
  readonly facts: Loaded<CountryFactsFile> | undefined;
  readonly evidence: Loaded<EvidenceFile> | undefined;
  readonly events: Loaded<CountryEventsFile> | undefined;
}

export interface Content {
  readonly root: string;
  /** Every input file of a release, relative to the root, in code-unit order. */
  readonly files: readonly string[];
  readonly methods: ReadonlyMap<string, Loaded<MethodVersion>>;
  /** The highest method version (semver precedence); null when there is none. */
  readonly active: Loaded<MethodVersion> | null;
  readonly categories: ReadonlyMap<string, Loaded<Category>>;
  readonly products: ReadonlyMap<string, ProductEntry>;
  /** The sources a rating cites (evidence, changes); editorial sources live in the editorial repository. */
  readonly sources: ReadonlyMap<string, Loaded<Source>>;
  /** The conflict-of-interest register (registers/conflicts/, ADR-150 of the platform). */
  readonly conflicts: ReadonlyMap<string, Loaded<ConflictEntry>>;
  readonly changes: readonly Loaded<readonly ChangeEntry[]>[];
  /** Wording lists by file stem: `en` (language list), `en-GB` (per-jurisdiction list). */
  readonly wording: ReadonlyMap<string, Loaded<WordingList>>;
  /** Minutes and dispute decisions (committee/minutes/, committee/disputes/), in path order. */
  readonly committee: readonly Loaded<CommitteeDocument>[];
  /** The criterion translations (translations/<language>.yaml), by language. */
  readonly translations: ReadonlyMap<string, Loaded<MethodTranslations>>;
  /** Measurement protocols (measurements/<protocol>/protocol.yaml), by id. */
  readonly measurementProtocols: ReadonlyMap<string, Loaded<MeasurementProtocol>>;
  /**
   * Measurement files (measurements/<protocol>/<category>/<name>.yaml): series, snapshots or both,
   * in path order.
   */
  readonly measurements: readonly Loaded<MeasurementFile>[];
  /** The country comparison's catalogue (countries/catalogue.yaml); null when the tree has none. */
  readonly countryCatalogue: Loaded<CountryCatalogue> | null;
  /** The country rows (countries/<cc>/), by id. */
  readonly countries: ReadonlyMap<string, CountryEntry>;
  /** The shared records (countries/shared/<record>/facts.yaml), by record. */
  readonly countryShared: ReadonlyMap<string, Loaded<CountrySharedRecord>>;
  /** The licence catalogue (licences/regimes.yaml and services.yaml, PP-M4); null without it. */
  readonly licenceRegimes: Loaded<LicenceRegimesFile> | null;
  readonly licenceServices: Loaded<LicenceServicesFile> | null;
}

const isDir = (path: string) => existsSync(path) && statSync(path).isDirectory();

/** Every regular file below `dir` (relative to `root`), skipping dotfiles, in code-unit order. */
function walk(root: string, dir: string): string[] {
  if (!isDir(join(root, dir))) return [];
  const out: string[] = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(root, path));
    else if (entry.isFile()) out.push(path);
  }
  return out.sort(compareText);
}

/**
 * The input files of a release: every file under the content directories except README.md files
 * (repository documentation, not data).
 */
export function inputFiles(root: string): string[] {
  return CONTENT_DIRS.flatMap((dir) => walk(root, dir))
    .filter((path) => !path.endsWith('/README.md'))
    .sort(compareText);
}

/** Where method versions live: method/versions/, or method/ in flat fixture trees. */
function methodDir(root: string): string {
  return isDir(join(root, 'method', 'versions')) ? 'method/versions' : 'method';
}

/** `---` front matter `---` then the Markdown body (LF or CRLF line ends). */
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/;

const stem = (file: string) => file.slice(file.lastIndexOf('/') + 1).replace(/\.yaml$/, '');

class Collector {
  readonly issues: Issue[] = [];
  /** Reported by `validate` but never failing it (a rule the desk's backfill has not reached). */
  readonly warnings: Issue[] = [];
  readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  add(file: string, path: string, message: string): void {
    this.issues.push({ file, path, message });
  }

  warn(file: string, path: string, message: string): void {
    this.warnings.push({ file, path, message });
  }

  /**
   * Reads a committee document: YAML front matter between `---` lines, then the Markdown text. The
   * sha256 is of the whole file, as in the bundle's checksums. Null (with issues) when not valid.
   */
  readDocument(file: string): CommitteeDocument | null {
    const bytes = readFileSync(join(this.root, file));
    const match = FRONT_MATTER.exec(bytes.toString('utf8'));
    if (!match) {
      this.add(file, '(file)', 'must start with YAML front matter between --- lines');
      return null;
    }
    let data: unknown;
    try {
      data = parse(match[1] ?? '');
    } catch (error) {
      const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
      this.add(file, '(front matter)', `invalid YAML: ${message ?? ''}`);
      return null;
    }
    try {
      const front = parseCommitteeFrontMatter(data, file);
      return parseCommitteeDocument(
        {
          path: file,
          ...front,
          body: match[2] ?? '',
          sha256: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
        },
        file,
      );
    } catch (error) {
      if (!(error instanceof SchemaError)) throw error;
      for (const issue of error.issues) this.add(file, issue.path, issue.message);
      return null;
    }
  }

  /**
   * Reads and parses a YAML file; null (with issues recorded) when it is not valid. With
   * `research`, desk-only fields and natural persons are refused by name before the schema runs
   * (`deskOnlyIssues`, or the given check: `offerDeskIssues` for an offer).
   */
  read<T>(
    file: string,
    parser: (input: unknown, source?: string) => T,
    research: boolean | ((input: unknown) => SchemaIssue[]) = false,
    raw?: (text: string) => SchemaIssue[],
  ): T | null {
    let data: unknown;
    let text = '';
    try {
      text = readFileSync(join(this.root, file), 'utf8');
      data = parse(text);
    } catch (error) {
      const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
      this.add(file, '(file)', `invalid YAML: ${message ?? ''}`);
      return null;
    }
    if (research !== false) {
      const leaked = research === true ? deskOnlyIssues(data) : research(data);
      for (const issue of leaked) this.add(file, issue.path, issue.message);
      if (leaked.length > 0) return null;
    }
    // Checks on the YAML text itself (quoting); the schema still runs and reports its own issues.
    const plain = raw?.(text) ?? [];
    for (const issue of plain) this.add(file, issue.path, issue.message);
    try {
      const parsed = parser(data, file);
      return plain.length > 0 ? null : parsed;
    } catch (error) {
      if (!(error instanceof SchemaError)) throw error;
      for (const issue of error.issues) this.add(file, issue.path, issue.message);
      return null;
    }
  }
}

/**
 * An event's `start` and `end` must be quoted in events.yaml: unquoted, `2021` is a number and
 * `2021-05-14` only stays a string by the YAML version's grace, so neither is accepted. A number is
 * left to the schema (same message); this catches the plain scalars that parse as strings.
 */
export function unquotedEventDates(text: string): SchemaIssue[] {
  const events = parseDocument(text).get('events', true);
  if (!isSeq(events)) return [];
  return events.items.flatMap((item, index) =>
    isMap(item)
      ? (['start', 'end'] as const).flatMap((key) => {
          const node = item.get(key, true);
          return isScalar(node) && node.type === Scalar.PLAIN && typeof node.value === 'string'
            ? [{ path: formatPath(['events', index, key]), message: QUOTED_DATE_MESSAGE }]
            : [];
        })
      : [],
  );
}

/** Parses every file of the tree; the issues are schema, layout and file-name problems. */
function load(root: string, out: Collector) {
  const files = inputFiles(root);
  const known = new Set<string>();
  const expect = (file: string) => known.add(file);

  const methods = new Map<string, Loaded<MethodVersion>>();
  const mdir = methodDir(root);
  const yamlIn = (dir: string) =>
    files.filter((f) => f.startsWith(`${dir}/`) && !f.slice(dir.length + 1).includes('/'));
  for (const file of yamlIn(mdir).filter((f) => f.endsWith('.yaml'))) {
    expect(file);
    const data = out.read(file, parseMethodVersion);
    if (data === null) continue;
    if (data.version !== stem(file)) {
      out.add(file, 'version', `must match the file name (${stem(file)})`);
      continue;
    }
    methods.set(data.version, { file, data });
  }
  // A missing method/CHANGELOG.md or methodology.md is not this tool's concern; they are inputs.
  for (const file of files.filter((f) => f.startsWith('method/') && !f.endsWith('.yaml'))) {
    expect(file);
  }
  // The criterion translations, one file per language (ADR-167 of the platform).
  const translations = new Map<string, Loaded<MethodTranslations>>();
  for (const file of yamlIn('translations').filter((f) => f.endsWith('.yaml'))) {
    expect(file);
    const data = out.read(file, parseMethodTranslations);
    if (data === null) continue;
    if (data.language !== stem(file)) {
      out.add(file, 'language', `must match the file name (${stem(file)})`);
      continue;
    }
    translations.set(data.language, { file, data });
  }
  const active =
    [...methods.values()].sort((a, b) => compareSemver(b.data.version, a.data.version))[0] ?? null;

  const byId = <T extends { id: string }>(
    dir: string,
    parser: (input: unknown, source?: string) => T,
  ) => {
    const map = new Map<string, Loaded<T>>();
    for (const file of yamlIn(dir).filter((f) => f.endsWith('.yaml'))) {
      expect(file);
      const data = out.read(file, parser);
      if (data === null) continue;
      if (data.id !== stem(file)) {
        out.add(file, 'id', `must match the file name (${stem(file)})`);
        continue;
      }
      map.set(data.id, { file, data });
    }
    return map;
  };
  const categories = byId('categories', parseCategory);
  const sources = byId('sources', parseSource);
  const conflicts = byId('registers/conflicts', parseConflictEntry);

  const wording = new Map<string, Loaded<WordingList>>();
  for (const file of yamlIn('wording').filter((f) => f.endsWith('.yaml'))) {
    expect(file);
    const data = out.read(file, parseWordingList);
    if (data === null) continue;
    // A language list is <locale>.yaml; a per-jurisdiction list (ADR-140 of the platform) is
    // <locale>-<jurisdiction>.yaml and applies in addition to its language list.
    const expected = wordingListFile(data).replace(/\.yaml$/, '');
    if (expected !== stem(file)) {
      const field = data.jurisdiction === undefined ? 'locale' : 'jurisdiction';
      out.add(file, field, `must match the file name (${stem(file)})`);
      continue;
    }
    wording.set(expected, { file, data });
  }
  for (const [key, { file, data }] of wording) {
    if (data.jurisdiction !== undefined && !wording.has(data.locale)) {
      out.add(file, 'locale', `has no language list wording/${data.locale}.yaml (${key})`);
    }
  }

  const changes: Loaded<readonly ChangeEntry[]>[] = [];
  for (const file of yamlIn('changes').filter((f) => f.endsWith('.yaml'))) {
    expect(file);
    if (!CHANGES_FILE.test(file)) {
      out.add(file, '(file)', 'must be named changes/<YYYY-MM-DD>-<slug>.yaml');
    }
    const data = out.read(file, parseChanges);
    if (data !== null) changes.push({ file, data: data.changes });
  }

  // Minutes and dispute decisions. Other Markdown directly under committee/ (rules of procedure)
  // is an input file but not a committee document.
  const committee: Loaded<CommitteeDocument>[] = [];
  for (const file of files.filter((f) => /^committee\/(?:minutes|disputes)\//.test(f))) {
    expect(file);
    if (!MINUTES_FILE.test(file) && !DISPUTE_DECISION_FILE.test(file)) {
      out.add(
        file,
        '(file)',
        'must be committee/minutes/<YYYY-MM-DD>[-<slug>].md or committee/disputes/<dispute id>.md',
      );
      continue;
    }
    const data = out.readDocument(file);
    if (data !== null) committee.push({ file, data });
  }

  const products = new Map<string, ProductEntry>();
  const productFile =
    /^products\/([^/]+)\/([^/]+)\/(?:product|assessment|evidence|events|offer|tests\/traffic)\.yaml$/;
  const dirs = new Set<string>();
  for (const file of files.filter((f) => f.startsWith('products/'))) {
    const match = productFile.exec(file);
    if (match) {
      expect(file);
      dirs.add(`products/${match[1] ?? ''}/${match[2] ?? ''}`);
    }
  }
  for (const dir of [...dirs].sort(compareText)) {
    const id = dir.slice('products/'.length);
    const productPath = `${dir}/product.yaml`;
    if (!files.includes(productPath)) {
      out.add(productPath, '(file)', 'missing: every product directory needs a product.yaml');
      continue;
    }
    const product = out.read(productPath, parseProduct, true);
    const assessmentPath = `${dir}/assessment.yaml`;
    const evidencePath = `${dir}/evidence.yaml`;
    const eventsPath = `${dir}/events.yaml`;
    const trafficPath = `${dir}/tests/traffic.yaml`;
    const offerPath = `${dir}/offer.yaml`;
    const assessment = files.includes(assessmentPath)
      ? out.read(assessmentPath, parseAssessment, true)
      : undefined;
    const evidence = files.includes(evidencePath)
      ? out.read(evidencePath, parseEvidence)
      : undefined;
    const events = files.includes(eventsPath)
      ? out.read(eventsPath, parseEvents, true, unquotedEventDates)
      : undefined;
    const traffic = files.includes(trafficPath)
      ? out.read(trafficPath, parseTraffic, true)
      : undefined;
    const offer = files.includes(offerPath)
      ? out.read(offerPath, parseOffer, offerDeskIssues)
      : undefined;
    if (product === null) continue;
    if (product.id !== id) {
      out.add(productPath, 'id', `must match the directory (${id})`);
      continue;
    }
    products.set(id, {
      id,
      dir,
      product: { file: productPath, data: product },
      assessment: assessment ? { file: assessmentPath, data: assessment } : undefined,
      evidence: evidence ? { file: evidencePath, data: evidence } : undefined,
      events: events ? { file: eventsPath, data: events } : undefined,
      traffic: traffic ? { file: trafficPath, data: traffic } : undefined,
      offer: offer ? { file: offerPath, data: offer } : undefined,
    });
  }

  // Measurements (RD-M1, PF-M1): measurements/<protocol>/protocol.yaml and one file per product,
  // measurements/<protocol>/<category>/<name>.yaml, with series, snapshots or both.
  const measurementProtocols = new Map<string, Loaded<MeasurementProtocol>>();
  const measurements: Loaded<MeasurementFile>[] = [];
  const protocolFile = /^measurements\/([^/]+)\/protocol\.yaml$/;
  const seriesFile = /^measurements\/([^/]+)\/([^/]+)\/([^/]+)\.yaml$/;
  for (const file of files.filter((f) => f.startsWith('measurements/'))) {
    const protocol = protocolFile.exec(file);
    const series = seriesFile.exec(file);
    if (protocol) {
      expect(file);
      const data = out.read(file, parseMeasurementProtocol, true);
      if (data === null) continue;
      if (data.id !== protocol[1]) {
        out.add(file, 'id', `must match the directory (${protocol[1] ?? ''})`);
        continue;
      }
      measurementProtocols.set(data.id, { file, data });
    } else if (series) {
      expect(file);
      const data = out.read(file, parseMeasurement, true);
      if (data === null) continue;
      const productId = `${series[2] ?? ''}/${series[3] ?? ''}`;
      if (data.protocol !== series[1]) {
        out.add(file, 'protocol', `must match the directory (${series[1] ?? ''})`);
        continue;
      }
      if (data.product_id !== productId) {
        out.add(file, 'product_id', `must match the path (${productId})`);
        continue;
      }
      measurements.push({ file, data });
    }
  }

  // The country comparison (ADR-193 of the platform): countries/catalogue.yaml and one directory
  // per row, countries/<cc>/{row,facts,evidence,events}.yaml.
  let countryCatalogue: Loaded<CountryCatalogue> | null = null;
  if (files.includes('countries/catalogue.yaml')) {
    expect('countries/catalogue.yaml');
    const data = out.read('countries/catalogue.yaml', parseCountryCatalogue);
    if (data !== null) countryCatalogue = { file: 'countries/catalogue.yaml', data };
  }
  const countries = new Map<string, CountryEntry>();
  const countryFile = /^countries\/([^/]+)\/(?:row|facts|evidence|events)\.yaml$/;
  const countryDirs = new Set<string>();
  for (const file of files.filter((f) => f.startsWith('countries/'))) {
    const match = countryFile.exec(file);
    if (match) {
      expect(file);
      countryDirs.add(`countries/${match[1] ?? ''}`);
    }
  }
  for (const dir of [...countryDirs].sort(compareText)) {
    const rowPath = `${dir}/row.yaml`;
    if (!files.includes(rowPath)) {
      out.add(rowPath, '(file)', 'missing: every country directory needs a row.yaml');
      continue;
    }
    const row = out.read(rowPath, parseCountryRow, true);
    const optional = <T>(
      name: string,
      parser: (input: unknown, source?: string) => T,
      quoted = false,
    ) => {
      const path = `${dir}/${name}.yaml`;
      if (!files.includes(path)) return undefined;
      const data = out.read(path, parser, true, quoted ? unquotedEventDates : undefined);
      return data === null ? undefined : { file: path, data };
    };
    const facts = optional('facts', parseCountryFacts);
    const evidence = optional('evidence', parseEvidence);
    const events = optional('events', parseCountryEvents, true);
    if (row === null) continue;
    if (row.id !== dir) {
      out.add(rowPath, 'id', `must match the directory (${dir})`);
      continue;
    }
    countries.set(row.id, {
      id: row.id,
      dir,
      row: { file: rowPath, data: row },
      facts,
      evidence,
      events,
    });
  }
  // Shared records (data model of 2026-12-09, §4): countries/shared/<record>/facts.yaml.
  const countryShared = new Map<string, Loaded<CountrySharedRecord>>();
  const sharedFile = /^countries\/shared\/([^/]+)\/facts\.yaml$/;
  for (const file of files) {
    const match = sharedFile.exec(file);
    if (match === null) continue;
    expect(file);
    const data = out.read(file, parseCountrySharedRecord, true);
    if (data === null) continue;
    if (data.record !== match[1])
      out.add(file, 'record', `must match the directory (${match[1] ?? ''})`);
    else countryShared.set(data.record, { file, data });
  }
  if (
    (countries.size > 0 || countryShared.size > 0) &&
    countryCatalogue === null &&
    !files.includes('countries/catalogue.yaml')
  ) {
    out.add('countries/catalogue.yaml', '(file)', 'missing: country rows need the catalogue');
  }

  // The licence catalogue (PP-M4): both files or neither.
  const catalogueFile = <T>(file: string, parser: (input: unknown, source?: string) => T) => {
    if (!files.includes(file)) return null;
    expect(file);
    const data = out.read(file, parser);
    return data === null ? null : { file, data };
  };
  const licenceRegimes = catalogueFile('licences/regimes.yaml', parseLicenceRegimes);
  const licenceServices = catalogueFile('licences/services.yaml', parseLicenceServices);
  for (const [file, other] of [
    ['licences/regimes.yaml', 'licences/services.yaml'],
    ['licences/services.yaml', 'licences/regimes.yaml'],
  ] as const) {
    if (files.includes(other) && !files.includes(file)) {
      out.add(file, '(file)', `missing: the catalogue needs both files (${other} is there)`);
    }
  }

  const moved = (file: string) => MOVED_DIRS.some((dir) => file.startsWith(`${dir}/`));
  for (const file of files) {
    if (known.has(file) || file.endsWith('.md') || moved(file)) continue;
    out.add(file, '(file)', 'unexpected file in the reference tree');
  }
  for (const dir of MOVED_DIRS) {
    if (walk(root, dir).length > 0) {
      out.add(dir, '(directory)', 'moved to the editorial repository (ADR-162 of the platform)');
    }
  }

  return {
    root,
    files,
    methods,
    active,
    categories,
    products,
    sources,
    conflicts,
    changes,
    wording,
    committee,
    translations,
    measurementProtocols,
    measurements,
    countryCatalogue,
    countries,
    countryShared,
    licenceRegimes,
    licenceServices,
  } satisfies Content;
}

/** Referential integrity across files. */
function checkReferences(content: Content, out: Collector): void {
  const { active, categories, sources, products } = content;
  const source = (file: string, path: string, id: string) => {
    if (!sources.has(id)) out.add(file, path, `unknown source ${JSON.stringify(id)}`);
  };
  // The licence catalogue (PP-M4): its sources, and an empty one without the files, so a
  // licence in a tree without them is reported as not in the catalogue.
  const catalogue = {
    regimes: content.licenceRegimes?.data.regimes ?? [],
    services: content.licenceServices?.data.services ?? [],
  };
  const catalogueRefs = [
    ...(content.licenceRegimes === null
      ? []
      : catalogueSourceRefs(content.licenceRegimes.data.regimes, 'regimes').map((ref) => ({
          file: content.licenceRegimes?.file ?? '',
          ref,
        }))),
    ...(content.licenceServices === null
      ? []
      : catalogueSourceRefs(content.licenceServices.data.services, 'services').map((ref) => ({
          file: content.licenceServices?.file ?? '',
          ref,
        }))),
  ];
  for (const { file, ref } of catalogueRefs) source(file, formatPath(ref.path), ref.id);
  const today = new Date().toISOString().slice(0, 10);

  if (content.methods.size === 0) {
    out.add(methodDir(content.root), '(file)', 'no method version found');
  }
  for (const { file, data } of content.methods.values()) {
    for (const category of Object.keys(data.catalogues)) {
      if (!categories.has(category)) {
        out.add(file, `catalogues.${category}`, `no categories/${category}.yaml`);
      }
    }
  }

  // A translation names its method version, and every criterion it translates is in it.
  for (const { file, data } of content.translations.values()) {
    const version = content.methods.get(data.method_version);
    if (version === undefined) {
      out.add(file, 'method_version', `no method version ${data.method_version}`);
      continue;
    }
    for (const [category, criteria] of Object.entries(data.catalogues)) {
      if (!Object.hasOwn(version.data.catalogues, category)) {
        out.add(
          file,
          `catalogues.${category}`,
          `no catalogue ${JSON.stringify(category)} in method ${data.method_version}`,
        );
        continue;
      }
      const ids = new Set(catalogueOf(version.data, category).criteria.map((c) => c.id));
      for (const criterion of Object.keys(criteria)) {
        if (!ids.has(criterion)) {
          out.add(
            file,
            `catalogues.${category}.${criterion}`,
            `no criterion ${JSON.stringify(criterion)} in ${category} of method ${data.method_version}`,
          );
        }
      }
    }
  }

  for (const entry of products.values()) {
    const { product, assessment, evidence } = entry;
    const category = product.data.category;
    if (!categories.has(category)) {
      out.add(product.file, 'category', `unknown category ${JSON.stringify(category)}`);
    }
    if (active !== null && !Object.hasOwn(active.data.catalogues, category)) {
      out.add(
        product.file,
        'category',
        `category ${JSON.stringify(category)} is not in the active method version ${active.data.version}`,
      );
    }
    const evidenceIds = new Set(evidence?.data.items.map((item) => item.id) ?? []);
    if (evidence !== undefined) {
      if (evidence.data.product_id !== entry.id) {
        out.add(evidence.file, 'product_id', `must be ${entry.id}`);
      }
      evidence.data.items.forEach((item, i) =>
        item.sources.forEach((id, j) =>
          source(evidence.file, `items[${String(i)}].sources[${String(j)}]`, id),
        ),
      );
    }
    const unknownEvidence = (
      file: string,
      refs: { id: string; path: readonly PropertyKey[] }[],
    ) => {
      for (const ref of refs) {
        if (!evidenceIds.has(ref.id)) {
          out.add(
            file,
            formatPath(ref.path),
            `unknown evidence id ${JSON.stringify(ref.id)} (not in ${entry.dir}/evidence.yaml)`,
          );
        }
      }
    };
    unknownEvidence(product.file, productFactEvidence(product.data));
    // PP-M4: registers in the source register, licences in the catalogue, searches not ahead.
    for (const ref of entityRegisterRefs(product.data.entities)) {
      source(product.file, formatPath(ref.path), ref.id);
    }
    for (const issue of licenceCatalogueIssues(product.data.entities, catalogue)) {
      if (issue.level === 'warning') out.warn(product.file, formatPath(issue.path), issue.message);
      else out.add(product.file, formatPath(issue.path), issue.message);
    }
    (product.data.entities?.contracting ?? []).forEach((entry, e) =>
      (entry.register_checks ?? []).forEach((check, c) => {
        if (check.checked_on > today) {
          out.add(
            product.file,
            formatPath(['entities', 'contracting', e, 'register_checks', c, 'checked_on']),
            `${check.checked_on} is in the future`,
          );
        }
      }),
    );
    for (const ref of entityProductRefs(product.data.entities)) {
      const target = products.get(ref.product);
      if (target === undefined && content.files.includes(`products/${ref.product}/product.yaml`)) {
        continue; // its own product.yaml failed and is reported there
      }
      if (target === undefined) {
        out.add(
          product.file,
          formatPath(ref.path),
          `unknown product ${JSON.stringify(ref.product)}`,
        );
      } else if (target.assessment === undefined) {
        out.add(
          product.file,
          formatPath(ref.path),
          `product ${JSON.stringify(ref.product)} is not assessed, so no release carries it`,
        );
      }
    }
    for (const file of [entry.events, entry.traffic]) {
      if (file === undefined) continue;
      if (file.data.product_id !== entry.id)
        out.add(file.file, 'product_id', `must be ${entry.id}`);
      unknownEvidence(file.file, fileEvidence(file.data));
    }
    if (entry.events !== undefined) {
      // LEGAL_REVIEW(source-licences): a tracker's figures are used only under its stated licence.
      const items = new Map(evidence?.data.items.map((item) => [item.id, item.sources]) ?? []);
      for (const issue of trackerIssues(
        entry.events.data,
        (id) => items.get(id),
        (id) => sources.get(id)?.data.licence,
      )) {
        out.add(entry.events.file, formatPath(issue.path), issue.message);
      }
    }
    if (entry.offer !== undefined) {
      const { file, data } = entry.offer;
      if (data.product_id !== entry.id) out.add(file, 'product_id', `must be ${entry.id}`);
      unknownEvidence(file, offerEvidence(data));
      if (assessment === undefined) {
        // A product whose assessment.yaml is present but invalid is reported there.
        if (!content.files.includes(`${entry.dir}/assessment.yaml`)) {
          out.add(file, '(file)', 'the product has no assessment, so no release carries its offer');
        }
      } else if (assessment.data.rated_for !== data.market) {
        out.add(
          file,
          'market',
          `must be the assessment's rated_for (${assessment.data.rated_for ?? 'none'})`,
        );
      }
    }
    if (assessment === undefined) continue;
    const ratedFor = assessment.data.rated_for;
    if (ratedFor !== undefined && !product.data.availability.includes(ratedFor)) {
      out.add(
        assessment.file,
        'rated_for',
        product.data.availability.length === 0
          ? `the product has no availability, so it cannot be rated for ${ratedFor}`
          : `must be one of the product's availability codes (${product.data.availability.join(', ')})`,
      );
    }
    if (active !== null && Object.hasOwn(active.data.catalogues, category)) {
      for (const criterion of catalogueOf(active.data, category).criteria) {
        if (!Object.hasOwn(assessment.data.criteria, criterion.id)) continue;
        const value = assessment.data.criteria[criterion.id];
        if (value === undefined) continue;
        for (const issue of basisIssues(criterion, value, ['criteria', criterion.id])) {
          out.add(assessment.file, formatPath(issue.path), issue.message);
        }
        for (const issue of reasonsIssues(criterion, value, ['criteria', criterion.id])) {
          const report = issue.level === 'warning' ? out.warn : out.add;
          report.call(out, assessment.file, formatPath(issue.path), issue.message);
        }
      }
    }
    for (const [criterion, value] of Object.entries(assessment.data.criteria)) {
      (value.evidence ?? []).forEach((id, i) => {
        if (!evidenceIds.has(id)) {
          const path = formatPath(['criteria', criterion, 'evidence', i]);
          out.add(
            assessment.file,
            path,
            `unknown evidence id ${JSON.stringify(id)} (not in ${entry.dir}/evidence.yaml)`,
          );
        }
      });
    }
    if (active === null || !Object.hasOwn(active.data.catalogues, category)) continue;
    try {
      toProductInput(product.data, assessment.data, active.data);
    } catch (error) {
      if (!(error instanceof SchemaError)) throw error;
      for (const issue of error.issues) {
        const message =
          issue.path === 'method_version'
            ? `${issue.message} (the active method version)`
            : issue.message;
        out.add(assessment.file, issue.path, message);
      }
    }
  }

  checkCountries(content, out);

  for (const { file, data } of content.measurements) {
    const protocol = content.measurementProtocols.get(data.protocol);
    if (protocol === undefined) {
      out.add(file, 'protocol', `no measurements/${data.protocol}/protocol.yaml`);
    } else {
      if (protocol.data.version !== data.protocol_version) {
        out.add(
          file,
          'protocol_version',
          `must be the protocol's version (${protocol.data.version})`,
        );
      }
      const kind = protocolKind(protocol.data);
      if (kind === 'series' && data.snapshots !== undefined) {
        out.add(file, 'snapshots', `protocol ${data.protocol} is a series protocol: no snapshots`);
      }
      if (kind === 'snapshot' && data.snapshots === undefined) {
        out.add(file, '(file)', `protocol ${data.protocol} takes snapshots: the file has none`);
      }
      for (const issue of orderSizeIssues(data, protocol.data)) {
        out.add(file, formatPath(issue.path), issue.message);
      }
    }
    // A product whose own product.yaml failed is reported there, not again here.
    const productFile = `products/${data.product_id}/product.yaml`;
    if (!products.has(data.product_id) && !content.files.includes(productFile)) {
      out.add(file, 'product_id', `unknown product ${JSON.stringify(data.product_id)}`);
    }
  }

  for (const { file, data } of content.changes) {
    data.forEach((change, i) => {
      const at = (key: string) => `changes[${String(i)}].${key}`;
      change.sources.forEach((id, j) => source(file, `${at('sources')}[${String(j)}]`, id));
      const entry = products.get(change.product);
      if (entry === undefined) {
        out.add(file, at('product'), `unknown product ${JSON.stringify(change.product)}`);
        return;
      }
      if (active === null || !Object.hasOwn(active.data.catalogues, entry.product.data.category)) {
        return;
      }
      const criteria = catalogueOf(active.data, entry.product.data.category).criteria;
      if (!criteria.some((criterion) => criterion.id === change.criterion)) {
        out.add(
          file,
          at('criterion'),
          `unknown criterion ${JSON.stringify(change.criterion)} for ${entry.product.data.category}`,
        );
      }
    });
  }
}

/** The country rows against the catalogue, their own files and the source register. */
function checkCountries(content: Content, out: Collector): void {
  const shared = new Map([...content.countryShared].map(([record, file]) => [record, file.data]));
  for (const { file, data } of content.countryShared.values()) {
    data.evidence.forEach((item, index) =>
      item.sources.forEach((id, i) => {
        if (!content.sources.has(id))
          out.add(
            file,
            formatPath(['evidence', index, 'sources', i]),
            `unknown source ${JSON.stringify(id)}`,
          );
      }),
    );
    if (content.countryCatalogue === null) continue;
    for (const issue of sharedRecordIssues(content.countryCatalogue.data, data))
      out.add(file, formatPath(issue.path), issue.message);
  }
  for (const entry of content.countries.values()) {
    const { facts, evidence, events } = entry;
    for (const name of ['facts', 'evidence'] as const) {
      const path = `${entry.dir}/${name}.yaml`;
      // A file that is present but invalid is reported by its own schema issues.
      if (!content.files.includes(path))
        out.add(path, '(file)', `missing: every country row needs ${name}.yaml`);
    }
    for (const file of [facts, evidence, events]) {
      if (file !== undefined && file.data.product_id !== entry.id)
        out.add(file.file, 'product_id', `must be ${entry.id}`);
    }
    for (const item of evidence?.data.items ?? []) {
      item.sources.forEach((id, i) => {
        if (!content.sources.has(id)) {
          out.add(
            evidence!.file,
            formatPath(['items', evidence!.data.items.indexOf(item), 'sources', i]),
            `unknown source ${JSON.stringify(id)}`,
          );
        }
      });
    }
    if (facts === undefined || evidence === undefined || content.countryCatalogue === null)
      continue;
    const items = new Map(evidence.data.items.map((item) => [item.id, item.sources]));
    for (const issue of sharedRefIssues(facts.data, shared))
      out.add(facts.file, formatPath(issue.path), issue.message);
    for (const issue of countryRowIssues(
      content.countryCatalogue.data,
      facts.data,
      (id) => items.get(id),
      events?.data,
      entry.row.data.depth,
    )) {
      const [head, ...rest] = issue.path;
      if (head === 'events' && events !== undefined)
        out.add(events.file, formatPath(issue.path), issue.message);
      else out.add(facts.file, formatPath([head ?? '', ...rest]), issue.message);
    }
  }
}

export interface Checked {
  readonly content: Content;
  readonly issues: readonly Issue[];
  readonly warnings: readonly Issue[];
}

/** Loads and checks the tree under `root`. */
export function checkTree(root: string): Checked {
  const out = new Collector(root);
  const content = load(root, out);
  checkReferences(content, out);
  const byPlace = (a: Issue, b: Issue) =>
    compareText(a.file, b.file) || compareText(a.path, b.path) || compareText(a.message, b.message);
  return {
    content,
    issues: [...out.issues].sort(byPlace),
    warnings: [...out.warnings].sort(byPlace),
  };
}

/** Loads the tree and throws when it has any issue (score and bundle only run on valid trees). */
export function loadValidTree(root: string): Content {
  const { content, issues } = checkTree(root);
  if (issues.length > 0) {
    throw new ValidationError(issues);
  }
  return content;
}

export class ValidationError extends Error {
  override readonly name = 'ValidationError';
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    super(`${String(issues.length)} validation issue(s):\n${issues.map(formatIssue).join('\n')}`);
    this.issues = issues;
  }
}

/** The scoring inputs of one category, in product id order (assessed products only). */
export function productInputs(content: Content, category: string): ProductInput[] {
  const method = content.active?.data;
  if (method === undefined) return [];
  return [...content.products.values()]
    .filter((entry) => entry.product.data.category === category && entry.assessment !== undefined)
    .map((entry) =>
      toProductInput(entry.product.data, (entry.assessment as Loaded<Assessment>).data, method),
    )
    .sort((a, b) => compareProductIds(a.id, b.id));
}
