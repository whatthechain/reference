// The rating diff of a pull request (architecture §6.2, CI step 4): which criterion scores, overall
// scores under the default weights, frontiers and default rankings change, and by how much. The
// Markdown is deterministic: same trees, same bytes.
import type { CriterionId, Score } from '@whatthechain/scoring';
import { compareText } from './load.ts';
import type { CategorySnapshot, Snapshot } from './scores.ts';

/** First line of the report; CI finds and updates its own PR comment by it. */
export const DIFF_MARKER = '<!-- wtc-rating-diff -->';

export interface DiffLabels {
  readonly base: string;
  readonly head: string;
}

const cell = (score: Score | undefined): string =>
  score === undefined ? '–' : score === null ? 'not rated' : String(score);

function delta(a: Score | undefined, b: Score | undefined): string {
  if (typeof a !== 'number' || typeof b !== 'number') return '';
  const d = b - a;
  if (d === 0) return '';
  return d > 0 ? `+${String(d)}` : String(d);
}

const code = (text: string) => `\`${text}\``;

function table(header: readonly string[], align: readonly string[], rows: readonly string[][]) {
  return [
    `| ${header.join(' | ')} |`,
    `| ${align.join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ];
}

/** Criteria of both sides: head's method order, then criteria only the base has. */
function criteriaOf(base: CategorySnapshot | undefined, head: CategorySnapshot | undefined) {
  const list = [...(head?.criteria ?? [])];
  for (const criterion of base?.criteria ?? []) if (!list.includes(criterion)) list.push(criterion);
  return list;
}

function productIds(base: CategorySnapshot | undefined, head: CategorySnapshot | undefined) {
  return [...new Set([...(base?.products.keys() ?? []), ...(head?.products.keys() ?? [])])].sort(
    compareText,
  );
}

function criterionSection(
  base: CategorySnapshot | undefined,
  head: CategorySnapshot | undefined,
  criteria: readonly CriterionId[],
): string[] {
  const rows: string[][] = [];
  for (const id of productIds(base, head)) {
    const [a, b] = [base?.products.get(id), head?.products.get(id)];
    for (const criterion of criteria) {
      const [x, y] = [a?.scores[criterion], b?.scores[criterion]];
      // Absent (no product or no such criterion) and not rated are the same to the reader.
      if ((x ?? null) === (y ?? null)) continue;
      rows.push([code(id), criterion, cell(x), cell(y), delta(x, y)]);
    }
  }
  if (rows.length === 0) return [];
  return [
    '**Criterion scores**',
    '',
    ...table(
      ['Product', 'Criterion', 'Base', 'Head', 'Change'],
      ['---', '---', '---:', '---:', '---:'],
      rows,
    ),
    '',
  ];
}

function overallSection(base: CategorySnapshot | undefined, head: CategorySnapshot | undefined) {
  const rows: string[][] = [];
  for (const id of productIds(base, head)) {
    const [a, b] = [base?.products.get(id), head?.products.get(id)];
    const [x, y] = [a?.overall, b?.overall];
    const retired = (a?.retired ?? false) !== (b?.retired ?? false);
    if ((x ?? null) === (y ?? null) && !retired) continue;
    const note = retired ? (b?.retired === true ? ' (retired)' : ' (no longer retired)') : '';
    rows.push([`${code(id)}${note}`, cell(x), cell(y), delta(x, y)]);
  }
  if (rows.length === 0) return [];
  return [
    '**Overall under the default weights**',
    '',
    ...table(['Product', 'Base', 'Head', 'Change'], ['---', '---:', '---:', '---:'], rows),
    '',
  ];
}

function perCriterionSection(
  title: string,
  base: Readonly<Record<CriterionId, number | null>> | undefined,
  head: Readonly<Record<CriterionId, number | null>> | undefined,
  criteria: readonly CriterionId[],
): string[] {
  const rows: string[][] = [];
  for (const criterion of criteria) {
    const x = base === undefined || !Object.hasOwn(base, criterion) ? undefined : base[criterion];
    const y = head === undefined || !Object.hasOwn(head, criterion) ? undefined : head[criterion];
    if ((x ?? null) === (y ?? null)) continue;
    rows.push([criterion, cell(x), cell(y), delta(x, y)]);
  }
  if (rows.length === 0) return [];
  return [
    `**${title}**`,
    '',
    ...table(['Criterion', 'Base', 'Head', 'Change'], ['---', '---:', '---:', '---:'], rows),
    '',
  ];
}

function rankingSection(base: CategorySnapshot | undefined, head: CategorySnapshot | undefined) {
  const before = base?.ranking ?? [];
  const after = head?.ranking ?? [];
  const same =
    before.length === after.length &&
    before.every(
      (entry, i) =>
        entry.id === after[i]?.id &&
        entry.overall === after[i]?.overall &&
        entry.gaps.join() === after[i]?.gaps.join(),
    );
  if (same) return [];
  const position = new Map(before.map((entry, i) => [entry.id, i + 1]));
  const rows = after.map((entry, i) => {
    const old = position.get(entry.id);
    const move =
      old === undefined
        ? 'new'
        : old > i + 1
          ? `up ${String(old - i - 1)}`
          : old < i + 1
            ? `down ${String(i + 1 - old)}`
            : '';
    const gaps = entry.gaps.length === 0 ? '' : ` (gaps: ${entry.gaps.join(', ')})`;
    return [String(i + 1), `${code(entry.id)}${gaps}`, String(entry.overall), move];
  });
  const ranked = new Set(after.map((entry) => entry.id));
  const left = before.filter((entry) => !ranked.has(entry.id)).map((entry) => code(entry.id));
  return [
    '**Default ranking**',
    '',
    ...table(['Rank', 'Product', 'Overall', 'Move'], ['---:', '---', '---:', '---'], rows),
    '',
    ...(left.length === 0 ? [] : [`Left the ranking: ${left.join(', ')}.`, '']),
  ];
}

function categorySection(
  id: string,
  base: CategorySnapshot | undefined,
  head: CategorySnapshot | undefined,
) {
  const criteria = criteriaOf(base, head);
  const body = [
    ...criterionSection(base, head, criteria),
    ...overallSection(base, head),
    ...perCriterionSection('Frontier', base?.frontier, head?.frontier, criteria),
    ...perCriterionSection('Default weights', base?.defaultWeights, head?.defaultWeights, criteria),
    ...rankingSection(base, head),
  ];
  if (body.length === 0) return [];
  const status = base === undefined ? ' (new category)' : head === undefined ? ' (removed)' : '';
  return [`### ${code(id)}${status}`, '', ...body];
}

/** The Markdown report comparing two snapshots. */
export function renderDiff(base: Snapshot, head: Snapshot, labels: DiffLabels): string {
  const ids = [...new Set([...base.categories.keys(), ...head.categories.keys()])].sort(
    compareText,
  );
  const sections = ids.flatMap((id) =>
    categorySection(id, base.categories.get(id), head.categories.get(id)),
  );
  const method =
    base.methodVersion === head.methodVersion
      ? `Method version ${head.methodVersion ?? 'none'}.`
      : `Method version ${base.methodVersion ?? 'none'} → ${head.methodVersion ?? 'none'}.`;
  const lines = [
    DIFF_MARKER,
    '## Rating diff',
    '',
    `Base ${code(labels.base)} → head ${code(labels.head)}. ${method} Overall scores and rankings use each category's default weights.`,
    '',
    ...(sections.length === 0
      ? [
          'No criterion score, overall score, frontier, default weight or default ranking changes.',
          '',
        ]
      : sections),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}
