// Wording lint (architecture §6.2 CI step 2, Appendix C gate 1): every human-readable field of the
// reference content against the locale's wording list, with @whatthechain/wording. A hit reports
// the file, line and column, the field, the term, the rule and the permitted alternatives.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMap, isScalar, isSeq, parseDocument, type Node } from 'yaml';
import { formatPath, parseWordingList } from '@whatthechain/scoring/schemas';
import {
  createListMatcher,
  type WordingHit,
  type WordingLocale,
  type WordingMatcher,
} from '@whatthechain/wording';
import { compareText, readYamlFile } from './load.ts';

type Segment = string | number;
/** A field path; `*` matches every key of a map or every item of a sequence. */
type Pattern = readonly string[];

interface FieldRule {
  /** Matches file paths relative to the root (forward slashes). */
  readonly file: RegExp;
  /** YAML fields to lint; empty means the whole file is text (Markdown). */
  readonly fields: readonly Pattern[];
  /**
   * A file in another language is linted under that language's list, whatever locale the run
   * names: the criterion translations (translations/<language>.yaml, ADR-167 of the
   * platform).
   */
  readonly language?: (path: string) => WordingLocale;
}

const p = (path: string): Pattern => path.split('.');

/** What is human-readable, per file kind. Ids, names of third parties and URLs are not. */
export const FIELD_RULES: readonly FieldRule[] = [
  {
    file: /^method\/versions\/[^/]+\.yaml$/,
    fields: [
      p('catalogues.*.criteria.*.name'),
      p('catalogues.*.criteria.*.description'),
      p('catalogues.*.criteria.*.sub_criteria.items.*.name'),
      p('catalogues.*.criteria.*.sub_criteria.items.*.description'),
      p('catalogues.*.criteria.*.sub_criteria.items.*.anchors.*.description'),
      p('catalogues.*.criteria.*.anchors.*.description'),
    ],
  },
  {
    file: /^translations\/(?:de|es)\.yaml$/,
    fields: [p('catalogues.*.*.name'), p('catalogues.*.*.description')],
    language: (path) => (path.endsWith('/de.yaml') ? 'de' : 'es'),
  },
  { file: /^method\/.+\.md$/, fields: [] },
  { file: /^categories\/[^/]+\.yaml$/, fields: [p('name'), p('description')] },
  { file: /^products\/[^/]+\/[^/]+\/assessment\.yaml$/, fields: [p('criteria.*.rationale')] },
  { file: /^products\/[^/]+\/[^/]+\/evidence\.yaml$/, fields: [p('items.*.statement')] },
  { file: /^changes\/[^/]+\.yaml$/, fields: [p('changes.*.reason')] },
  // Minutes and dispute decisions: the whole file, front matter included (the title is text).
  { file: /^committee\/.+\.md$/, fields: [] },
];

/** The content directories the lint walks; fixtures/, wording/ and tooling are never linted. */
const CONTENT_DIRS = ['method', 'categories', 'products', 'changes', 'committee', 'translations'];

export interface WordingFinding {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  /** Field path such as `criteria.privacy.rationale`; `(text)` for a Markdown file. */
  readonly field: string;
  readonly hit: WordingHit;
}

export interface WordingResult {
  readonly files: number;
  readonly findings: readonly WordingFinding[];
  /** Files that could not be read as YAML. */
  readonly errors: readonly string[];
}

function walk(root: string, dir: string): string[] {
  const full = join(root, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return walk(root, path);
    return entry.isFile() ? [path] : [];
  });
}

/** Every file the lint reads, sorted, with its field rule. */
export function lintedFiles(root: string): { path: string; rule: FieldRule }[] {
  return CONTENT_DIRS.flatMap((dir) => walk(root, dir))
    .sort(compareText)
    .flatMap((path) => {
      const rule = FIELD_RULES.find((candidate) => candidate.file.test(path));
      return rule === undefined ? [] : [{ path, rule }];
    });
}

/** The per-jurisdiction lists of a locale below root (`wording/<locale>-<XX>.yaml`), sorted. */
export function jurisdictionListFiles(root: string, locale: WordingLocale): string[] {
  const dir = join(root, 'wording');
  if (!existsSync(dir)) return [];
  const pattern = new RegExp(`^${locale}-[A-Z]{2}\\.yaml$`);
  return readdirSync(dir)
    .filter((name) => pattern.test(name))
    .sort(compareText)
    .map((name) => `wording/${name}`);
}

/**
 * Loads `wording/<locale>.yaml` below root with the reference schema and builds its matcher,
 * together with every per-jurisdiction list of the locale (`wording/<locale>-<XX>.yaml`). The
 * reference content carries no jurisdiction and is read wherever its language is served, so every
 * jurisdiction's rules apply to it (ADR-140 of the platform).
 */
export function loadMatcher(root: string, locale: WordingLocale): WordingMatcher {
  const language = readYamlFile(root, `wording/${locale}.yaml`, parseWordingList);
  const jurisdictions = jurisdictionListFiles(root, locale).map((file) =>
    readYamlFile(root, file, parseWordingList),
  );
  return createListMatcher(language, ...jurisdictions);
}

/** A Markdown blockquote line (`> …`, up to three spaces of indentation). */
const BLOCKQUOTE_LINE = /^ {0,3}>/;

/**
 * Lints Markdown in runs of lines: blockquote runs with the `blockquote` context (a rule with
 * `skipIn: [blockquote]` does not apply to a quotation), every other run without a context.
 */
function lintMarkdown(source: string, match: WordingMatcher): WordingHit[] {
  const hits: WordingHit[] = [];
  let from = 0;
  let quoted = false;
  const flush = (to: number) => {
    if (to <= from) return;
    const text = source.slice(from, to);
    for (const hit of match(text, quoted ? 'blockquote' : undefined)) {
      hits.push({ ...hit, start: hit.start + from, end: hit.end + from });
    }
  };
  let offset = 0;
  for (const line of source.split(/(?<=\n)/)) {
    const isQuote = BLOCKQUOTE_LINE.test(line);
    if (isQuote !== quoted) {
      flush(offset);
      from = offset;
      quoted = isQuote;
    }
    offset += line.length;
  }
  flush(offset);
  return hits;
}

/** Expands a pattern against a YAML node into concrete paths of string scalars. */
function expand(node: unknown, pattern: Pattern, at: Segment[] = []): Segment[][] {
  if (pattern.length === 0) {
    return isScalar(node) && typeof node.value === 'string' ? [at] : [];
  }
  const [head, ...rest] = pattern;
  if (isMap(node)) {
    return node.items.flatMap((pair) => {
      const key = isScalar(pair.key) ? pair.key.value : pair.key;
      if (typeof key !== 'string' || (head !== '*' && head !== key)) return [];
      return expand(pair.value, rest, [...at, key]);
    });
  }
  if (isSeq(node) && head === '*') {
    return node.items.flatMap((item, index) => expand(item, rest, [...at, index]));
  }
  return [];
}

function lineColumn(source: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = source.indexOf('\n'); i !== -1 && i < offset; i = source.indexOf('\n', i + 1)) {
    line += 1;
    lineStart = i + 1;
  }
  return { line, column: offset - lineStart + 1 };
}

/**
 * The source offset of a hit inside a scalar: the n-th occurrence of the matched text within the
 * node's source range (exact for plain, quoted and most block scalars), else the value's start.
 */
function hitOffset(
  source: string,
  range: readonly number[],
  hits: readonly WordingHit[],
  index: number,
): number {
  const [start = 0, end = source.length] = range;
  const hit = hits[index];
  if (hit === undefined) return start;
  const before = hits.slice(0, index).filter((other) => other.match === hit.match).length;
  let from = start;
  for (let n = 0; n <= before; n += 1) {
    const found = source.indexOf(hit.match, from);
    if (found === -1 || found + hit.match.length > end) return start;
    if (n === before) return found;
    from = found + 1;
  }
  return start;
}

function lintYaml(
  path: string,
  source: string,
  rule: FieldRule,
  match: WordingMatcher,
  errors: string[],
) {
  const document = parseDocument(source);
  if (document.errors.length > 0) {
    errors.push(`${path}: invalid YAML: ${document.errors[0]?.message.split('\n')[0] ?? ''}`);
    return [];
  }
  const findings: WordingFinding[] = [];
  const seen = new Set<string>();
  for (const pattern of rule.fields) {
    for (const at of expand(document.contents, pattern)) {
      const key = JSON.stringify(at);
      if (seen.has(key)) continue;
      seen.add(key);
      const node = document.getIn(at, true) as Node & { value: string };
      const hits = match(node.value);
      hits.forEach((hit, index) => {
        const offset = hitOffset(source, node.range ?? [], hits, index);
        findings.push({ file: path, ...lineColumn(source, offset), field: formatPath(at), hit });
      });
    }
  }
  return findings;
}

/** Lints every content file below root; findings in file order, then position. */
export function lintWording(root: string, locale: WordingLocale = 'en'): WordingResult {
  const matchers = new Map<WordingLocale, WordingMatcher>();
  const matcherFor = (language: WordingLocale) => {
    let found = matchers.get(language);
    if (found === undefined) {
      found = loadMatcher(root, language);
      matchers.set(language, found);
    }
    return found;
  };
  const files = lintedFiles(root);
  const findings: WordingFinding[] = [];
  const errors: string[] = [];
  for (const { path, rule } of files) {
    const match = matcherFor(rule.language?.(path) ?? locale);
    const source = readFileSync(join(root, path), 'utf8');
    if (rule.fields.length === 0) {
      for (const hit of lintMarkdown(source, match)) {
        findings.push({ file: path, ...lineColumn(source, hit.start), field: '(text)', hit });
      }
    } else {
      findings.push(...lintYaml(path, source, rule, match, errors));
    }
  }
  findings.sort(
    (a, b) =>
      compareText(a.file, b.file) ||
      a.line - b.line ||
      a.column - b.column ||
      compareText(a.hit.ruleId, b.hit.ruleId),
  );
  return { files: files.length, findings, errors };
}

export function formatWordingResult(result: WordingResult, locale: WordingLocale = 'en'): string {
  const count = result.findings.length + result.errors.length;
  if (count === 0) {
    return `wording: ${String(result.files)} files clean under the ${locale} list`;
  }
  return [
    `wording: ${String(result.findings.length)} prohibited term${result.findings.length === 1 ? '' : 's'} in ${String(result.files)} files (${locale} list); rephrase with a permitted alternative:`,
    ...result.errors.map((error) => `  ${error}`),
    ...result.findings.map(
      (f) =>
        `  ${f.file}:${String(f.line)}:${String(f.column)}  ${f.field}  "${f.hit.match}"  rule ${f.hit.ruleId}; permitted: ${f.hit.permitted.join(' | ')}`,
    ),
  ].join('\n');
}
