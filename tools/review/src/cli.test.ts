import { mkdirSync, writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { formatScore } from './changelog.ts';
import { main } from './cli.ts';
import { compareSemver } from '@whatthechain/scoring/schemas';
import { loadTree } from './load.ts';
import { fixtureRepo, Repo } from './repo.test-data.ts';

const repos: Repo[] = [];
afterEach(() => {
  for (const created of repos.splice(0)) created.cleanup();
});

const run = (...argv: string[]) => {
  const err: string[] = [];
  const code = main(argv, { out: () => undefined, err: (text) => err.push(text) });
  return { code, err: err.join('\n') };
};

describe('cli', () => {
  it.each([
    [[], 'missing command'],
    [['nope'], 'unknown command nope'],
    [['diff'], '--base is required'],
    [['changelog', '--base', ''], '--base is required'],
    [['wording', 'extra'], 'unexpected argument extra'],
    [['wording', '--bogus'], "Unknown option '--bogus'"],
  ])('exits 2 on %j', (argv, message) => {
    const result = run(...argv);
    expect(result.code).toBe(2);
    expect(result.err).toContain(message);
    expect(result.err).toContain('usage: review <command>');
  });

  it('exits 2 on a base that does not exist', () => {
    const r = fixtureRepo();
    repos.push(r);
    const result = r.run('changelog', '--base', 'no-such-branch');
    expect(result.code).toBe(2);
    expect(result.err).toContain('review changelog: git rev-parse');
  });

  it('exits 2 outside a git repository', () => {
    const r = new Repo();
    repos.push(r);
    const result = main(['diff', '--base', 'main', '--root', '/'], {
      out: () => undefined,
      err: () => undefined,
    });
    expect(result).toBe(2);
  });
});

describe('loadTree', () => {
  it('rejects a version file whose name differs from its version', () => {
    const r = fixtureRepo();
    repos.push(r);
    r.write('method/versions/1.0.0.yaml', r.read('method/versions/0.0.0-fixture.yaml'));
    expect(() => loadTree(r.dir)).toThrow(
      'method/versions/1.0.0.yaml: holds version 0.0.0-fixture',
    );
  });

  it('rejects invalid YAML and a product in the wrong directory', () => {
    const r = fixtureRepo();
    repos.push(r);
    r.write('categories/x.yaml', 'id: [\n');
    expect(() => loadTree(r.dir)).toThrow('categories/x.yaml: invalid YAML');
    r.remove('categories/x.yaml');
    r.set('products/hardware-wallets/hardware-a/product.yaml', ['id'], 'hardware-wallets/other');
    r.set(
      'products/hardware-wallets/hardware-a/assessment.yaml',
      ['product_id'],
      'hardware-wallets/other',
    );
    expect(() => loadTree(r.dir)).toThrow('does not match its directory');
  });

  it('skips a product without an assessment and needs a method for rated products', () => {
    const r = fixtureRepo();
    repos.push(r);
    mkdirSync(r.path('products/hardware-wallets/unrated'), { recursive: true });
    writeFileSync(r.path('products/hardware-wallets/unrated/product.yaml'), 'id: x\n');
    expect(loadTree(r.dir).products).toHaveLength(6);
    r.remove('method/versions/0.0.0-fixture.yaml');
    expect(() => loadTree(r.dir)).toThrow('method version 0.0.0-fixture is not in method/versions');
  });

  it('picks the highest method version as the active one', () => {
    const r = fixtureRepo();
    repos.push(r);
    for (const version of ['0.10.0', '0.9.0', '0.1.0-rc.1']) {
      r.write(
        `method/versions/${version}.yaml`,
        r
          .read('method/versions/0.0.0-fixture.yaml')
          .replace('version: 0.0.0-fixture', `version: ${version}`),
      );
    }
    const tree = loadTree(r.dir);
    expect(tree.active?.version).toBe('0.10.0');
    expect([...tree.methods.keys()].sort(compareSemver)).toEqual([
      '0.0.0-fixture',
      '0.1.0-rc.1',
      '0.9.0',
      '0.10.0',
    ]);
  });

  it('formats null scores as null', () => {
    expect(formatScore(null)).toBe('null');
    expect(formatScore(0)).toBe('0');
  });
});
