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
import {
  CHANGE,
  cleanTemps,
  EVIDENCE,
  FIXTURE,
  fixtureTree,
  put,
  notApplicableTree,
  publicationTree,
  TRANSLATIONS_DE,
} from './test-support.ts';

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

  it('accepts evidence, sources and changes that resolve', () => {
    const root = fixtureTree();
    put(root, `${HARDWARE_A}/evidence.yaml`, EVIDENCE);
    edit(root, `${HARDWARE_A}/assessment.yaml`, 'evidence: []', 'evidence: [ev-001]');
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
    put(root, 'sources/src-wrong-name.yaml', 'id: src-example-vendor\n');
    put(root, 'sources/src-broken-yaml.yaml', 'id: [unclosed\n');
    put(root, 'products/hardware-wallets/hardware-a/availability.yaml', 'DE: true\n');
    put(root, 'categories/extra.yml', 'id: extra\n');
    put(root, 'method/0.0.1.yaml', 'version: 0.0.2\nrules: {}\n');
    const issues = issuesOf(root);
    expect(issues).toContain(
      `${HARDWARE_A}/assessment.yaml: criteria.security.score: must be at most 100`,
    );
    expect(issues.some((i) => i.startsWith('sources/src-wrong-name.yaml: '))).toBe(true);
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

  it('refuses the directories that moved to the editorial repository (ADR-162)', () => {
    const root = fixtureTree();
    put(root, 'glossary/terms/seed-phrase.yaml', 'id: seed-phrase\n');
    put(root, 'incidents/inc-2013-cy-bail-in.yaml', 'id: inc-2013-cy-bail-in\n');
    put(root, 'matrix/money.yaml', 'id: money\n');
    put(root, 'registers/institutions/inst-bafin.yaml', 'id: inst-bafin\n');
    put(root, 'registers/market-symbols/sym-a.yaml', 'id: sym-a\n');
    expect(issuesOf(root)).toEqual([
      'glossary: (directory): moved to the editorial repository (ADR-162 of the platform)',
      'incidents: (directory): moved to the editorial repository (ADR-162 of the platform)',
      'matrix: (directory): moved to the editorial repository (ADR-162 of the platform)',
      'registers/institutions: (directory): moved to the editorial repository (ADR-162 of the platform)',
      'registers/market-symbols: (directory): moved to the editorial repository (ADR-162 of the platform)',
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

  it('loads criterion translations by language (ADR-167 of the platform)', () => {
    const root = fixtureTree();
    put(root, 'translations/de.yaml', TRANSLATIONS_DE);
    const { content, issues } = checkTree(root);
    expect(issues).toEqual([]);
    expect(content.translations.get('de')?.data.catalogues['hardware-wallets']).toEqual({
      security: {
        name: 'Sicherheit',
        description: 'Secure Element, Open Source, Audits, Erfahrungswerte, Multisig.',
        state: 'approved',
      },
      cost: { name: 'Kosten', state: 'draft' },
    });
  });

  it('reports translations of an unknown method version, catalogue or criterion', () => {
    const root = fixtureTree();
    put(root, 'translations/es.yaml', TRANSLATIONS_DE);
    put(
      root,
      'translations/de.yaml',
      TRANSLATIONS_DE.replace('    cost:', '    price:').replace(
        '  hardware-wallets:',
        '  exchanges:\n    security: { name: Sicherheit, state: draft }\n  hardware-wallets:',
      ),
    );
    expect(issuesOf(root)).toEqual([
      'translations/de.yaml: catalogues.exchanges: no catalogue "exchanges" in method 0.0.0-fixture',
      'translations/de.yaml: catalogues.hardware-wallets.price: no criterion "price" in hardware-wallets of method 0.0.0-fixture',
      'translations/es.yaml: language: must match the file name (es)',
    ]);
    put(
      root,
      'translations/es.yaml',
      TRANSLATIONS_DE.replace('language: de', 'language: es').replace('0.0.0-fixture', '9.9.9'),
    );
    put(root, 'translations/de.yaml', TRANSLATIONS_DE.replace('      name: Kosten\n', ''));
    expect(issuesOf(root)).toEqual([
      'translations/de.yaml: catalogues.hardware-wallets.cost: a translation needs a name, a description, a short name or high_means',
      'translations/es.yaml: method_version: no method version 9.9.9',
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

describe('not applicable (method 1.5.0, rule 8)', () => {
  it('accepts the not-applicable fixture tree', () => {
    expect(issuesOf(notApplicableTree())).toEqual([]);
  });

  it('refuses na and applicable: false in an assessment for method 1.4.0', () => {
    const root = notApplicableTree();
    const from = join(root, 'method/1.5.0+fixture.yaml');
    writeFileSync(
      join(root, 'method/1.4.0.yaml'),
      readFileSync(from, 'utf8').replace('version: 1.5.0+fixture', 'version: 1.4.0'),
    );
    rmSync(from);
    for (const name of ['exchange-euro', 'exchange-closed', 'exchange-rated']) {
      edit(
        root,
        `products/exchanges/${name}/assessment.yaml`,
        'method_version: 1.5.0+fixture',
        'method_version: 1.4.0',
      );
    }
    const issues = issuesOf(root);
    expect(issues).toContain(
      'products/exchanges/exchange-euro/assessment.yaml: criteria.cost.applicable: needs method 1.5.0 or later (assessment is 1.4.0)',
    );
    expect(issues).toContain(
      'products/exchanges/exchange-euro/assessment.yaml: criteria.fiat-access.sub_scores.local-rails: "na" needs method 1.5.0 or later (assessment is 1.4.0)',
    );
    expect(issues.some((issue) => issue.startsWith('products/exchanges/exchange-rated/'))).toBe(
      true,
    );
  });
});

describe('publication threshold and weak partial criteria (method 1.5.0)', () => {
  const WEAK = 'products/on-ramps/ramp-weak/assessment.yaml';

  it('accepts the on-ramp and broker fixture trees', () => {
    expect(issuesOf(publicationTree())).toEqual([]);
    expect(issuesOf(publicationTree('publication-brokers'))).toEqual([]);
  });

  it('refuses a weak partial criterion left null, and names the case', () => {
    const root = publicationTree();
    edit(
      root,
      WEAK,
      'score: 25\n    confidence: low\n    rationale: Fictional placeholder value.\n    partial: true',
      'score: null\n    confidence: null',
    );
    expect(issuesOf(root)).toEqual([
      `${WEAK}: criteria.control.score: is null, but the criterion is scored below the minimum share: every rated sub-score is at most 50 (the rated sub-criteria carry weight 55, less than 60): the score is 25, confidence low, partial: true`,
    ]);
  });

  it('refuses a weak partial criterion without the marker or above confidence low', () => {
    const root = publicationTree();
    edit(
      root,
      WEAK,
      'confidence: low\n    rationale: Fictional placeholder value.\n    partial: true',
      'confidence: medium\n    rationale: Fictional placeholder value.',
    );
    expect(issuesOf(root)).toEqual([
      `${WEAK}: criteria.control.confidence: must be low: the criterion is scored below the minimum share: every rated sub-score is at most 50`,
      `${WEAK}: criteria.control.partial: required: the criterion is scored below the minimum share: every rated sub-score is at most 50`,
    ]);
  });

  it('refuses the catalogue keys in a method before 1.5.0', () => {
    const root = publicationTree();
    edit(root, 'method/1.5.0+fixture.yaml', 'version: 1.5.0+fixture', 'version: 1.4.0');
    const issues = issuesOf(root);
    expect(issues.some((issue) => issue.includes('publication: needs method 1.5.0 or later'))).toBe(
      true,
    );
  });
});
