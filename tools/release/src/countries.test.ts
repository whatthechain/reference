// The country comparison (ADR-193 of the platform): the release check and the bundle for a tree with
// the fixtures/countries rows, and one refusal per broken copy of it.
import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parseBundle } from '@whatthechain/scoring/schemas';
import { buildBundle, renderBundle } from './bundle.ts';
import { REPO_ROOT } from './cli.ts';
import { checkTree, formatIssue, inputFiles } from './content.ts';
import { cleanTemps, fixtureTree } from './test-support.ts';

afterAll(cleanTemps);

const AT = '2026-11-30T09:00:00Z';
const XA = 'countries/xa';

/** fixtures/appendix-a with the country fixtures (catalogue, three rows, their sources) added. */
function countriesTree(): string {
  const root = fixtureTree();
  cpSync(join(REPO_ROOT, 'fixtures', 'countries'), root, { recursive: true });
  return root;
}

const issuesOf = (root: string) => checkTree(root).issues.map(formatIssue);

const edit = (root: string, path: string, from: string, to: string) => {
  const file = join(root, path);
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`${path} does not contain ${from}`);
  writeFileSync(file, text.replace(from, to));
};

describe('countries: release check', () => {
  it('accepts the fixture rows and reads every file', () => {
    const root = countriesTree();
    const { content, issues } = checkTree(root);
    expect(issues).toEqual([]);
    expect(content.countryCatalogue?.data.criteria).toHaveLength(6);
    expect([...content.countries.keys()]).toEqual(['countries/xa', 'countries/xb', 'countries/xc']);
    expect(content.countries.get(XA)?.events?.data.events).toHaveLength(2);
    expect(content.countries.get('countries/xb')?.events).toBeUndefined();
    expect(inputFiles(root)).toEqual(
      expect.arrayContaining(['countries/catalogue.yaml', `${XA}/facts.yaml`]),
    );
  });

  it('refuses a row whose id is not its directory, and a directory without row.yaml', () => {
    const root = countriesTree();
    edit(root, `${XA}/row.yaml`, 'id: countries/xa', 'id: countries/xz');
    rmSync(join(root, 'countries/xb/row.yaml'));
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        `${XA}/row.yaml: id: must match the directory (countries/xa)`,
        'countries/xb/row.yaml: (file): missing: every country directory needs a row.yaml',
      ]),
    );
  });

  it('refuses rows without the catalogue, facts or evidence, and files of another row', () => {
    const root = countriesTree();
    rmSync(join(root, 'countries/catalogue.yaml'));
    rmSync(join(root, 'countries/xb/facts.yaml'));
    rmSync(join(root, 'countries/xb/evidence.yaml'));
    edit(root, `${XA}/events.yaml`, 'product_id: countries/xa', 'product_id: countries/xb');
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        'countries/catalogue.yaml: (file): missing: country rows need the catalogue',
        'countries/xb/facts.yaml: (file): missing: every country row needs facts.yaml',
        'countries/xb/evidence.yaml: (file): missing: every country row needs evidence.yaml',
        `${XA}/events.yaml: product_id: must be countries/xa`,
      ]),
    );
  });

  it('refuses desk-only keys, unknown sources and evidence, missing dates and unquoted event dates', () => {
    const root = countriesTree();
    edit(
      root,
      `${XA}/facts.yaml`,
      '    wealth-tax:\n',
      '    wealth-tax:\n      searched:\n      - a search log\n',
    );
    edit(
      root,
      `${XA}/evidence.yaml`,
      '      - src-example-statistics',
      '      - src-example-nowhere',
    );
    edit(root, 'countries/xb/facts.yaml', 'evidence:\n    - ev-001', 'evidence:\n    - ev-404');
    edit(root, `${XA}/events.yaml`, "start: '2009-03'", 'start: 2009');
    const issues = issuesOf(root);
    expect(issues).toContain(`${XA}/facts.yaml: criteria.tax.wealth-tax: unknown key "searched"`);
    expect(issues.some((issue) => issue.includes('missing: every country row'))).toBe(false);
    expect(issues).toEqual(
      expect.arrayContaining([
        `${XA}/evidence.yaml: items[1].sources[0]: unknown source "src-example-nowhere"`,
        'countries/xb/facts.yaml: profile.evidence: unknown evidence id "ev-404"',
        `${XA}/events.yaml: events[0].start: must be a quoted date ('2021', '2021-05' or '2021-05-14')`,
      ]),
    );
  });

  it('reports catalogue rules on the facts and evidence rules on the events', () => {
    const root = countriesTree();
    edit(root, `${XA}/facts.yaml`, "      in_force_from: '2020-01-01'\n", '');
    edit(root, `${XA}/facts.yaml`, '      data_year: 2024\n', '');
    edit(root, `${XA}/events.yaml`, '      - ev-002', '      - ev-999');
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        `${XA}/facts.yaml: criteria.tax.income-tax.in_force_from: a law or tax fact needs in_force_from or in_force_not_later_than`,
        `${XA}/facts.yaml: criteria.tax.tax-level.data_year: a bulk value needs data_year`,
        `${XA}/events.yaml: events[0].evidence: unknown evidence id "ev-999"`,
      ]),
    );
  });

  it('checks typed chart values and keeps platform criteria out of the rows', () => {
    const root = countriesTree();
    edit(root, `${XA}/facts.yaml`, 'top_rate: 47', "top_rate: '47 %'");
    edit(root, `${XA}/facts.yaml`, 'answer: by-residence', 'answer: abroad');
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          `${XA}/facts.yaml: criteria.tax.income-tax.pending[0].fields.top_rate:`,
        ),
        `${XA}/facts.yaml: criteria.general-tax.citizenship-taxation.fields.answer: "abroad" is not one of by-citizenship, by-residence`,
      ]),
    );
  });

  it('requires the catalogue-declared fields, typed, on found facts', () => {
    const root = countriesTree();
    edit(
      root,
      `${XA}/facts.yaml`,
      'compulsory_service_in_force: true',
      'compulsory_service_in_force: yes please',
    );
    edit(root, 'countries/xc/facts.yaml', 'code: en', 'code: eng-GB');
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        `${XA}/facts.yaml: criteria.state-society.conscription.details.compulsory_service_in_force: Invalid input: expected boolean, received string`,
        'countries/xc/facts.yaml: criteria.living.languages.details.authority_languages: 0.code: must be an ISO 639 code (two or three lower-case letters)',
      ]),
    );
    const missing = countriesTree();
    edit(
      missing,
      `${XA}/facts.yaml`,
      '        compulsory_service_in_force: true\n',
      '        none: true\n',
    );
    expect(issuesOf(missing)).toContain(
      `${XA}/facts.yaml: criteria.state-society.conscription.details.compulsory_service_in_force: required: the catalogue declares the boolean field compulsory_service_in_force`,
    );
  });
});

describe('countries: bundle', () => {
  it('carries the catalogue and every row with its files, and the bundle parses', () => {
    const root = countriesTree();
    const bundle = buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT });
    const countries = bundle.library.countries;
    expect(countries?.rows.map((row) => row.id)).toEqual([
      'countries/xa',
      'countries/xb',
      'countries/xc',
    ]);
    expect(countries?.facts.map((file) => file.product_id)).toEqual([
      'countries/xa',
      'countries/xb',
      'countries/xc',
    ]);
    expect(countries?.events?.map((file) => file.product_id)).toEqual(['countries/xa']);
    expect(bundle.library.products.some((product) => product.id.startsWith('countries/'))).toBe(
      false,
    );
    expect(Object.keys(bundle.checksums)).toEqual(
      expect.arrayContaining([`${XA}/facts.yaml`, 'countries/catalogue.yaml']),
    );
    expect(parseBundle(JSON.parse(renderBundle(bundle).bundle))).toEqual(bundle);
  });

  it('leaves countries out of a tree without rows', () => {
    const root = fixtureTree();
    const bundle = buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT });
    expect(bundle.library.countries).toBeUndefined();
    expect(renderBundle(bundle).bundle).not.toContain('"countries"');
  });
});

describe('countries: py-check', () => {
  const python = spawnSync('python3', ['--version']).status === 0;

  it.runIf(python)('agrees with the country bundle and names each planted problem', () => {
    const root = countriesTree();
    const bundle = renderBundle(buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT }));
    const run = (text: string, name: string) => {
      const file = join(root, '..', `${name}-bundle.json`);
      writeFileSync(file, text);
      return spawnSync(
        'python3',
        [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
        {
          encoding: 'utf8',
        },
      );
    };
    expect(run(bundle.bundle, 'clean').stdout).toMatch(/^ok {3}/);
    type Fact = Record<string, unknown>;
    type Planted = {
      library: {
        countries: {
          facts: {
            criteria: Record<string, Record<string, Fact & { parts?: Record<string, Fact> }>>;
          }[];
          events: { events: Record<string, unknown>[] }[];
        };
      };
    };
    const raw = JSON.parse(bundle.bundle) as Planted;
    const [xa, xb] = raw.library.countries.facts;
    const tax = xa!.criteria['tax']!;
    Object.assign(tax['income-tax']!, {
      evidence: ['ev-001', 'ev-404'],
      searched: ['a search log'],
    });
    Object.assign(tax['tax-level']!, { independent_sources: 3 });
    delete tax['wealth-tax']!['in_force_not_later_than'];
    Object.assign(xb!.criteria['tax']!['income-tax']!, { value: 'x' });
    delete xb!.criteria['residency']!['schools']!.parts!['language'];
    raw.library.countries.events[0]!.events[0]!['kind'] = 'theft';
    const society = xa!.criteria['state-society']!;
    (society['conscription']!['details'] as Record<string, unknown>)[
      'compulsory_service_in_force'
    ] = 'yes';
    delete (xa!.criteria['living']!['languages']!['details'] as Record<string, unknown>)[
      'authority_languages'
    ];
    (tax['tax-level']!['fields'] as Record<string, unknown>)['figure'] = {
      value: '38',
      period: 2024,
      coverage: 'national',
    };
    (xa!.criteria['general-tax']!['citizenship-taxation']!['fields'] as Record<string, unknown>)[
      'answer'
    ] = 'maybe';
    xa!.criteria['economy'] = { 'gdp-growth': tax['tax-level']! };
    const result = run(JSON.stringify(raw), 'planted');
    expect(result.status).toBe(1);
    const lines = result.stdout.split('\n').map((line) => line.trim());
    for (const expected of [
      'countries.facts[0].criteria.tax.income-tax.searched: desk-only field',
      'countries/xa.criteria.tax.income-tax: unknown evidence id ev-404',
      'countries/xa.criteria.tax.tax-level: independent_sources 3 > 1 source entries cited',
      'countries/xb.criteria.tax.income-tax: not_found with a value or a source count',
      "countries/xb.criteria.residency.schools: parts ['compulsory-years'] != ['compulsory-years', 'language']",
      'countries.events.countries/xa.events[0]: kind theft',
      'countries.events.countries/xa.events[0]: kind theft not in coverage',
      'countries/xa.criteria.state-society.conscription.details.compulsory_service_in_force: not true or false',
      'countries/xa.criteria.living.languages.details.authority_languages: required languages field missing',
      'countries/xa.criteria.tax.tax-level.fields.figure: value must be a number',
      "countries/xa.criteria.general-tax.citizenship-taxation.fields.answer: 'maybe' is not an answer",
      'countries/xa.criteria.economy: the platform fetches this criterion',
    ]) {
      expect(lines).toContain(expected);
    }
  });
});
