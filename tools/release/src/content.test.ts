import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO_ROOT } from './cli.ts';
import {
  checkTree,
  formatIssue,
  inputFiles,
  loadValidTree,
  productInputs,
  ValidationError,
} from './content.ts';
import { CHANGE, cleanTemps, EVIDENCE, FIXTURE, fixtureTree, put, TERM } from './test-support.ts';

afterAll(cleanTemps);

const issuesOf = (root: string) => checkTree(root).issues.map(formatIssue);

const edit = (root: string, path: string, from: string, to: string) => {
  const file = join(root, path);
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`${path} does not contain ${from}`);
  writeFileSync(file, text.replace(from, to));
};

const HARDWARE_A = 'products/hardware-wallets/hardware-a';

describe('validate', () => {
  it('accepts the Appendix A fixture tree', () => {
    const { content, issues } = checkTree(FIXTURE);
    expect(issues).toEqual([]);
    expect(content.active?.data.version).toBe('0.0.0-fixture');
    expect(content.products.size).toBe(6);
    expect(productInputs(content, 'hardware-wallets').map((p) => p.id)[0]).toBe(
      'hardware-wallets/hardware-a',
    );
  });

  it('accepts evidence, sources, glossary terms, changes and a matrix that resolve', () => {
    const root = fixtureTree();
    put(root, `${HARDWARE_A}/evidence.yaml`, EVIDENCE);
    edit(root, `${HARDWARE_A}/assessment.yaml`, 'evidence: []', 'evidence: [ev-001]');
    put(
      root,
      'glossary/terms/seed-phrase.yaml',
      TERM('seed-phrase', 'explainer: explainer/seed-phrase\n'),
    );
    put(
      root,
      'glossary/terms/private-key.yaml',
      TERM('private-key', 'relations:\n  - type: related\n    term: seed-phrase\n'),
    );
    put(root, 'changes/2026-09-28-telemetry.yaml', CHANGE);
    put(root, 'changes/README.md', '# Changes\n');
    expect(issuesOf(root)).toEqual([]);
  });

  it('reports a dangling source id with file and path', () => {
    const root = fixtureTree();
    put(
      root,
      `${HARDWARE_A}/evidence.yaml`,
      EVIDENCE.replace('[src-example-vendor]', '[src-nobody-knows]'),
    );
    expect(issuesOf(root)).toEqual([
      `${HARDWARE_A}/evidence.yaml: items[0].sources[0]: unknown source "src-nobody-knows"`,
    ]);
  });

  it('reports an evidence id that the product has no evidence item for', () => {
    const root = fixtureTree();
    edit(root, `${HARDWARE_A}/assessment.yaml`, 'evidence: []', 'evidence: [ev-404]');
    expect(issuesOf(root)).toEqual([
      `${HARDWARE_A}/assessment.yaml: criteria.security.evidence[0]: unknown evidence id "ev-404" (not in ${HARDWARE_A}/evidence.yaml)`,
    ]);
  });

  it('reports a product whose category is not in the active method version', () => {
    const root = fixtureTree();
    put(root, 'categories/exchanges.yaml', 'id: exchanges\nname: Exchanges\ndescription: Test.\n');
    put(
      root,
      'products/exchanges/example-x/product.yaml',
      'id: exchanges/example-x\ncategory: exchanges\nname: Example X\n',
    );
    expect(issuesOf(root)).toEqual([
      'products/exchanges/example-x/product.yaml: category: category "exchanges" is not in the active method version 0.0.0-fixture',
    ]);
  });

  it('reports a product in a category without a category file, and a misplaced product', () => {
    const root = fixtureTree();
    edit(
      root,
      `${HARDWARE_A}/product.yaml`,
      'id: hardware-wallets/hardware-a',
      'id: hardware-wallets/other',
    );
    put(root, 'products/cold/x/product.yaml', 'id: cold/x\ncategory: cold\nname: X\n');
    expect(issuesOf(root)).toEqual([
      'products/cold/x/product.yaml: category: category "cold" is not in the active method version 0.0.0-fixture',
      'products/cold/x/product.yaml: category: unknown category "cold"',
      `${HARDWARE_A}/product.yaml: id: must match the directory (hardware-wallets/hardware-a)`,
    ]);
  });

  it('reports an assessment that names another method version, and unknown criteria', () => {
    const root = fixtureTree();
    edit(
      root,
      `${HARDWARE_A}/assessment.yaml`,
      'method_version: 0.0.0-fixture',
      'method_version: 1.0.0',
    );
    edit(root, `${HARDWARE_A}/assessment.yaml`, '  cost:', '  price:');
    expect(issuesOf(root)).toEqual([
      `${HARDWARE_A}/assessment.yaml: criteria.price: unknown criterion for hardware-wallets in method 0.0.0-fixture`,
      `${HARDWARE_A}/assessment.yaml: method_version: is 1.0.0, expected 0.0.0-fixture (the active method version)`,
    ]);
  });

  it('uses the highest method version as the active one', () => {
    const root = fixtureTree();
    const method = readFileSync(join(root, 'method/0.0.0-fixture.yaml'), 'utf8');
    put(root, 'method/0.1.0.yaml', method.replace('version: 0.0.0-fixture', 'version: 0.1.0'));
    const { content, issues } = checkTree(root);
    expect(content.active?.data.version).toBe('0.1.0');
    expect(issues).toHaveLength(6);
    expect(issues[0]?.message).toBe('is 0.0.0-fixture, expected 0.1.0 (the active method version)');
  });

  it('reports schema errors, invalid YAML, file name mismatches and unexpected files', () => {
    const root = fixtureTree();
    edit(root, `${HARDWARE_A}/assessment.yaml`, 'score: 94', 'score: 101');
    put(root, 'glossary/terms/wrong-name.yaml', TERM('seed-phrase'));
    put(root, 'sources/src-broken-yaml.yaml', 'id: [unclosed\n');
    put(root, 'products/hardware-wallets/hardware-a/availability.yaml', 'DE: true\n');
    put(root, 'categories/extra.yml', 'id: extra\n');
    put(root, 'method/0.0.1.yaml', 'version: 0.0.2\nrules: {}\n');
    const issues = issuesOf(root);
    expect(issues).toContain(
      `${HARDWARE_A}/assessment.yaml: criteria.security.score: must be at most 100`,
    );
    expect(issues).toContain(
      'glossary/terms/wrong-name.yaml: id: must match the file name (wrong-name)',
    );
    expect(
      issues.some((i) => i.startsWith('sources/src-broken-yaml.yaml: (file): invalid YAML')),
    ).toBe(true);
    expect(issues).toContain(
      `${HARDWARE_A}/availability.yaml: (file): unexpected file in the reference tree`,
    );
    expect(issues).toContain('categories/extra.yml: (file): unexpected file in the reference tree');
    expect(issues.some((i) => i.startsWith('method/0.0.1.yaml: rules.'))).toBe(true);
  });

  it('reports a version that does not match its file name, and a tree without a method', () => {
    const root = fixtureTree();
    const method = readFileSync(join(root, 'method/0.0.0-fixture.yaml'), 'utf8');
    rmSync(join(root, 'method'), { recursive: true });
    put(root, 'method/versions/1.0.0.yaml', method);
    expect(issuesOf(root)).toContain(
      'method/versions/1.0.0.yaml: version: must match the file name (1.0.0)',
    );
    expect(issuesOf(root)).toContain('method/versions: (file): no method version found');
  });

  it('reports glossary relations, confusions and explainers that do not resolve', () => {
    const root = fixtureTree();
    put(
      root,
      'glossary/terms/seed-phrase.yaml',
      TERM(
        'seed-phrase',
        'relations:\n  - type: broader\n    term: nothing-here\nconfusions:\n  - term: nor-here\n    explanation: Test.\nexplainer: glossary/seed-phrase\n',
      ),
    );
    expect(issuesOf(root)).toEqual([
      'glossary/terms/seed-phrase.yaml: confusions[0].term: unknown term "nor-here"',
      'glossary/terms/seed-phrase.yaml: explainer: must reference an explainer (explainer/<name>)',
      'glossary/terms/seed-phrase.yaml: relations[0].term: unknown term "nothing-here"',
    ]);
  });

  it('reports matrix, register and incident references that do not resolve', () => {
    const root = fixtureTree();
    put(
      root,
      'matrix/money.yaml',
      `id: money
title: Money in everyday life
forms: [{ id: cash, name: Cash }]
rows: [{ id: cash, form: cash, arrangement: held-by-you, name: Cash }]
properties: [{ id: privacy, name: Privacy }]
row_variants:
  - { row: cash, jurisdiction: US, status: to_verify, sources: [src-missing-three] }
cells:
  - { row: cash, property: privacy, value: High, sources: [src-missing-one], as_of: 2026-09-01 }
`,
    );
    put(
      root,
      'registers/institutions/inst-bafin.yaml',
      `id: inst-bafin
kind: institution
name: BaFin
jurisdiction: DE
tier: local
reason: Supervises providers in Germany.
status: first_classification
assigned_by: country-editor-de
assigned_at: 2026-10-08
equivalents: { AT: inst-fma-at, CH: none }
sources: [src-missing-four]
`,
    );
    put(
      root,
      'incidents/inc-2013-cy-bail-in.yaml',
      `id: inc-2013-cy-bail-in
title: Bail-in
date: 2013-03-16
jurisdictions: [CY]
kinds: [freeze]
summary: Test.
affected: Depositors.
money_affected: [bank-deposits]
sources: [src-missing-two]
`,
    );
    expect(issuesOf(root)).toEqual([
      'incidents/inc-2013-cy-bail-in.yaml: sources[0]: unknown source "src-missing-two"',
      'matrix/money.yaml: cells[0].sources[0]: unknown source "src-missing-one"',
      'matrix/money.yaml: row_variants[0].sources[0]: unknown source "src-missing-three"',
      'registers/institutions/inst-bafin.yaml: equivalents.AT: unknown entry "inst-fma-at"',
      'registers/institutions/inst-bafin.yaml: sources[0]: unknown source "src-missing-four"',
    ]);
  });

  it('reports market symbols with unknown sources, duplicates and foreign series', () => {
    const root = fixtureTree();
    const symbol = (id: string, extra: string) =>
      put(
        root,
        `registers/market-symbols/${id}.yaml`,
        `id: ${id}
venue: Test venue
quote_currency: USD
close_timezone: UTC
adjustment: none
added_at: 2026-10-03
${extra}`,
      );
    symbol(
      'sym-a',
      'symbol: CRYPTO:AUSD\nkind: asset_quote\nasset: btc\nsource: src-missing-five\n',
    );
    symbol(
      'sym-b',
      'symbol: CRYPTO:AUSD\nkind: asset_quote\nasset: btc\nsource: src-example-vendor\n',
    );
    symbol(
      'sym-c',
      'symbol: EXAMPLE:GOLD\nkind: series\nseries: example-gold-usd-close\nsource: src-example-vendor\n',
    );
    expect(issuesOf(root)).toEqual([
      'registers/market-symbols/sym-a.yaml: source: unknown source "src-missing-five"',
      'registers/market-symbols/sym-b.yaml: symbol: CRYPTO:AUSD is already registered as sym-a',
      'registers/market-symbols/sym-c.yaml: series: example-gold-usd-close is not a series of src-example-vendor',
    ]);
  });

  it('reports change entries for unknown products, criteria and sources, and bad file names', () => {
    const root = fixtureTree();
    put(
      root,
      'changes/2026-09-28-mixed.yaml',
      CHANGE.replace('criterion: privacy', 'criterion: colour').replace(
        'src-example-vendor',
        'src-gone-away',
      ) +
        `  - product: hardware-wallets/nope
    criterion: privacy
    old: null
    new: 50
    reason: New product.
    sources: []
    event_type: method_change
`,
    );
    put(root, 'changes/telemetry.yaml', CHANGE);
    expect(issuesOf(root)).toEqual([
      'changes/2026-09-28-mixed.yaml: changes[0].criterion: unknown criterion "colour" for hardware-wallets',
      'changes/2026-09-28-mixed.yaml: changes[0].sources[0]: unknown source "src-gone-away"',
      'changes/2026-09-28-mixed.yaml: changes[1].product: unknown product "hardware-wallets/nope"',
      'changes/telemetry.yaml: (file): must be named changes/<YYYY-MM-DD>-<slug>.yaml',
    ]);
  });

  it('validates wording lists, including the locale against the file name', () => {
    const root = fixtureTree();
    const en = readFileSync(join(REPO_ROOT, 'wording/en.yaml'), 'utf8');
    put(root, 'wording/en.yaml', en);
    put(root, 'wording/de.yaml', en);
    put(root, 'wording/es.yaml', 'locale: es\nrules: []\n');
    expect(issuesOf(root)).toEqual([
      'wording/de.yaml: locale: must match the file name (de)',
      'wording/es.yaml: rules: a language list needs at least one rule',
    ]);
  });

  it('validates per-jurisdiction wording lists against the file name and their language list', () => {
    const root = fixtureTree();
    const en = readFileSync(join(REPO_ROOT, 'wording/en.yaml'), 'utf8');
    put(root, 'wording/en.yaml', en);
    put(root, 'wording/en-GB.yaml', 'locale: en\njurisdiction: GB\nrules: []\n');
    expect(issuesOf(root)).toEqual([]);
    put(root, 'wording/en-US.yaml', 'locale: en\njurisdiction: GB\nrules: []\n');
    put(root, 'wording/de-AT.yaml', 'locale: de\njurisdiction: AT\nrules: []\n');
    put(root, 'wording/es-ES.yaml', 'locale: es\nrules: []\n');
    expect(issuesOf(root)).toEqual([
      'wording/de-AT.yaml: locale: has no language list wording/de.yaml (de-AT)',
      'wording/en-US.yaml: jurisdiction: must match the file name (en-US)',
      'wording/es-ES.yaml: rules: a language list needs at least one rule',
    ]);
  });

  it('reports a missing product.yaml and a catalogue without a category file', () => {
    const root = fixtureTree();
    rmSync(join(root, `${HARDWARE_A}/product.yaml`));
    rmSync(join(root, 'categories/hardware-wallets.yaml'));
    const issues = issuesOf(root);
    expect(issues).toContain(
      `${HARDWARE_A}/product.yaml: (file): missing: every product directory needs a product.yaml`,
    );
    expect(issues).toContain(
      'method/0.0.0-fixture.yaml: catalogues.hardware-wallets: no categories/hardware-wallets.yaml',
    );
  });

  it('skips products without an assessment when scoring', () => {
    const root = fixtureTree();
    rmSync(join(root, `${HARDWARE_A}/assessment.yaml`));
    const content = loadValidTree(root);
    expect(productInputs(content, 'hardware-wallets')).toHaveLength(5);
    expect(productInputs(content, 'mobile-wallets')).toEqual([]);
  });

  it('throws a ValidationError listing every issue from loadValidTree', () => {
    const root = fixtureTree();
    edit(root, `${HARDWARE_A}/assessment.yaml`, 'evidence: []', 'evidence: [ev-404]');
    expect(() => loadValidTree(root)).toThrow(ValidationError);
    expect(() => loadValidTree(root)).toThrow(/1 validation issue/);
  });
});

describe('committee documents', () => {
  const MINUTES = `---
kind: minutes
date: 2026-10-01
title: Minutes of the session on 1 October 2026
refs: [hardware-wallets/hardware-a]
---

## Attendance

Three members.
`;
  const DECISION = `---\r
kind: dispute_decision\r
date: 2026-10-20\r
title: Decision on dispute D-2026-7K3QX9\r
refs: [D-2026-7K3QX9]\r
---\r
The committee kept the score.\r
`;

  it('loads minutes and dispute decisions with their front matter, text and sha256', () => {
    const root = fixtureTree();
    put(root, 'committee/minutes/2026-10-01.md', MINUTES);
    put(root, 'committee/disputes/D-2026-7K3QX9.md', DECISION);
    put(root, 'committee/rules-of-procedure.md', '# Rules\n');
    const { content, issues } = checkTree(root);
    expect(issues).toEqual([]);
    expect(content.committee.map((entry) => entry.data)).toEqual([
      {
        path: 'committee/disputes/D-2026-7K3QX9.md',
        kind: 'dispute_decision',
        date: '2026-10-20',
        title: 'Decision on dispute D-2026-7K3QX9',
        refs: ['D-2026-7K3QX9'],
        body: 'The committee kept the score.',
        sha256: `sha256:${createHash('sha256').update(DECISION).digest('hex')}`,
      },
      expect.objectContaining({
        path: 'committee/minutes/2026-10-01.md',
        body: '## Attendance\n\nThree members.',
      }),
    ]);
    expect(inputFiles(root)).toContain('committee/rules-of-procedure.md');
  });

  it('reports misplaced files, missing or invalid front matter and schema errors', () => {
    const root = fixtureTree();
    put(root, 'committee/minutes/october.md', MINUTES);
    put(root, 'committee/minutes/2026-10-02.md', '# No front matter\n');
    put(root, 'committee/minutes/2026-10-03.md', '---\nkind: [\n---\nText\n');
    put(root, 'committee/minutes/2026-10-04.md', MINUTES);
    put(
      root,
      'committee/disputes/D-2026-7K3QX9.md',
      '---\nkind: minutes\ndate: 2026-10-20\ntitle: X\n---\n',
    );
    expect(issuesOf(root)).toEqual([
      'committee/disputes/D-2026-7K3QX9.md: body: must not be empty',
      'committee/disputes/D-2026-7K3QX9.md: kind: must be dispute_decision for committee/disputes/D-2026-7K3QX9.md',
      'committee/disputes/D-2026-7K3QX9.md: refs: must include the dispute id D-2026-7K3QX9',
      'committee/minutes/2026-10-02.md: (file): must start with YAML front matter between --- lines',
      expect.stringMatching(
        /^committee\/minutes\/2026-10-03\.md: \(front matter\): invalid YAML: /,
      ),
      'committee/minutes/2026-10-04.md: date: must match the date in the file name (2026-10-04)',
      'committee/minutes/october.md: (file): must be committee/minutes/<YYYY-MM-DD>[-<slug>].md or committee/disputes/<dispute id>.md',
    ]);
  });
});

describe('input files', () => {
  it('are the content directories only: never fixtures, golden files, tools or READMEs', () => {
    const files = inputFiles(REPO_ROOT);
    const top = new Set(files.map((file) => file.split('/')[0]));
    for (const dir of ['fixtures', 'golden', 'packages', 'tools', 'schemas', 'docs', '.github']) {
      expect(top.has(dir)).toBe(false);
    }
    expect(files.some((file) => file.endsWith('README.md'))).toBe(false);
    expect(files).toContain('wording/en.yaml');
  });
});
