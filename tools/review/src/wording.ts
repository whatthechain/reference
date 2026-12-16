// Wording lint (architecture §6.2 CI step 2, Appendix C gate 1): every human-readable field of the
// reference content against the locale's wording list, with @whatthechain/wording. A hit reports
// the file, line and column, the field, the term, the rule and the permitted alternatives.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMap, isScalar, isSeq, parseDocument, type Node } from 'yaml';
import { formatPath, parseWordingList } from '@whatthechain/scoring/schemas';
import {
  createListMatcher,
  normalise,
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
  /**
   * A field in another language than its file's, by its path: the licence catalogue's labels
   * (licences/*.yaml, PP-M4 of the platform) carry en, de and es side by side. Undefined: the
   * file's language (for English, the locale the run names).
   */
  readonly fieldLanguage?: (at: readonly Segment[]) => WordingLocale | undefined;
  /**
   * Text inside quotation marks is the provider's words, quoted verbatim, and is not linted (the
   * evidence statements only; see `quotedSpans`). Everywhere else a quote is linted like any text.
   */
  readonly quotesExempt?: boolean;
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
    file: /^translations\/(?:de|en|es)\.yaml$/,
    fields: [
      p('catalogues.*.*.name'),
      p('catalogues.*.*.description'),
      p('catalogues.*.*.short_name'),
      p('catalogues.*.*.high_means'),
    ],
    language: (path) =>
      path.endsWith('/de.yaml') ? 'de' : path.endsWith('/en.yaml') ? 'en' : 'es',
  },
  // The licence catalogue (PP-M4 of the platform): each label under its own language's list.
  {
    file: /^licences\/(?:regimes|services)\.yaml$/,
    fields: [p('*.*.label.*'), p('*.*.short_label.*')],
    fieldLanguage: (at) => {
      const language = at[at.length - 1];
      return language === 'de' || language === 'es' ? language : undefined;
    },
  },
  // A register's name (`register_name`): read as a label before a register check's date.
  {
    file: /^sources\/[^/]+\.yaml$/,
    fields: [p('register_name.en'), p('register_name.de'), p('register_name.es')],
    fieldLanguage: (at) => {
      const language = at[at.length - 1];
      return language === 'de' || language === 'es' ? language : undefined;
    },
  },
  { file: /^method\/.+\.md$/, fields: [] },
  { file: /^categories\/[^/]+\.yaml$/, fields: [p('name'), p('description')] },
  {
    file: /^products\/[^/]+\/[^/]+\/assessment\.yaml$/,
    fields: [
      p('rated_offer'),
      p('criteria.*.rationale'),
      p('criteria.*.reasons.*.headline'),
      p('criteria.*.reasons.*.reason'),
      p('criteria.*.reasons.*.not_higher'),
    ],
  },
  // An offer fact's line under its name (PP-M3 of the platform), at any depth of the sections
  // and of `by_market`. Every other offer field is a status word, a value, a name or a URL.
  {
    file: /^products\/[^/]+\/[^/]+\/offer\.yaml$/,
    fields: [p('*.*.detail'), p('*.*.*.detail'), p('*.*.*.*.detail'), p('*.*.*.*.*.detail')],
  },
  {
    file: /^products\/[^/]+\/[^/]+\/evidence\.yaml$/,
    fields: [p('items.*.statement')],
    quotesExempt: true,
  },
  { file: /^changes\/[^/]+\.yaml$/, fields: [p('changes.*.reason')] },
  // Minutes and dispute decisions: the whole file, front matter included (the title is text).
  { file: /^committee\/.+\.md$/, fields: [] },
];

/** The content directories the lint walks; fixtures/, wording/ and tooling are never linted. */
const CONTENT_DIRS = [
  'method',
  'categories',
  'products',
  'changes',
  'committee',
  'translations',
  'licences',
  'sources',
];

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

type Span = readonly [start: number, end: number];

const WORD = /[\p{L}\p{N}]/u;
const APOSTROPHE = /['‘’ʼ]/u;

/**
 * The names of the rated products below root: the `name` of every
 * `products/<category>/<id>/product.yaml` (the product schema has no brand or alias field), sorted
 * and without duplicates. A file that is not valid YAML is skipped (`validate` reports it).
 */
export function productNames(root: string): string[] {
  const names = new Set<string>();
  for (const category of walkDirs(root, 'products')) {
    for (const id of walkDirs(root, category)) {
      const file = join(root, id, 'product.yaml');
      if (!existsSync(file)) continue;
      const document = parseDocument(readFileSync(file, 'utf8'));
      const name: unknown = document.errors.length === 0 ? document.get('name') : undefined;
      if (typeof name === 'string' && name.trim() !== '') names.add(name.trim());
    }
  }
  return [...names].sort(compareText);
}

function walkDirs(root: string, dir: string): string[] {
  const full = join(root, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${dir}/${entry.name}`);
}

interface CompiledName {
  readonly pattern: RegExp;
  readonly words: number;
}

/**
 * One pattern per product name on text normalised like the matcher normalises it (case, accents,
 * apostrophes, hyphens and dashes): the name's words joined by an optional space, so "Best Wallet"
 * covers "BEST WALLET", "Best-Wallet" and "bestwallet". The word characters that follow are
 * captured and judged by `nameSpans`.
 */
export function compileNames(names: readonly string[], locale: WordingLocale): CompiledName[] {
  return names.flatMap((name) => {
    const words = normalise(name, locale).text.split(' ').filter(Boolean);
    if (words.length === 0) return [];
    const source = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(' ?');
    return [
      {
        pattern: new RegExp(`(?<![\\p{L}\\p{N}])${source}([\\p{L}\\p{N}]*)`, 'gu'),
        words: words.length,
      },
    ];
  });
}

/**
 * Where product names stand in a text, as offsets into the original. A name counts as a whole word
 * ("Best Wallet", also before a full stop, so the domain "bestwallet.com" and "help.bestwallet.com"
 * are covered), as a possessive with an apostrophe ("Best Wallet's", not "best wallets"), and, for a
 * name of several words written without a space, with any ending ("bestwallettoken"). A generic
 * plural or a longer word ("best wallets", "best walletapps") is not a name.
 */
export function nameSpans(
  original: string,
  names: readonly CompiledName[],
  locale: WordingLocale,
): Span[] {
  if (names.length === 0) return [];
  const { text, starts, ends } = normalise(original, locale);
  const found: Span[] = [];
  for (const { pattern, words } of names) {
    for (const m of text.matchAll(pattern)) {
      const suffix = m[1] ?? '';
      const nameEnd = m.index + m[0].length - suffix.length;
      const glued = words > 1 && !m[0].slice(0, m[0].length - suffix.length).includes(' ');
      const possessive =
        suffix === 's' && APOSTROPHE.test(original.slice(ends[nameEnd - 1], starts[nameEnd]));
      const to = suffix === '' || glued || possessive ? m.index + m[0].length : -1;
      if (to === -1) continue;
      found.push([starts[m.index] ?? 0, ends[to - 1] ?? original.length]);
    }
  }
  return found;
}

const DOUBLE_OPEN: Record<string, string> = { '"': '"', '“': '”' };
const SINGLE_OPEN = new Set(["'", '‘']);
const SINGLE_CLOSE = new Set(["'", '’']);

/**
 * The quotations of a text, marks included: "…", “…”, '…' and ‘…’ (YAML escapes such as `\"` and
 * `''` are already resolved in the parsed value). A straight or single mark opens a quote only
 * after a non-word character or at the start and before a non-space, and closes it only after a
 * non-space and before a non-word character or at the end, so the apostrophes of "it's", "Ledger's"
 * and "Ledger’s" never open or close one. A mark without its closing mark quotes nothing.
 */
export function quotedSpans(text: string): Span[] {
  const spans: Span[] = [];
  const at = (index: number) => text[index] ?? '';
  const opens = (index: number) => !WORD.test(at(index - 1)) && !/^\s?$/u.test(at(index + 1));
  const closes = (index: number) => !/^\s?$/u.test(at(index - 1)) && !WORD.test(at(index + 1));
  let index = 0;
  while (index < text.length) {
    const mark = at(index);
    const double = DOUBLE_OPEN[mark];
    let close = -1;
    if (double !== undefined && (mark !== '"' || opens(index))) {
      for (let j = index + 1; j < text.length; j += 1) {
        if (at(j) === double && (double !== '"' || closes(j))) {
          close = j;
          break;
        }
      }
    } else if (SINGLE_OPEN.has(mark) && opens(index)) {
      for (let j = index + 1; j < text.length; j += 1) {
        if (SINGLE_CLOSE.has(at(j)) && closes(j)) {
          close = j;
          break;
        }
      }
    }
    if (close === -1) {
      index += 1;
    } else {
      spans.push([index, close + 1]);
      index = close + 1;
    }
  }
  return spans;
}

const inside = (spans: readonly Span[], hit: WordingHit) =>
  spans.some(([start, end]) => start <= hit.start && hit.end <= end);

/** Whether a hit is exempt: a product name, or (where the rule says so) quoted provider text. */
type Exempt = (text: string, hit: WordingHit, quotes: boolean) => boolean;

function exemptions(names: readonly string[]): (locale: WordingLocale) => Exempt {
  const byLocale = new Map<WordingLocale, Exempt>();
  return (locale) => {
    let exempt = byLocale.get(locale);
    if (exempt === undefined) {
      const compiled = compileNames(names, locale);
      const cache = new Map<string, { names: Span[]; quotes: Span[] }>();
      exempt = (text, hit, quotes) => {
        let spans = cache.get(text);
        if (spans === undefined) {
          spans = { names: nameSpans(text, compiled, locale), quotes: quotedSpans(text) };
          cache.clear();
          cache.set(text, spans);
        }
        return inside(spans.names, hit) || (quotes && inside(spans.quotes, hit));
      };
      byLocale.set(locale, exempt);
    }
    return exempt;
  };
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
  lists: (at: readonly Segment[]) => { match: WordingMatcher; exempt: Exempt },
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
      const { match, exempt } = lists(at);
      const hits = match(node.value);
      hits.forEach((hit, index) => {
        if (exempt(node.value, hit, rule.quotesExempt === true)) return;
        const offset = hitOffset(source, node.range ?? [], hits, index);
        findings.push({ file: path, ...lineColumn(source, offset), field: formatPath(at), hit });
      });
    }
  }
  return findings;
}

/**
 * Lints every content file below root; findings in file order, then position. Two kinds of text
 * are not WhatTheChain's words and are never a hit: the name of a rated product
 * (`productNames`, in every field) and, in evidence statements only, the provider's words quoted
 * verbatim (`quotedSpans`). The lists themselves stay as counsel reviewed them.
 */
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
  const exemptFor = exemptions(productNames(root));
  const findings: WordingFinding[] = [];
  const errors: string[] = [];
  for (const { path, rule } of files) {
    const language = rule.language?.(path) ?? locale;
    const match = matcherFor(language);
    const exempt = exemptFor(language);
    const source = readFileSync(join(root, path), 'utf8');
    if (rule.fields.length === 0) {
      for (const hit of lintMarkdown(source, match)) {
        if (exempt(source, hit, false)) continue;
        findings.push({ file: path, ...lineColumn(source, hit.start), field: '(text)', hit });
      }
    } else {
      const lists = (at: readonly Segment[]) => {
        const field = rule.fieldLanguage?.(at) ?? language;
        return { match: matcherFor(field), exempt: exemptFor(field) };
      };
      findings.push(...lintYaml(path, source, rule, lists, errors));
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
