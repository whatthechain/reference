// Pull request checks for the reference repository.
//
//   node tools/review/src/cli.ts diff --base <ref> [--head <ref>] [--out <file>]
//   node tools/review/src/cli.ts changelog --base <ref> [--head <ref>]
//   node tools/review/src/cli.ts method-check --base <ref> [--head <ref>] --labels <csv>
//   node tools/review/src/cli.ts wording [--locale en]
//
// Every command takes --root <dir> (default: the working directory). Exit codes: 0 pass, 1 a check
// failed, 2 usage error or content that cannot be read (run `pnpm validate` for the details).
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isWordingLocale } from '@whatthechain/wording';
import { checkChangelog, formatChangelogResult } from './changelog.ts';
import { withComparison } from './context.ts';
import { renderDiff } from './diff.ts';
import { shortCommit } from './git.ts';
import { loadTree } from './load.ts';
import { checkMethod, formatMethodResult, parseLabels } from './method-check.ts';
import { snapshot } from './scores.ts';
import { formatWordingResult, lintWording } from './wording.ts';

export interface Io {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

const USAGE = `usage: review <command> [--root <dir>]
  diff          --base <ref> [--head <ref>] [--out <file>]   Markdown rating diff
  changelog     --base <ref> [--head <ref>]                  every changed score has an entry
  method-check  --base <ref> [--head <ref>] --labels <csv>   method changes are labelled and versioned
  wording       [--locale en]                                prohibited terms in content`;

const OPTIONS = {
  root: { type: 'string' },
  base: { type: 'string' },
  head: { type: 'string', default: 'HEAD' },
  labels: { type: 'string' },
  out: { type: 'string' },
  locale: { type: 'string', default: 'en' },
} as const;

class UsageError extends Error {}

function required(value: string | undefined, name: string): string {
  if (value === undefined || value === '') throw new UsageError(`--${name} is required`);
  return value;
}

export function main(argv: readonly string[], io: Io): number {
  let parsed;
  try {
    parsed = parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    io.err(`${(error as Error).message}\n${USAGE}`);
    return 2;
  }
  const { positionals, values } = parsed;
  const root = resolve(values.root ?? process.cwd());
  const [command, ...extra] = positionals;
  try {
    if (extra.length > 0) throw new UsageError(`unexpected argument ${extra[0] ?? ''}`);
    switch (command) {
      case 'diff': {
        const markdown = withComparison(root, required(values.base, 'base'), values.head, (c) =>
          renderDiff(snapshot(loadTree(c.baseDir)), snapshot(loadTree(c.headDir)), {
            base: shortCommit(root, c.baseCommit),
            head: shortCommit(root, c.headCommit),
          }),
        );
        if (values.out === undefined) io.out(markdown.trimEnd());
        else writeFileSync(resolve(values.out), markdown);
        return 0;
      }
      case 'changelog': {
        const result = withComparison(
          root,
          required(values.base, 'base'),
          values.head,
          checkChangelog,
        );
        (result.problems.length === 0 ? io.out : io.err)(formatChangelogResult(result));
        return result.problems.length === 0 ? 0 : 1;
      }
      case 'method-check': {
        const labels = parseLabels(values.labels ?? '');
        const result = withComparison(root, required(values.base, 'base'), values.head, (c) =>
          checkMethod(c, labels),
        );
        (result.problems.length === 0 ? io.out : io.err)(formatMethodResult(result));
        return result.problems.length === 0 ? 0 : 1;
      }
      case 'wording': {
        const locale = values.locale;
        if (!isWordingLocale(locale)) throw new UsageError(`unknown locale ${locale}`);
        const result = lintWording(root, locale);
        const clean = result.findings.length === 0 && result.errors.length === 0;
        (clean ? io.out : io.err)(formatWordingResult(result, locale));
        return clean ? 0 : 1;
      }
      default:
        throw new UsageError(
          command === undefined ? 'missing command' : `unknown command ${command}`,
        );
    }
  } catch (error) {
    const message = (error as Error).message;
    io.err(
      error instanceof UsageError ? `${message}\n${USAGE}` : `review ${command ?? ''}: ${message}`,
    );
    return 2;
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2), {
    out: (text) => {
      console.log(text);
    },
    err: (text) => {
      console.error(text);
    },
  });
}
