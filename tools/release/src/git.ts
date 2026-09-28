import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

/** Runs git in `root`; stdout without the trailing newline, or null when git fails. */
export function git(root: string, ...args: string[]): string | null {
  const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  return result.stdout.replace(/\n$/, '');
}

/** Whether `root` is the top level of a git work tree (fixture subdirectories are not). */
export function isRepositoryRoot(root: string): boolean {
  const top = git(root, 'rev-parse', '--show-toplevel');
  return top !== null && realpathSync(top) === realpathSync(root);
}

/** The commit a ref points at, or null when it does not exist. */
export function commitOf(root: string, ref: string): string | null {
  return git(root, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
}
