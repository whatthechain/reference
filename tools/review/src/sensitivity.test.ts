import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { compareSemver, type MethodVersion } from '@whatthechain/scoring/schemas';
import { main } from './cli.ts';
import { loadTree } from './load.ts';
import { fixtureRepo, REFERENCE_ROOT, type Repo } from './repo.test-data.ts';
import {
  loadSensitivityProducts,
  pickVersions,
  renderSensitivity,
  SENSITIVITY_MARKER,
  sensitivity,
  weightMargins,
  type SensitivityProduct,
} from './sensitivity.ts';

const repos: Repo[] = [];
const temps: string[] = [];
afterEach(() => {
  for (const created of repos.splice(0)) created.cleanup();
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const repo = () => {
  const created = fixtureRepo();
  repos.push(created);
  return created;
};

const RULES = {
  rounding: 'half_even',
  tie_break: 'product_id_ascii',
  null_policy: 'ranked_with_gap',
  overall_confidence: 'lowest_weighted',
} as const;

const method = (
  version: string,
  catalogues: Record<string, Record<string, number>>,
  nullPolicy: 'ranked_with_gap' | 'not_fully_rated' = 'ranked_with_gap',
): MethodVersion => ({
  version,
  rules: { ...RULES, null_policy: nullPolicy },
  catalogues: Object.fromEntries(
    Object.entries(catalogues).map(([id, weights]) => [
      id,
      {
        criteria: Object.keys(weights).map((c) => ({ id: c, name: c, description: c })),
        default_weights: weights,
      },
    ]),
  ),
});

const product = (
  id: string,
  scores: Record<string, number | null>,
  retired = false,
): SensitivityProduct => ({
  id,
  category: id.split('/')[0] ?? '',
  origin: 'test',
  retired,
  scores,
  confidence: Object.fromEntries(
    Object.entries(scores).map(([c, s]) => [c, s === null ? null : 'high']),
  ),
  notApplicable: [],
});

const run = (argv: string[]) => {
  const out: string[] = [];
  const err: string[] = [];
  const code = main(argv, { out: (t) => out.push(t), err: (t) => err.push(t) });
  return { code, out: out.join('\n'), err: err.join('\n') };
};

describe('weightMargins', () => {
  it('finds the smallest move of one weight that changes the first place', () => {
    // a: 90/50, b: 50/90; default 60/40 gives a 74, b 66. The reader's weighting is scaled to 100
    // (largest remainder), so y + 21..23 still scales to about 50/50 and ties at 70 (a first by
    // id); y + 24 scales to 48/52: a 69, b 71. Lowering x by 23 scales 37/40 to 48/52 likewise.
    const before = method('1.0.0', { c: { x: 60, y: 40 } });
    const products = [product('c/a', { x: 90, y: 50 }), product('c/b', { x: 50, y: 90 })];
    const report = sensitivity(null, before, products);
    const [entry] = report.categories;
    expect(entry?.status).toBe('new');
    expect(entry?.margins).toEqual([
      { criterion: 'x', weight: 60, raise: null, lower: { delta: 23, leader: 'c/b' } },
      { criterion: 'y', weight: 40, raise: { delta: 24, leader: 'c/b' }, lower: null },
    ]);
  });

  it('never moves a weighting to a sum of 0', () => {
    const inputs = [
      { id: 'c/a', scores: { x: 10, y: 90 }, confidence: { x: 'high', y: 'high' } },
      { id: 'c/b', scores: { x: 20, y: 10 }, confidence: { x: 'high', y: 'high' } },
    ] as const;
    const rules = {
      criteria: ['x', 'y'],
      rounding: 'half_even',
      tieBreak: 'product_id_ascii',
      nullPolicy: 'ranked_with_gap',
      overallConfidence: 'lowest_weighted',
    } as const;
    // Lowering y all the way would leave a weighting of 0, which ranks nothing: it is skipped, so
    // a keeps first place; raising x by up to 100 never outweighs y enough for b.
    expect(weightMargins(inputs, { x: 0, y: 100 }, rules)).toEqual([
      { criterion: 'x', weight: 0, raise: null, lower: null },
      { criterion: 'y', weight: 100, raise: null, lower: null },
    ]);
  });
});

describe('sensitivity', () => {
  it('classifies categories and keeps retired, unrated and uncatalogued products apart', () => {
    const before = method('1.0.0', {
      kept: { x: 50, y: 50 },
      gone: { x: 100 },
      moved: { x: 50, y: 50 },
    });
    const after = method(
      '1.1.0',
      {
        kept: { x: 50, y: 50 },
        moved: { x: 90, y: 10 },
        added: { x: 0, y: 100 },
        solo: { x: 100 },
      },
      'ranked_with_gap',
    );
    const products = [
      product('kept/a', { x: 80, y: 80 }),
      product('kept/b', { x: 70, y: 70 }),
      product('kept/z', { x: 99, y: 99 }, true),
      product('moved/a', { x: 60, y: 100 }),
      product('moved/b', { x: 90, y: 50 }),
      product('moved/c', { x: null, y: 40 }),
      product('added/a', { x: 50 }),
      product('added/b', { x: 40, y: 60 }),
      product('added/c', { x: 90, y: 50 }),
      product('solo/a', { x: 5 }),
      product('stray/a', { x: 1 }),
    ];
    const report = sensitivity(before, after, products);
    expect(report.categories.map((c) => [c.id, c.status])).toEqual([
      ['added', 'new'],
      ['gone', 'removed'],
      ['kept', 'unchanged'],
      ['moved', 'changed'],
      ['solo', 'new'],
    ]);
    expect(report.uncatalogued).toEqual(['stray']);
    const moved = report.categories.find((c) => c.id === 'moved');
    expect(moved?.before?.ranking.map((r) => r.id)).toEqual(['moved/a', 'moved/b', 'moved/c']);
    expect(moved?.after?.ranking.map((r) => [r.id, r.overall, r.gaps])).toEqual([
      ['moved/b', 86, []],
      ['moved/a', 64, []],
      ['moved/c', 40, ['x']],
    ]);
    // added/a has no score for y, the only weighted criterion: not fully rated. Raising x from 0
    // eventually puts added/c first.
    const added = report.categories.find((c) => c.id === 'added');
    expect(added?.after?.notFullyRated).toEqual(['added/a']);
    expect(added?.margins[0]?.raise?.leader).toBe('added/c');
    expect(report.categories.find((c) => c.id === 'solo')?.margins).toEqual([]);

    const markdown = renderSensitivity(report, { base: 'aaa', head: 'bbb' });
    expect(markdown.startsWith(`${SENSITIVITY_MARKER}\n## Method sensitivity: 1.0.0 → 1.1.0`)).toBe(
      true,
    );
    expect(markdown).toContain('Base `aaa`, head `bbb`.');
    expect(markdown).toContain(
      'Changed: `added` (new in 1.1.0), `gone` (removed in 1.1.0), `moved` (catalogue changed), `solo` (new in 1.1.0).',
    );
    expect(markdown).toContain('| b | 2 | 70 | 1 | 86 | up 1 |');
    expect(markdown).toContain('| a | 1 | 80 | 2 | 64 | down 1 |');
    expect(markdown).toContain('| c | 3 | 40 (not rated: x) | 3 | 40 (not rated: x) | = |');
    expect(markdown).toContain('| z | retired | – | retired | – | – |');
    expect(markdown).toContain('| a | – | – | not ranked | not fully rated | – |');
    expect(markdown).toContain('Weight margins: fewer than two ranked products.');
    expect(markdown).toContain('Frontier (unchanged): x 80, y 80.');
    expect(markdown).toContain('| y | – | 60 |');
    expect(markdown).toMatch(/\| x \| 0 \| \+\d+ → c \| already 0 \|/);
    expect(markdown).toContain('No rated products or fixtures in this category.');
    expect(markdown).toContain('Not compared (no catalogue in either version): `stray`.');
    expect(markdown.endsWith('\n')).toBe(true);
  });

  it('says so when no catalogue changed', () => {
    const same = method('1.0.0', { kept: { x: 100 } });
    const report = sensitivity(same, { ...same, version: '1.0.1' }, []);
    expect(renderSensitivity(report)).toContain('No catalogue changed.');
  });
});

describe('pickVersions', () => {
  const methods = new Map(
    ['1.0.0', '1.1.0', '0.9.0'].map((v) => [v, method(v, { c: { x: 100 } })] as const),
  );

  it('defaults to the highest version and the one below it', () => {
    const picked = pickVersions(methods, undefined, undefined);
    expect([picked.from?.version, picked.to.version]).toEqual(['1.0.0', '1.1.0']);
    expect(pickVersions(methods, undefined, '0.9.0').from).toBe(null);
    expect(pickVersions(methods, '0.9.0', '1.1.0').from?.version).toBe('0.9.0');
  });

  it('rejects unknown versions and empty trees', () => {
    expect(() => pickVersions(methods, '2.0.0', undefined)).toThrow(
      'method version 2.0.0 is not in method/versions (0.9.0, 1.0.0, 1.1.0)',
    );
    expect(() => pickVersions(new Map(), undefined, undefined)).toThrow('no method version');
  });
});

describe('loadSensitivityProducts', () => {
  it('reads the fixtures and the products of the reference tree', () => {
    const products = loadSensitivityProducts(REFERENCE_ROOT);
    const origins = new Set(products.map((p) => p.origin));
    expect([...origins].sort()).toEqual([
      'appendix-a',
      'exchanges',
      'not-applicable',
      'on-ramps',
      'privacy-assets',
      'product-facts',
      'products',
      'publication',
      'publication-brokers',
      'research-data',
    ]);
    expect(products.find((p) => p.id === 'exchanges/exchange-c')?.scores).toMatchObject({
      'liquidity-execution': null,
    });
  });

  it('rejects a product id that is in two places, and a mismatched id', () => {
    const r = repo();
    r.write(
      'fixtures/copy/products/hardware-wallets/hardware-a/product.yaml',
      r.read('products/hardware-wallets/hardware-a/product.yaml'),
    );
    r.write(
      'fixtures/copy/products/hardware-wallets/hardware-a/assessment.yaml',
      r.read('products/hardware-wallets/hardware-a/assessment.yaml'),
    );
    expect(() => loadSensitivityProducts(r.dir)).toThrow(
      'product hardware-wallets/hardware-a is in both copy and products',
    );
    rmSync(r.path('fixtures/copy/products/hardware-wallets/hardware-a'), { recursive: true });
    r.write(
      'fixtures/copy/products/hardware-wallets/other/product.yaml',
      r.read('products/hardware-wallets/hardware-b/product.yaml'),
    );
    r.write(
      'fixtures/copy/products/hardware-wallets/other/assessment.yaml',
      r.read('products/hardware-wallets/hardware-b/assessment.yaml'),
    );
    expect(() => loadSensitivityProducts(r.dir)).toThrow(
      'fixtures/copy/products/hardware-wallets/other: product and assessment ids must be hardware-wallets/other',
    );
  });
});

describe('cli sensitivity', () => {
  it('compares the two newest method versions of the working tree', () => {
    const result = run(['sensitivity', '--root', REFERENCE_ROOT]);
    expect(result.code).toBe(0);
    // The two newest versions of the tree, whichever they are: a new method version must not
    // break this test.
    const versions = readdirSync(join(REFERENCE_ROOT, 'method', 'versions'))
      .filter((name) => name.endsWith('.yaml'))
      .map((name) => name.slice(0, -'.yaml'.length))
      .sort(compareSemver);
    const [previous, newest] = versions.slice(-2);
    expect(result.out).toContain(`## Method sensitivity: ${previous ?? ''} → ${newest ?? ''}`);
    const catalogues = Object.keys(
      (
        parse(
          readFileSync(join(REFERENCE_ROOT, 'method', 'versions', `${newest ?? ''}.yaml`), 'utf8'),
        ) as MethodVersion
      ).catalogues,
    );
    expect(catalogues.length).toBeGreaterThan(0);
    // Each catalogue of the newest version gets its section (changed, unchanged or new).
    for (const catalogue of catalogues) expect(result.out).toContain(`### \`${catalogue}\` (`);
    expect(result.out).toContain(
      'Not compared (no catalogue in either version): `privacy-assets`.',
    );
    // Deterministic: a second run is identical.
    expect(run(['sensitivity', '--root', REFERENCE_ROOT]).out).toBe(result.out);
  });

  it('compares the active versions of the merge base and the head, and writes --out', () => {
    const r = repo();
    const v0 = r.read('method/versions/0.0.0-fixture.yaml');
    r.write(
      'method/versions/1.0.0.yaml',
      v0
        .replace('version: 0.0.0-fixture', 'version: 1.0.0')
        .replace('recovery: 5\n      compatibility: 15', 'recovery: 15\n      compatibility: 5'),
    ).commit('method 1.0.0');
    const temp = mkdtempSync(join(tmpdir(), 'wtc-sensitivity-'));
    temps.push(temp);
    const out = join(temp, 'report.md');
    const result = r.run('sensitivity', '--base', 'main', '--out', out);
    expect(result).toEqual({ code: 0, out: '', err: '' });
    const markdown = readFileSync(out, 'utf8');
    expect(markdown).toContain('## Method sensitivity: 0.0.0-fixture → 1.0.0');
    expect(markdown).toContain('### `hardware-wallets` (catalogue changed)');
    expect(markdown).toMatch(/Base `[0-9a-f]{12}`, head `[0-9a-f]{12}`\./);
    expect(loadTree(r.dir).active?.version).toBe('1.0.0');
  });

  it('rejects --base together with --from or --to, and unknown versions', () => {
    const r = repo();
    expect(r.run('sensitivity', '--base', 'main', '--to', '1.0.0').err).toContain(
      '--base compares the active method versions: omit --from and --to',
    );
    const unknown = r.run('sensitivity', '--to', '9.9.9');
    expect(unknown.code).toBe(2);
    expect(unknown.err).toContain('method version 9.9.9 is not in method/versions');
  });

  it('fails when the head has no method version', () => {
    const r = repo();
    r.remove('method/versions/0.0.0-fixture.yaml');
    rmSync(r.path('products'), { recursive: true, force: true });
    r.commit('no method');
    const result = r.run('sensitivity', '--base', 'main');
    expect(result.code).toBe(2);
    expect(result.err).toContain('no method version at the head');
  });
});
