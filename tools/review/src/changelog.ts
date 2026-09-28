// Changelog enforcement (architecture §6.2, CI step 5; exit criterion 1 of P1-M2): every criterion
// score that a pull request changes needs an entry with the same old and new score in a
// changes/*.yaml file that the pull request adds or modifies.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Score } from '@whatthechain/scoring';
import { CHANGES_FILE, type ChangeEntry } from '@whatthechain/scoring/schemas';
import type { Comparison } from './context.ts';
import { compareText, loadChanges, loadTree } from './load.ts';
import { scoreChanges, type ScoreChange } from './scores.ts';

export const formatScore = (score: Score): string => (score === null ? 'null' : String(score));
const transition = (change: { old: Score; new: Score }) =>
  `${formatScore(change.old)} → ${formatScore(change.new)}`;
const tuple = (entry: ChangeEntry) =>
  JSON.stringify([entry.product, entry.criterion, entry.old, entry.new]);

export interface ChangelogResult {
  /** Every changed criterion score. */
  readonly changes: readonly ScoreChange[];
  /** Entries the pull request adds (entries already present at the base are not counted). */
  readonly entries: readonly (ChangeEntry & { file: string })[];
  /** One line per problem; the check passes when there is none. */
  readonly problems: readonly string[];
}

/**
 * Entries that the pull request adds to changes/*.yaml. An entry counts as added when the same
 * (product, criterion, old, new) is not in the base version of that file, so correcting the reason
 * of an existing entry does not count as a new change.
 */
function addedEntries(comparison: Comparison, problems: string[]) {
  const entries: (ChangeEntry & { file: string })[] = [];
  const files = comparison.changed.filter(
    (file) => file.path.startsWith('changes/') && file.path.endsWith('.yaml'),
  );
  for (const file of files) {
    if (file.status === 'D') continue;
    if (!CHANGES_FILE.test(file.path)) {
      problems.push(`${file.path}: changes files are named changes/<YYYY-MM-DD>-<slug>.yaml`);
      continue;
    }
    const before = existsSync(join(comparison.baseDir, file.path))
      ? new Set(loadChanges(comparison.baseDir, file.path).map(tuple))
      : new Set<string>();
    for (const entry of loadChanges(comparison.headDir, file.path)) {
      if (!before.has(tuple(entry))) entries.push({ ...entry, file: file.path });
    }
  }
  return entries;
}

export function checkChangelog(comparison: Comparison): ChangelogResult {
  const changes = scoreChanges(loadTree(comparison.baseDir), loadTree(comparison.headDir));
  const problems: string[] = [];
  const entries = addedEntries(comparison, problems);

  const byKey = new Map<string, (ChangeEntry & { file: string })[]>();
  for (const entry of entries) {
    const key = `${entry.product} ${entry.criterion}`;
    byKey.set(key, [...(byKey.get(key) ?? []), entry]);
  }
  const changed = new Set<string>();
  for (const change of changes) {
    const key = `${change.product} ${change.criterion}`;
    changed.add(key);
    const found = byKey.get(key) ?? [];
    if (found.length === 0) {
      problems.push(`${key}: ${transition(change)} has no entry in changes/*.yaml`);
    } else if (found.length > 1) {
      problems.push(
        `${key}: ${transition(change)} has ${String(found.length)} entries (${found.map((e) => e.file).join(', ')}); write one`,
      );
    } else {
      const [entry] = found;
      if (entry !== undefined && (entry.old !== change.old || entry.new !== change.new)) {
        problems.push(
          `${key}: ${entry.file} says ${transition(entry)}, but the score changes ${transition(change)}`,
        );
      }
    }
  }
  for (const [key, found] of [...byKey].sort(([a], [b]) => compareText(a, b))) {
    if (changed.has(key)) continue;
    for (const entry of found) {
      problems.push(
        `${key}: ${entry.file} says ${transition(entry)}, but that score does not change`,
      );
    }
  }
  return { changes, entries, problems };
}

export function formatChangelogResult(result: ChangelogResult): string {
  if (result.problems.length === 0) {
    const count = result.changes.length;
    return count === 0
      ? 'changelog: no criterion score changes'
      : `changelog: ${String(count)} score change${count === 1 ? '' : 's'}, each with its entry in changes/`;
  }
  return [
    `changelog: ${String(result.problems.length)} problem${result.problems.length === 1 ? '' : 's'} (every changed score needs one entry with the same old and new score in a changes/<YYYY-MM-DD>-<slug>.yaml file of this pull request):`,
    ...result.problems.map((problem) => `  ${problem}`),
  ].join('\n');
}
