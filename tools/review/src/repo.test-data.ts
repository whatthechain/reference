// Test helper: temporary git repositories built from the Appendix A fixture tree, laid out like the
// real repository (method/versions/, categories/, products/, wording/). Commits use fixed names and
// dates, so commit ids and reports are reproducible.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';
import { main } from './cli.ts';

export const REFERENCE_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const FIXTURE = join(REFERENCE_ROOT, 'fixtures', 'appendix-a');

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
};

export interface RunResult {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

export class Repo {
  private tick = 0;
  readonly dir: string;
  /** The repository's top level; `dir` may be a subdirectory of it. */
  readonly top: string;

  constructor(subdir = '') {
    this.top = mkdtempSync(join(tmpdir(), 'wtc-review-test-'));
    this.dir = join(this.top, subdir);
    mkdirSync(this.dir, { recursive: true });
    this.git('init', '--quiet', '--initial-branch=main');
  }

  git(...args: string[]): string {
    this.tick += 1;
    const date = `2026-09-28T12:${String(Math.floor(this.tick / 60) % 60).padStart(2, '0')}:${String(this.tick % 60).padStart(2, '0')}Z`;
    const result = spawnSync(
      'git',
      ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args],
      {
        cwd: this.top,
        env: { ...process.env, ...GIT_ENV, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
        encoding: 'utf8',
      },
    );
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  }

  path(file: string): string {
    return join(this.dir, file);
  }

  read(file: string): string {
    return readFileSync(this.path(file), 'utf8');
  }

  write(file: string, content: string): this {
    mkdirSync(dirname(this.path(file)), { recursive: true });
    writeFileSync(this.path(file), content);
    return this;
  }

  remove(file: string): this {
    rmSync(this.path(file));
    return this;
  }

  /** Sets one value in a YAML file, keeping its comments and layout. */
  set(file: string, path: readonly (string | number)[], value: unknown): this {
    const document = parseDocument(this.read(file));
    document.setIn(path, value);
    return this.write(file, document.toString());
  }

  /**
   * Sets a criterion score of a fixture product. Not rated clears the confidence; rating an unrated
   * criterion sets it to medium; otherwise the confidence stays as it is.
   */
  score(product: string, criterion: string, score: number | null): this {
    const file = `products/hardware-wallets/${product}/assessment.yaml`;
    const confidence = parseDocument(this.read(file)).getIn(['criteria', criterion, 'confidence']);
    if (score === null) this.set(file, ['criteria', criterion, 'confidence'], null);
    else if (confidence === null) this.set(file, ['criteria', criterion, 'confidence'], 'medium');
    return this.set(file, ['criteria', criterion, 'score'], score);
  }

  commit(message: string): string {
    this.git('add', '--all');
    this.git('commit', '--quiet', '--allow-empty', '-m', message);
    return this.git('rev-parse', 'HEAD');
  }

  branch(name: string): this {
    this.git('checkout', '--quiet', '-b', name);
    return this;
  }

  checkout(name: string): this {
    this.git('checkout', '--quiet', name);
    return this;
  }

  run(...argv: string[]): RunResult {
    const out: string[] = [];
    const err: string[] = [];
    const code = main([...argv, '--root', this.dir], {
      out: (text) => out.push(text),
      err: (text) => err.push(text),
    });
    return { code, out: out.join('\n'), err: err.join('\n') };
  }

  cleanup(): void {
    rmSync(this.top, { recursive: true, force: true });
  }
}

/**
 * A repository whose `main` holds the fixture tree and the EN wording list, with a branch `pr`
 * checked out for the change under test.
 */
export function fixtureRepo(subdir = ''): Repo {
  const repo = new Repo(subdir);
  const copy = (from: string, to: string) => repo.write(to, readFileSync(from, 'utf8'));
  copy(join(FIXTURE, 'method', '0.0.0-fixture.yaml'), 'method/versions/0.0.0-fixture.yaml');
  cpSync(join(FIXTURE, 'categories'), repo.path('categories'), { recursive: true });
  cpSync(join(FIXTURE, 'products'), repo.path('products'), { recursive: true });
  copy(join(REFERENCE_ROOT, 'wording', 'en.yaml'), 'wording/en.yaml');
  repo.write('changes/README.md', 'Changelog entries.\n');
  repo.commit('fixture tree');
  return repo.branch('pr');
}

export const change = (fields: {
  product: string;
  criterion: string;
  old: number | null;
  new: number | null;
  reason?: string;
  event_type?: string;
}) => ({
  product: `hardware-wallets/${fields.product}`,
  criterion: fields.criterion,
  old: fields.old,
  new: fields.new,
  reason: fields.reason ?? 'A new firmware release changed the measured property.',
  sources: ['src-vendor-release-notes'],
  event_type: fields.event_type ?? 'event_driven',
});

export function changesYaml(entries: readonly ReturnType<typeof change>[]): string {
  return `${JSON.stringify({ changes: entries }, null, 2)}\n`;
}
