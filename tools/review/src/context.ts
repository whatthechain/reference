import { changedFiles, exportTree, mergeBase, resolveCommit, type ChangedFile } from './git.ts';

/** Two trees to compare: the merge base of the pull request and its head, both from git. */
export interface Comparison {
  readonly root: string;
  readonly baseCommit: string;
  readonly headCommit: string;
  /** Temporary directories holding the two trees (not the working tree). */
  readonly baseDir: string;
  readonly headDir: string;
  /** Files that differ between base and head, below root. */
  readonly changed: readonly ChangedFile[];
}

/**
 * Exports the merge base of `base` and `head` and `head` itself into temporary directories and
 * runs `use` on them. Measuring from the merge base means that commits landed on the base branch
 * since the pull request branched off are not counted as its changes. Both sides come from
 * commits, so the result does not depend on uncommitted files.
 */
export function withComparison<T>(
  root: string,
  base: string,
  head: string,
  use: (comparison: Comparison) => T,
): T {
  const headCommit = resolveCommit(root, head);
  const baseCommit = mergeBase(root, base, headCommit);
  const baseTree = exportTree(root, baseCommit);
  try {
    const headTree = exportTree(root, headCommit);
    try {
      return use({
        root,
        baseCommit,
        headCommit,
        baseDir: baseTree.dir,
        headDir: headTree.dir,
        changed: changedFiles(root, baseCommit, headCommit),
      });
    } finally {
      headTree.cleanup();
    }
  } finally {
    baseTree.cleanup();
  }
}
