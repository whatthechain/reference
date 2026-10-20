// Loads a reference tree and checks it: every file against its schema, then referential integrity
// across files. Every problem is an Issue with the file (relative to the root) and a JSON path, so
// `pnpm validate` can list them all at once instead of stopping at the first.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { compareProductIds, type ProductInput } from '@whatthechain/scoring';
import {
  CHANGES_FILE,
  catalogueOf,
  DISPUTE_DECISION_FILE,
  MINUTES_FILE,
  compareSemver,
  formatPath,
  parseAssessment,
  parseCategory,
  parseChanges,
  parseCommitteeDocument,
  parseCommitteeFrontMatter,
  parseEvidence,
  parseGlossaryTerm,
  parseIncident,
  parseConflictEntry,
  parseInstitution,
  parseMarketSymbol,
  parseMatrix,
  parseMethodVersion,
  parseProduct,
  parseSource,
  parseWordingList,
  SchemaError,
  toProductInput,
  type Assessment,
  type Category,
  type ChangeEntry,
  type CommitteeDocument,
  type EvidenceFile,
  type ConflictEntry,
  type Institution,
  type MarketSymbol,
  type GlossaryTerm,
  type Incident,
  type Matrix,
  type MethodVersion,
  type Product,
  type Source,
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
 * docs/) never enters a bundle.
 */
export const CONTENT_DIRS = [
  'categories',
  'changes',
  'committee',
  'glossary',
  'incidents',
  'matrix',
  'method',
  'products',
  'registers',
  'sources',
  'wording',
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
  readonly terms: ReadonlyMap<string, Loaded<GlossaryTerm>>;
  readonly sources: ReadonlyMap<string, Loaded<Source>>;
  readonly incidents: ReadonlyMap<string, Loaded<Incident>>;
  /** The institutions register (registers/institutions/, ADR-105). */
  readonly institutions: ReadonlyMap<string, Loaded<Institution>>;
  /** The market symbols of the daily worker (registers/market-symbols/, ADR-108). */
  readonly marketSymbols: ReadonlyMap<string, Loaded<MarketSymbol>>;
  /** The conflict-of-interest register (registers/conflicts/, ADR-150 of the platform). */
  readonly conflicts: ReadonlyMap<string, Loaded<ConflictEntry>>;
  readonly matrices: ReadonlyMap<string, Loaded<Matrix>>;
  readonly changes: readonly Loaded<readonly ChangeEntry[]>[];
  /** Wording lists by file stem: `en` (language list), `en-GB` (per-jurisdiction list). */
  readonly wording: ReadonlyMap<string, Loaded<WordingList>>;
  /** Minutes and dispute decisions (committee/minutes/, committee/disputes/), in path order. */
  readonly committee: readonly Loaded<CommitteeDocument>[];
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
  readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  add(file: string, path: string, message: string): void {
    this.issues.push({ file, path, message });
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

  /** Reads and parses a YAML file; null (with issues recorded) when it is not valid. */
  read<T>(file: string, parser: (input: unknown, source?: string) => T): T | null {
    let data: unknown;
    try {
      data = parse(readFileSync(join(this.root, file), 'utf8'));
    } catch (error) {
      const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
      this.add(file, '(file)', `invalid YAML: ${message ?? ''}`);
      return null;
    }
    try {
      return parser(data, file);
    } catch (error) {
      if (!(error instanceof SchemaError)) throw error;
      for (const issue of error.issues) this.add(file, issue.path, issue.message);
      return null;
    }
  }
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
  const terms = byId('glossary/terms', parseGlossaryTerm);
  const sources = byId('sources', parseSource);
  const incidents = byId('incidents', parseIncident);
  const matrices = byId('matrix', parseMatrix);
  const institutions = byId('registers/institutions', parseInstitution);
  const marketSymbols = byId('registers/market-symbols', parseMarketSymbol);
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
  const productFile = /^products\/([^/]+)\/([^/]+)\/(product|assessment|evidence)\.yaml$/;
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
    const product = out.read(productPath, parseProduct);
    const assessmentPath = `${dir}/assessment.yaml`;
    const evidencePath = `${dir}/evidence.yaml`;
    const assessment = files.includes(assessmentPath)
      ? out.read(assessmentPath, parseAssessment)
      : undefined;
    const evidence = files.includes(evidencePath)
      ? out.read(evidencePath, parseEvidence)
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
    });
  }

  for (const file of files) {
    if (known.has(file) || file.endsWith('.md')) continue;
    out.add(file, '(file)', 'unexpected file in the reference tree');
  }

  return {
    root,
    files,
    methods,
    active,
    categories,
    products,
    terms,
    sources,
    incidents,
    institutions,
    marketSymbols,
    conflicts,
    matrices,
    changes,
    wording,
    committee,
  } satisfies Content;
}

/** Referential integrity across files. */
function checkReferences(content: Content, out: Collector): void {
  const { active, categories, sources, terms, products } = content;
  const source = (file: string, path: string, id: string) => {
    if (!sources.has(id)) out.add(file, path, `unknown source ${JSON.stringify(id)}`);
  };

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
    if (assessment === undefined) continue;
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

  for (const { file, data } of terms.values()) {
    data.relations.forEach((relation, i) => {
      if (!terms.has(relation.term)) {
        out.add(
          file,
          `relations[${String(i)}].term`,
          `unknown term ${JSON.stringify(relation.term)}`,
        );
      }
    });
    data.confusions.forEach((confusion, i) => {
      if (!terms.has(confusion.term)) {
        out.add(
          file,
          `confusions[${String(i)}].term`,
          `unknown term ${JSON.stringify(confusion.term)}`,
        );
      }
    });
    if (data.explainer !== undefined && !data.explainer.startsWith('explainer/')) {
      out.add(file, 'explainer', 'must reference an explainer (explainer/<name>)');
    }
  }

  for (const { file, data } of content.incidents.values()) {
    data.sources.forEach((id, i) => source(file, `sources[${String(i)}]`, id));
  }
  for (const { file, data } of content.matrices.values()) {
    data.cells.forEach((cell, i) =>
      cell.sources.forEach((id, j) =>
        source(file, `cells[${String(i)}].sources[${String(j)}]`, id),
      ),
    );
    data.row_variants.forEach((variant, i) =>
      variant.sources.forEach((id, j) =>
        source(file, `row_variants[${String(i)}].sources[${String(j)}]`, id),
      ),
    );
  }
  const symbols = new Map<string, string>();
  for (const { file, data } of content.marketSymbols.values()) {
    source(file, 'source', data.source);
    const other = symbols.get(data.symbol);
    if (other !== undefined) {
      out.add(file, 'symbol', `${data.symbol} is already registered as ${other}`);
    }
    symbols.set(data.symbol, data.id);
    const register = sources.get(data.source)?.data;
    if (
      data.series !== null &&
      register !== undefined &&
      !(register.series ?? []).includes(data.series)
    ) {
      out.add(file, 'series', `${data.series} is not a series of ${data.source}`);
    }
  }
  for (const { file, data } of content.institutions.values()) {
    data.sources.forEach((id, i) => source(file, `sources[${String(i)}]`, id));
    for (const [jurisdiction, other] of Object.entries(data.equivalents)) {
      if (other !== 'none' && !content.institutions.has(other)) {
        out.add(file, `equivalents.${jurisdiction}`, `unknown entry ${JSON.stringify(other)}`);
      }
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

export interface Checked {
  readonly content: Content;
  readonly issues: readonly Issue[];
}

/** Loads and checks the tree under `root`. */
export function checkTree(root: string): Checked {
  const out = new Collector(root);
  const content = load(root, out);
  checkReferences(content, out);
  const issues = [...out.issues].sort(
    (a, b) =>
      compareText(a.file, b.file) ||
      compareText(a.path, b.path) ||
      compareText(a.message, b.message),
  );
  return { content, issues };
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
