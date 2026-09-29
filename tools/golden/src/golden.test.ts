import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { frontier, overall, rank, type Weights } from '@whatthechain/scoring';
import {
  CASES,
  ROOT,
  caseWeights,
  casesFor,
  GENERIC_CASES,
  committedGoldenFiles,
  computeGolden,
  goldenFiles,
  loadFixture,
  serialise,
  staleGoldenFiles,
} from './golden.ts';

const fixture = loadFixture('appendix-a');
const { rules, products, defaultWeights } = fixture;
const id = (name: string) => `hardware-wallets/${name}`;
const product = (name: string) => {
  const found = products.find((p) => p.id === id(name));
  if (found === undefined) throw new Error(`missing fixture product ${name}`);
  return found;
};
const weightsOf = (name: string): Weights => {
  const spec = CASES.find((c) => c.name === name);
  if (spec === undefined) throw new Error(`missing case ${name}`);
  return caseWeights(spec, fixture);
};

describe('concept Appendix A (P1-M1 exit)', () => {
  it('reproduces the overall scores 82/85/79/64 under the default weights', () => {
    expect(
      ['hardware-a', 'hardware-b', 'mobile-c', 'mobile-d'].map((n) =>
        overall(product(n), defaultWeights, rules),
      ),
    ).toEqual([82, 85, 79, 64]);
  });

  it('uses the fixture default weights of the contract', () => {
    expect(defaultWeights).toEqual({
      security: 20,
      control: 15,
      cost: 10,
      regulatory: 10,
      privacy: 15,
      usability: 10,
      recovery: 5,
      compatibility: 15,
    });
  });

  it('reproduces the frontier of the table, without the retired product', () => {
    expect(frontier(products, rules)).toEqual({
      security: 94,
      control: 96,
      cost: 88,
      regulatory: 90,
      privacy: 91,
      usability: 89,
      recovery: 92,
      compatibility: 95,
    });
  });

  it('puts Mobile C and Hardware A on top with control and privacy at maximum', () => {
    const top = rank(products, weightsOf('control-privacy'), rules).ranked.slice(0, 2);
    expect(top.map((entry) => entry.id)).toEqual([id('mobile-c'), id('hardware-a')]);
  });

  it('puts Hardware B first when usability and compatibility are weighted', () => {
    expect(rank(products, weightsOf('usability-compatibility'), rules).ranked[0]?.id).toBe(
      id('hardware-b'),
    );
  });
});

describe('golden cases', () => {
  it('exercise round half even in both directions', () => {
    const weights = weightsOf('odd-half-even');
    const exact = (name: string) => {
      let numerator = 0;
      let denominator = 0;
      for (const criterion of rules.criteria) {
        const score = product(name).scores[criterion] ?? null;
        const weight = weights[criterion] ?? 0;
        if (score === null || weight === 0) continue;
        numerator += weight * score;
        denominator += weight;
      }
      return numerator / denominator;
    };
    expect([exact('hardware-a'), exact('hardware-b')]).toEqual([84.5, 85.5]);
    expect(overall(product('hardware-a'), weights, rules)).toBe(84);
    expect(overall(product('hardware-b'), weights, rules)).toBe(86);
  });

  it('exercise both null policies and the product id tie-break', () => {
    const ranked = rank(products, defaultWeights, rules).ranked;
    expect(ranked.slice(1, 3)).toEqual([
      { id: id('hardware-a'), overall: 82, gaps: [] },
      { id: id('hardware-e'), overall: 82, gaps: ['recovery'] },
    ]);
    const strict = rank(products, defaultWeights, { ...rules, nullPolicy: 'not_fully_rated' });
    expect(strict.notFullyRated.map((p) => p.id)).toEqual([id('hardware-e')]);
    expect(strict.ranked.map((entry) => entry.id)).not.toContain(id('hardware-e'));
  });

  it('never rank a retired product', () => {
    expect(product('hardware-f').retired).toBe(true);
    for (const spec of CASES) {
      const ranking = rank(products, caseWeights(spec, fixture), rules);
      expect(ranking.ranked.map((entry) => entry.id)).not.toContain(id('hardware-f'));
    }
  });
});

describe('golden files', () => {
  it('are up to date with the fixtures and the core (run `pnpm golden`)', () => {
    const expected = goldenFiles();
    expect(committedGoldenFiles()).toEqual([...expected.keys()].sort());
    expect(staleGoldenFiles(expected)).toEqual([]);
  });

  it('are formatted stably', () => {
    const text = serialise(computeGolden(fixture));
    expect(text).toBe(serialise(computeGolden(loadFixture('appendix-a'))));
    expect(text.endsWith('}\n')).toBe(true);
    expect(JSON.parse(text)).toEqual(computeGolden(fixture));
  });

  it('report a changed or an orphaned file as stale', () => {
    const expected = goldenFiles();
    const [path] = [...expected.keys()];
    if (path === undefined) throw new Error('no golden files');
    expect(staleGoldenFiles(new Map([...expected, [path, '{}\n']]))).toEqual([path]);
    expect(staleGoldenFiles(new Map())).toEqual(committedGoldenFiles());
  });
});

describe('py-check', () => {
  const python = spawnSync('python3', ['--version']).status === 0;
  const script = join(ROOT, 'tools/py-check/check.py');
  const temp = mkdtempSync(join(tmpdir(), 'py-check-'));
  afterAll(() => rmSync(temp, { recursive: true, force: true }));
  const run = (target: string) => spawnSync('python3', [script, target], { encoding: 'utf8' });

  it.runIf(python)('agrees with every committed golden file', () => {
    const result = run(join(ROOT, 'golden'));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.runIf(python)('fails loudly on a corrupted copy', () => {
    const [path] = committedGoldenFiles();
    if (path === undefined) throw new Error('no golden files');
    const golden = JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as {
      cases: { overall: Record<string, number | null> }[];
    };
    const first = golden.cases[0];
    if (first === undefined) throw new Error('no cases');
    first.overall[id('hardware-a')] = 83;
    const copy = join(temp, 'corrupted.json');
    writeFileSync(copy, JSON.stringify(golden));
    const result = run(copy);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('FAIL');
    expect(result.stderr).toContain('MISMATCH');
  });
});

describe('exchange, on-ramp and information-only fixtures (P2-M2)', () => {
  const overalls = (name: string) => {
    const loaded = loadFixture(name);
    return Object.fromEntries(
      loaded.products.map((p) => [p.id, overall(p, loaded.defaultWeights, loaded.rules)]),
    );
  };

  it('score the exchanges under the method v1.1.0 draft weights', () => {
    const exchanges = loadFixture('exchanges');
    expect(exchanges.defaultWeights).toEqual({
      security: 25,
      control: 20,
      cost: 15,
      regulatory: 15,
      privacy: 10,
      usability: 5,
      'liquidity-execution': 5,
      'fiat-access': 5,
    });
    expect(overalls('exchanges')).toEqual({
      'exchanges/exchange-a': 78,
      'exchanges/exchange-b': 77,
      'exchanges/exchange-c': 78,
      'exchanges/exchange-d': 63,
    });
    const ranked = rank(exchanges.products, exchanges.defaultWeights, exchanges.rules).ranked;
    expect(ranked.map((entry) => [entry.id, entry.gaps])).toEqual([
      ['exchanges/exchange-a', []],
      ['exchanges/exchange-c', ['liquidity-execution']],
      ['exchanges/exchange-b', []],
      ['exchanges/exchange-d', []],
    ]);
  });

  it('score the on-ramps and the information-only category', () => {
    expect(overalls('on-ramps')).toEqual({ 'on-ramps/on-ramp-a': 76, 'on-ramps/on-ramp-b': 73 });
    expect(overalls('privacy-assets')).toEqual({
      'privacy-assets/asset-a': 74,
      'privacy-assets/asset-b': 70,
    });
  });

  it('use weight 1 on every criterion in the equal case', () => {
    const onRamps = loadFixture('on-ramps');
    const spec = GENERIC_CASES.find((c) => c.name === 'equal');
    if (spec === undefined) throw new Error('missing case equal');
    expect(Object.values(caseWeights(spec, onRamps))).toEqual(Array(8).fill(1));
    expect(casesFor('exchanges')).toBe(GENERIC_CASES);
    expect(casesFor('appendix-a')).toBe(CASES);
  });
});
