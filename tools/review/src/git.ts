// Thin, synchronous wrappers around the git CLI. Every call names its repository explicitly (`-C`),
// so the tools run the same from any working directory and in tests on temporary repositories.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export class GitError extends Error {
  override readonly name = 'GitError';
}

function run(cwd: string, args: readonly string[], input?: Buffer): Buffer {
  const result = spawnSync('git', ['-C', cwd, ...args], {
    input,
    maxBuffer: 1024 * 1024 * 1024,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' },
  });
  if (result.error) throw new GitError(`git ${args.join(' ')}: ${result.error.message}`);
  if (result.status !== 0) {
    throw new GitError(`git ${args.join(' ')}: ${result.stderr.toString('utf8').trim()}`);
  }
  return result.stdout;
}

export function git(cwd: string, ...args: string[]): string {
  return run(cwd, args).toString('utf8');
}

/** The full commit id of `ref`. */
export function resolveCommit(root: string, ref: string): string {
  return git(root, 'rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim();
}

/** The merge base of `base` and `head`: what the pull request actually changes is measured from it. */
export function mergeBase(root: string, base: string, head: string): string {
  return git(root, 'merge-base', resolveCommit(root, base), resolveCommit(root, head)).trim();
}

/** The directory of `root` relative to the top level of its repository ('' at the top). */
export function prefixOf(root: string): string {
  return git(root, 'rev-parse', '--show-prefix').trim();
}

export type ChangeStatus = 'A' | 'M' | 'D' | 'T';

export interface ChangedFile {
  /** Path relative to `root`, with forward slashes. */
  readonly path: string;
  readonly status: ChangeStatus;
}

/**
 * Files that differ between two commits, below `root`. Renames are reported as a deletion and an
 * addition so that "existing files are immutable" cannot be bypassed by moving a file.
 */
export function changedFiles(root: string, from: string, to: string): ChangedFile[] {
  const out = git(root, 'diff', '--name-status', '--no-renames', '-z', from, to, '--', '.');
  const fields = out.split('\0').filter((field) => field !== '');
  const prefix = prefixOf(root);
  const files: ChangedFile[] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const status = (fields[i] ?? '').charAt(0) as ChangeStatus;
    const path = fields[i + 1] ?? '';
    files.push({ path: path.startsWith(prefix) ? path.slice(prefix.length) : path, status });
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * Extracts the tree of `commit` below `root` into a fresh temporary directory (`git archive`, so
 * the repository and its worktrees stay untouched). Returns the directory that corresponds to
 * `root` and a cleanup function.
 */
export function exportTree(root: string, commit: string): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'wtc-review-'));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    // `<commit>:<prefix>` is the tree of `root` at that commit, archived with paths relative to it.
    // git archive narrows to the working directory's part of the tree, so run it at the top level.
    const top = git(root, 'rev-parse', '--show-toplevel').trim();
    const archive = run(top, ['archive', '--format=tar', `${commit}:${prefixOf(root)}`]);
    const tar = spawnSync('tar', ['-x', '-f', '-', '-C', dir], {
      input: archive,
      maxBuffer: 64 * 1024 * 1024,
    });
    if (tar.status !== 0) throw new GitError(`tar: ${tar.stderr.toString('utf8').trim()}`);
    return { dir, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/** A short commit id for reports. */
export function shortCommit(root: string, commit: string): string {
  return git(root, 'rev-parse', '--short=12', commit).trim();
}
