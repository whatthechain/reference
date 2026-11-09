import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parseBundle } from '@whatthechain/scoring/schemas';
import { BundleError, buildBundle, renderBundle, writeBundle } from './bundle.ts';
import { REPO_ROOT } from './cli.ts';
import { inputFiles, loadValidTree } from './content.ts';
import { scoreContent, scoringVersion } from './score.ts';
import {
  CHANGE,
  cleanTemps,
  EVIDENCE,
  FIXTURE,
  fixtureTree,
  notApplicableTree,
  publicationTree,
  put,
  tempDir,
  TRANSLATIONS_DE,
} from './test-support.ts';

afterAll(cleanTemps);

const AT = '2026-10-15T09:00:00Z';
const fixtureBundle = () =>
  buildBundle({ root: FIXTURE, tag: 'ratings-2026-10-15', generatedAt: AT });

function git(root: string, ...args: string[]): string {
  const result = spawnSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_AUTHOR_DATE: '2026-10-01T12:00:00Z',
      GIT_COMMITTER_DATE: '2026-10-01T12:00:00Z',
    },
  });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

/** A git repository holding a copy of the fixture tree, with one commit. */
function repository(): string {
  const root = fixtureTree();
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'tag.gpgsign', 'false');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'initial');
  return root;
}

describe('score', () => {
  it('recomputes Appendix A under the default weights, with frontier and ranking', () => {
    const report = scoreContent(loadValidTree(FIXTURE));
    const category = report.categories['hardware-wallets'];
    const overall = (name: string) =>
      category?.products[`hardware-wallets/${name}`]?.overall_default;
    expect(['hardware-a', 'hardware-b', 'mobile-c', 'mobile-d'].map(overall)).toEqual([
      82, 85, 79, 64,
    ]);
    expect(category?.frontier['cost']).toBe(88);
    expect(category?.ranking.slice(0, 3)).toEqual([
      { id: 'hardware-wallets/hardware-b', overall: 85, gaps: [] },
      { id: 'hardware-wallets/hardware-a', overall: 82, gaps: [] },
      { id: 'hardware-wallets/hardware-e', overall: 82, gaps: ['recovery'] },
    ]);
    expect(category?.products['hardware-wallets/hardware-f']?.retired).toBe(true);
    expect(report.scoring_version).toBe(scoringVersion());
    expect(report.rules.null_policy).toBe('ranked_with_gap');
  });
});

describe('bundle', () => {
  it('has the Appendix A shape and passes the bundle schema', () => {
    const bundle = fixtureBundle();
    expect(Object.keys(bundle)).toEqual([
      'tag',
      'method_version',
      'scoring_version',
      'generated_at',
      'licence',
      'rules',
      'categories',
      'changes',
      'library',
      'checksums',
    ]);
    expect(bundle).toMatchObject({
      tag: 'ratings-2026-10-15',
      method_version: '0.0.0-fixture',
      generated_at: AT,
      licence: 'CC-BY-4.0',
      changes: [],
    });
    expect(parseBundle(JSON.parse(renderBundle(bundle).bundle))).toEqual(bundle);
    expect(
      bundle.categories['hardware-wallets']?.products['hardware-wallets/hardware-e'],
    ).toMatchObject({
      overall_default: 82,
      overall_confidence: 'estimate',
      retired: false,
    });
  });

  it('carries the library: the parsed files behind the numbers, sorted by id', () => {
    const { library, categories } = fixtureBundle();
    expect(library.method.version).toBe('0.0.0-fixture');
    expect(library.categories.map((category) => category.id)).toEqual(['hardware-wallets']);
    const ids = Object.keys(categories['hardware-wallets']?.products ?? {});
    expect(library.products.map((product) => product.id)).toEqual(ids);
    expect(library.assessments.map((assessment) => assessment.product_id)).toEqual(ids);
    expect(library.assessments[0]?.criteria['security']).toEqual({
      score: 94,
      confidence: 'high',
      rationale: 'Fictional placeholder value from concept Appendix A.',
      evidence: [],
    });
    expect(library.products.find((product) => product.id.endsWith('hardware-f'))?.retired).toBe(
      true,
    );
    expect([library.evidence, library.sources, library.committee]).toEqual([[], [], []]);
    // ADR-162: the glossary, matrices, incidents and both registers are no longer carried.
    expect([
      library.glossary,
      library.matrices,
      library.incidents,
      library.institutions,
      library.market_symbols,
    ]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('carries criterion translations with the English they were made from (ADR-167)', () => {
    expect(fixtureBundle().library).not.toHaveProperty('method_translations');
    const root = fixtureTree();
    put(root, 'translations/de.yaml', TRANSLATIONS_DE);
    const bundle = buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: AT });
    expect(bundle.library.method_translations).toEqual([
      {
        language: 'de',
        category: 'hardware-wallets',
        criterion: 'cost',
        field: 'name',
        text: 'Kosten',
        state: 'draft',
        source_text: 'Cost',
      },
      {
        language: 'de',
        category: 'hardware-wallets',
        criterion: 'security',
        field: 'description',
        text: 'Secure Element, Open Source, Audits, Erfahrungswerte, Multisig.',
        state: 'approved',
        source_text: 'Secure element, open source, audits, track record, multisig support.',
      },
      {
        language: 'de',
        category: 'hardware-wallets',
        criterion: 'security',
        field: 'name',
        text: 'Sicherheit',
        state: 'approved',
        source_text: 'Security',
      },
    ]);
    expect(() => parseBundle(JSON.parse(renderBundle(bundle).bundle))).not.toThrow();
  });

  it('carries short names with the English name they shorten as their source', () => {
    const root = fixtureTree();
    put(
      root,
      'translations/en.yaml',
      'language: en\nmethod_version: 0.0.0-fixture\ncatalogues:\n  hardware-wallets:\n    regulatory:\n      short_name: Regulation\n      state: approved\n',
    );
    put(
      root,
      'translations/de.yaml',
      'language: de\nmethod_version: 0.0.0-fixture\ncatalogues:\n  hardware-wallets:\n    regulatory:\n      short_name: Regulierung\n      state: draft\n',
    );
    const bundle = buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: AT });
    const regulatory = bundle.library.method_translations?.map(
      ({ language, field, text, state, source_text }) => ({
        language,
        field,
        text,
        state,
        source_text,
      }),
    );
    const name = bundle.library.method.catalogues['hardware-wallets']?.criteria.find(
      (c) => c.id === 'regulatory',
    )?.name;
    expect(regulatory).toEqual([
      {
        language: 'de',
        field: 'short_name',
        text: 'Regulierung',
        state: 'draft',
        source_text: name,
      },
      {
        language: 'en',
        field: 'short_name',
        text: 'Regulation',
        state: 'approved',
        source_text: name,
      },
    ]);
    expect(() => parseBundle(JSON.parse(renderBundle(bundle).bundle))).not.toThrow();
  });

  it('carries high_means with the English description as its source', () => {
    const root = fixtureTree();
    put(
      root,
      'translations/en.yaml',
      'language: en\nmethod_version: 0.0.0-fixture\ncatalogues:\n  hardware-wallets:\n    cost:\n      high_means: it costs you less.\n      state: approved\n',
    );
    const bundle = buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: AT });
    const description = bundle.library.method.catalogues['hardware-wallets']?.criteria.find(
      (c) => c.id === 'cost',
    )?.description;
    expect(bundle.library.method_translations).toEqual([
      {
        language: 'en',
        category: 'hardware-wallets',
        criterion: 'cost',
        field: 'high_means',
        text: 'it costs you less.',
        state: 'approved',
        source_text: description,
      },
    ]);
    expect(() => parseBundle(JSON.parse(renderBundle(bundle).bundle))).not.toThrow();
  });

  it('leaves unassessed products out of the library, and keeps evidence and registers', () => {
    const root = fixtureTree();
    put(root, 'products/hardware-wallets/hardware-a/evidence.yaml', EVIDENCE);
    put(
      root,
      'products/hardware-wallets/hardware-z/product.yaml',
      'id: hardware-wallets/hardware-z\ncategory: hardware-wallets\nname: Hardware Z\n',
    );
    const { library } = buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: AT });
    expect(library.products.map((product) => product.id)).not.toContain(
      'hardware-wallets/hardware-z',
    );
    expect(library.evidence).toEqual([
      {
        product_id: 'hardware-wallets/hardware-a',
        items: [
          {
            id: 'ev-001',
            statement: 'The firmware is open source.',
            sources: ['src-example-vendor'],
            retrieved_on: '2026-09-01',
          },
        ],
      },
    ]);
    expect(library.sources.map((source) => source.id)).toEqual(['src-example-vendor']);
  });

  it('carries committee documents by path, hashed like their checksums', () => {
    const root = fixtureTree();
    const front = (kind: string, date: string, refs: string) =>
      `---\nkind: ${kind}\ndate: ${date}\ntitle: T\nrefs: [${refs}]\n---\nText.\n`;
    put(root, 'committee/minutes/2026-10-01.md', front('minutes', '2026-10-01', ''));
    put(
      root,
      'committee/disputes/D-2026-7K3QX9.md',
      front('dispute_decision', '2026-10-20', 'D-2026-7K3QX9'),
    );
    const bundle = buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: AT });
    const docs = bundle.library.committee ?? [];
    expect(docs.map((doc) => [doc.path, doc.kind])).toEqual([
      ['committee/disputes/D-2026-7K3QX9.md', 'dispute_decision'],
      ['committee/minutes/2026-10-01.md', 'minutes'],
    ]);
    for (const doc of docs) expect(bundle.checksums[doc.path]).toBe(doc.sha256);
  });

  it('is byte-identical across runs, and SHA256SUMS names its hash', () => {
    const outA = tempDir();
    const outB = tempDir();
    const options = { root: FIXTURE, tag: 'ratings-2026-10-15', generatedAt: AT };
    writeBundle({ ...options, outDir: outA });
    writeBundle({ ...options, outDir: outB });
    const text = readFileSync(join(outA, 'bundle.json'));
    expect(text.equals(readFileSync(join(outB, 'bundle.json')))).toBe(true);
    expect(readFileSync(join(outA, 'SHA256SUMS'), 'utf8')).toBe(
      `${createHash('sha256').update(text).digest('hex')}  bundle.json\n`,
    );
    expect(readFileSync(join(outB, 'SHA256SUMS'), 'utf8')).toBe(
      readFileSync(join(outA, 'SHA256SUMS'), 'utf8'),
    );
  });

  it('lists the sha256 of every input file, and only those', () => {
    const bundle = fixtureBundle();
    expect(Object.keys(bundle.checksums)).toEqual(inputFiles(FIXTURE));
    for (const [file, checksum] of Object.entries(bundle.checksums)) {
      const digest = createHash('sha256')
        .update(readFileSync(join(FIXTURE, file)))
        .digest('hex');
      expect(checksum).toBe(`sha256:${digest}`);
    }
  });

  it('never reads fixtures when bundling the repository', () => {
    expect(inputFiles(REPO_ROOT).filter((file) => file.startsWith('fixtures/'))).toEqual([]);
  });

  it('dates the bundle from SOURCE_DATE_EPOCH, then the commit time', () => {
    const root = repository();
    const byEpoch = buildBundle({
      root,
      tag: 'ratings-2026-10-15',
      env: { SOURCE_DATE_EPOCH: '1792054800' },
    });
    expect(byEpoch.generated_at).toBe('2026-10-15T09:00:00Z');
    expect(buildBundle({ root, tag: 'ratings-2026-10-15', env: {} }).generated_at).toBe(
      '2026-10-01T12:00:00Z',
    );
    expect(
      buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: '2026-10-15T09:00:00.000Z' })
        .generated_at,
    ).toBe(AT);
    expect(() =>
      buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: '2026-10-15' }),
    ).toThrow(BundleError);
    expect(() =>
      buildBundle({ root, tag: 'ratings-2026-10-15', env: { SOURCE_DATE_EPOCH: 'x' } }),
    ).toThrow('integer');
    expect(() => buildBundle({ root: fixtureTree(), tag: 'ratings-2026-10-15', env: {} })).toThrow(
      '--generated-at',
    );
  });

  it('takes the tag from --tag, a GitHub tag build or the release tag at HEAD', () => {
    const root = repository();
    const env = { SOURCE_DATE_EPOCH: '0' };
    expect(() => buildBundle({ root, env })).toThrow('no release tag at HEAD');
    expect(
      buildBundle({
        root,
        env: { ...env, GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'ratings-2026-11-01' },
      }).tag,
    ).toBe('ratings-2026-11-01');
    git(root, 'tag', 'not-a-release');
    git(root, 'tag', 'ratings-2026-10-15');
    expect(buildBundle({ root, env }).tag).toBe('ratings-2026-10-15');
    git(root, 'tag', 'ratings-2026-10-16');
    expect(() => buildBundle({ root, env })).toThrow('several release tags');
    expect(() => buildBundle({ root, env, tag: 'v1.0' })).toThrow('is not a release tag');
  });

  it('refuses a tag that points elsewhere, and a method tag for another version', () => {
    const root = repository();
    git(root, 'tag', 'ratings-2026-10-15');
    put(root, 'changes/2026-10-02-telemetry.yaml', CHANGE);
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'change');
    const env = { SOURCE_DATE_EPOCH: '0' };
    expect(() => buildBundle({ root, env, tag: 'ratings-2026-10-15' })).toThrow(
      'does not point at HEAD',
    );
    expect(() => buildBundle({ root, env, tag: 'method-v1.0.0' })).toThrow(
      'does not match the active method version',
    );
    expect(buildBundle({ root, env, tag: 'method-v0.0.0-fixture' }).method_version).toBe(
      '0.0.0-fixture',
    );
  });

  it('includes the change entries added since the previous release tag', () => {
    const root = repository();
    const env = { SOURCE_DATE_EPOCH: '0' };
    put(root, 'changes/2026-10-01-first.yaml', CHANGE);
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'first change');
    git(root, 'tag', 'ratings-2026-10-01');
    expect(buildBundle({ root, env }).changes.map((c) => c.new)).toEqual([78]);

    put(
      root,
      'changes/2026-10-10-second.yaml',
      CHANGE.replace('old: 74\n    new: 78', 'old: 78\n    new: 80'),
    );
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'second change');
    git(root, 'tag', 'ratings-2026-10-15');
    const bundle = buildBundle({ root, env });
    expect(bundle.changes).toEqual([
      {
        product: 'hardware-wallets/hardware-a',
        criterion: 'privacy',
        old: 78,
        new: 80,
        reason: 'Telemetry opt-out added.',
        sources: ['src-example-vendor'],
        event_type: 'event_driven',
      },
    ]);
    expect(buildBundle({ root, env, since: 'HEAD~2' }).changes).toHaveLength(2);
    expect(() => buildBundle({ root, env, since: 'no-such-ref' })).toThrow('unknown ref');
    expect(() =>
      buildBundle({ root: FIXTURE, tag: 'ratings-2026-10-15', generatedAt: AT, since: 'HEAD' }),
    ).toThrow('--since needs the root of a git work tree');
  });

  it('takes every change file when there is no git history', () => {
    const root = fixtureTree();
    put(root, 'changes/2026-10-01-first.yaml', CHANGE);
    expect(buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: AT }).changes).toHaveLength(
      1,
    );
  });

  it('refuses an invalid tree', () => {
    const root = fixtureTree();
    put(root, 'categories/broken.yaml', 'id: broken\n');
    expect(() => buildBundle({ root, tag: 'ratings-2026-10-15', generatedAt: AT })).toThrow(
      'validation issue',
    );
  });
});

describe('py-check on a bundle', () => {
  const python = spawnSync('python3', ['--version']).status === 0;
  const script = join(REPO_ROOT, 'tools/py-check/check.py');
  const run = (root: string, bundle: string) =>
    spawnSync('python3', [script, '--root', root, bundle], { encoding: 'utf8' });

  it.runIf(python)('agrees with a bundle built from the fixtures', () => {
    const out = tempDir();
    writeBundle({ root: FIXTURE, outDir: out, tag: 'ratings-2026-10-15', generatedAt: AT });
    const result = run(FIXTURE, join(out, 'bundle.json'));
    expect(result.stderr).toBe('');
    expect(result.stdout).toMatch(/^ok {3}/);
    expect(result.status).toBe(0);
  });

  it.runIf(python)('fails on a tampered score, frontier, checksum or file list', () => {
    const out = tempDir();
    writeBundle({ root: FIXTURE, outDir: out, tag: 'ratings-2026-10-15', generatedAt: AT });
    const original = readFileSync(join(out, 'bundle.json'), 'utf8');
    const tamper = (edit: (bundle: ReturnType<typeof fixtureBundle>) => void) => {
      const bundle = JSON.parse(original) as ReturnType<typeof fixtureBundle>;
      edit(bundle);
      const path = join(out, 'tampered.json');
      writeFileSync(path, JSON.stringify(bundle));
      return run(FIXTURE, path);
    };
    const category = (bundle: ReturnType<typeof fixtureBundle>) => {
      const found = bundle.categories['hardware-wallets'];
      if (found === undefined) throw new Error('no category');
      return found;
    };
    const cases = [
      tamper((b) => {
        const product = category(b).products['hardware-wallets/hardware-a'];
        if (product) product.overall_default = 83;
      }),
      tamper((b) => {
        category(b).frontier['cost'] = 61;
      }),
      tamper((b) => {
        const product = category(b).products['hardware-wallets/hardware-a'];
        if (product) product.scores['security'] = 93;
      }),
      tamper((b) => {
        b.checksums['categories/hardware-wallets.yaml'] = `sha256:${'0'.repeat(64)}`;
      }),
      tamper((b) => {
        delete b.checksums['categories/hardware-wallets.yaml'];
      }),
      tamper((b) => {
        const criterion = b.library.assessments[0]?.criteria['security'];
        if (criterion) criterion.score = 93;
      }),
    ];
    for (const result of cases) {
      expect(result.status).toBe(1);
      expect(result.stdout).toContain('FAIL');
      expect(result.stderr).toContain('MISMATCH');
    }
  });
});

describe('not applicable (method 1.5.0, rule 8)', () => {
  it('scores na with the 1.5.0 arithmetic and lists not-applicable criteria in the bundle', () => {
    const root = notApplicableTree();
    const bundle = buildBundle({ root, tag: 'ratings-2026-11-15', generatedAt: AT });
    expect(parseBundle(JSON.parse(renderBundle(bundle).bundle))).toBeDefined();
    const products = bundle.categories['exchanges']?.products ?? {};
    expect(products['exchanges/exchange-euro']).toMatchObject({
      scores: { security: 14, cost: null, usability: null, 'fiat-access': 75 },
      not_applicable: ['cost'],
    });
    expect(products['exchanges/exchange-rated']).not.toHaveProperty('not_applicable');
    const report = scoreContent(loadValidTree(root));
    expect(report.categories['exchanges']?.products['exchanges/exchange-closed']?.null_policy).toBe(
      'complete',
    );
    const file = join(root, 'bundle.json');
    writeFileSync(file, renderBundle(bundle).bundle);
    const py = spawnSync(
      'python3',
      [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
      {
        encoding: 'utf8',
      },
    );
    expect(py.stdout).toContain('ok ');
    expect(py.status).toBe(0);
  });

  it('refuses a bundle whose not_applicable differs from the library', () => {
    const bundle = buildBundle({
      root: notApplicableTree(),
      tag: 'ratings-2026-11-15',
      generatedAt: AT,
    });
    const raw = JSON.parse(renderBundle(bundle).bundle) as {
      categories: { exchanges: { products: Record<string, { not_applicable?: string[] }> } };
    };
    delete raw.categories.exchanges.products['exchanges/exchange-euro']?.not_applicable;
    expect(() => parseBundle(raw)).toThrow(
      'must list the criteria the assessment marks applicable: false (cost)',
    );
  });
});

describe('publication threshold (method 1.5.0)', () => {
  it('lists an on-ramp below 70 % as not fully rated, without an overall, and py-check agrees', () => {
    const root = publicationTree();
    const bundle = buildBundle({ root, tag: 'ratings-2026-11-15', generatedAt: AT });
    expect(parseBundle(JSON.parse(renderBundle(bundle).bundle))).toBeDefined();
    const report = scoreContent(loadValidTree(root)).categories['on-ramps'];
    expect(report?.ranking.map((entry) => entry.id)).toEqual([
      'on-ramps/ramp-strong',
      'on-ramps/ramp-weak',
      'on-ramps/ramp-at-seventy',
      'on-ramps/ramp-euro',
    ]);
    expect(report?.not_fully_rated).toEqual(['on-ramps/ramp-sixty-five']);
    expect(report?.products['on-ramps/ramp-sixty-five']?.null_policy).toBe('not_fully_rated');
    const category = bundle.categories['on-ramps'];
    expect(category?.products['on-ramps/ramp-sixty-five']).toMatchObject({
      overall_default: null,
      overall_confidence: null,
    });
    expect(category?.products['on-ramps/ramp-weak']).toMatchObject({
      overall_default: 64,
      overall_confidence: 'low',
      scores: { control: 25 },
      confidence: { control: 'low' },
    });
    const file = join(root, 'bundle.json');
    writeFileSync(file, renderBundle(bundle).bundle);
    const py = spawnSync(
      'python3',
      [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
      { encoding: 'utf8' },
    );
    expect(py.stdout).toContain('ok ');
    expect(py.status).toBe(0);
  });

  it('keeps a broker without crypto access out of the ranking (rule 25)', () => {
    const root = publicationTree('publication-brokers');
    const bundle = buildBundle({ root, tag: 'ratings-2026-11-15', generatedAt: AT });
    expect(
      bundle.categories['brokers']?.products['brokers/broker-no-crypto']?.overall_default,
    ).toBe(null);
    const report = scoreContent(loadValidTree(root)).categories['brokers'];
    expect(report?.not_fully_rated).toEqual(['brokers/broker-no-crypto']);
    expect(report?.ranking.map((entry) => entry.id)).toEqual([
      'brokers/broker-full',
      'brokers/broker-gap',
    ]);
  });
});
