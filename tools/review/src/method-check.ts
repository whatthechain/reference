// Method changes (architecture §6.2, CI step 6): a pull request that touches method/ needs the
// `method-change` label and a new method/versions/<semver>.yaml above every existing version.
// Published version files are immutable, with or without the label.
import { compareSemver, SEMVER } from '@whatthechain/scoring/schemas';
import type { Comparison } from './context.ts';
import { yamlFiles } from './load.ts';

export const METHOD_CHANGE_LABEL = 'method-change';
const VERSION_FILE = /^method\/versions\/([^/]+)\.yaml$/;

export interface MethodCheckResult {
  readonly methodChanged: boolean;
  /** Versions this pull request adds. */
  readonly added: readonly string[];
  /** The highest version at the base, or null when there is none. */
  readonly baseVersion: string | null;
  readonly problems: readonly string[];
}

/** Labels from a comma-separated list, as CI passes them from the pull request event. */
export function parseLabels(csv: string): Set<string> {
  return new Set(
    csv
      .split(',')
      .map((label) => label.trim())
      .filter((label) => label !== ''),
  );
}

function versionsAt(dir: string): string[] {
  return yamlFiles(dir, 'method/versions')
    .map((path) => VERSION_FILE.exec(path)?.[1] ?? '')
    .filter((version) => SEMVER.test(version))
    .sort(compareSemver);
}

export function checkMethod(
  comparison: Comparison,
  labels: ReadonlySet<string>,
): MethodCheckResult {
  const changed = comparison.changed.filter((file) => file.path.startsWith('method/'));
  const baseVersion = versionsAt(comparison.baseDir).at(-1) ?? null;
  if (changed.length === 0) return { methodChanged: false, added: [], baseVersion, problems: [] };

  const problems: string[] = [];
  if (!labels.has(METHOD_CHANGE_LABEL)) {
    problems.push(
      `method/ changes (${changed.map((file) => file.path).join(', ')}): add the label \`${METHOD_CHANGE_LABEL}\``,
    );
  }
  const added: string[] = [];
  let rejected = false;
  for (const file of changed) {
    const version = VERSION_FILE.exec(file.path)?.[1];
    if (version === undefined) continue;
    if (file.status !== 'A') {
      const verb = file.status === 'D' ? 'deleted' : 'modified';
      problems.push(
        `${file.path}: published method versions are immutable (${verb}); add a new version instead`,
      );
      continue;
    }
    if (!SEMVER.test(version)) {
      problems.push(
        `${file.path}: the file name must be a semantic version (method/versions/1.1.0.yaml)`,
      );
      rejected = true;
      continue;
    }
    if (baseVersion !== null && compareSemver(version, baseVersion) <= 0) {
      problems.push(
        `${file.path}: ${version} must be higher than the current method version ${baseVersion}`,
      );
      rejected = true;
      continue;
    }
    added.push(version);
  }
  if (added.length === 0 && !rejected) {
    problems.push(
      `method/ changes need a new method/versions/<semver>.yaml${baseVersion === null ? '' : ` above ${baseVersion}`}`,
    );
  }
  return { methodChanged: true, added: added.sort(compareSemver), baseVersion, problems };
}

export function formatMethodResult(result: MethodCheckResult): string {
  if (!result.methodChanged) return 'method-check: method/ is unchanged';
  if (result.problems.length === 0) {
    return `method-check: method change to ${result.added.join(', ')} (from ${result.baseVersion ?? 'none'}), labelled \`${METHOD_CHANGE_LABEL}\``;
  }
  return [
    `method-check: ${String(result.problems.length)} problem${result.problems.length === 1 ? '' : 's'}:`,
    ...result.problems.map((problem) => `  ${problem}`),
  ].join('\n');
}
