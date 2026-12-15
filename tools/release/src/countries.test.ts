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
import { cleanTemps, fixtureTree, tempDir } from './test-support.ts';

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

/** Lists rows under the catalogue's wealth-tax: only they record it (researched_rows). */
const researchedRows = (root: string, rows: string[]) =>
  edit(
    root,
    'countries/catalogue.yaml',
    '      - id: wealth-tax\n        name: Wealth tax\n        description: Any tax on net wealth.\n        kind: orientation\n        speed: full\n',
    `      - id: wealth-tax\n        name: Wealth tax\n        description: Any tax on net wealth.\n        kind: orientation\n        speed: full\n        researched_rows: [${rows.join(', ')}]\n`,
  );
const XC_WEALTH_TAX =
  "    wealth-tax:\n      status: none_in_law\n      summary: Cordania levies no wealth tax.\n      value: null\n      evidence:\n        - ev-001\n      independent_sources: 1\n      checked_on: '2026-11-19'\n      in_force_not_later_than: '2026-11-19'\n      fields:\n        answer: not-levied\n";
const XC_WEALTH_TAX_NOT_READ =
  "    wealth-tax:\n      status: not_read\n      summary: Cordania's wealth tax law was not read.\n      reason: The tax office's page did not load, and no other issuer publishes the law.\n      value: null\n      independent_sources: 0\n      checked_on: '2026-11-19'\n";

describe('countries: release check', () => {
  it('accepts the fixture rows and reads every file', () => {
    const root = countriesTree();
    const { content, issues } = checkTree(root);
    expect(issues).toEqual([]);
    expect(content.countryCatalogue?.data.criteria).toHaveLength(6);
    expect([...content.countries.keys()]).toEqual([
      'countries/xa',
      'countries/xb',
      'countries/xc',
      'countries/xd',
    ]);
    expect(content.countries.get('countries/xd')?.row.data.depth).toBe('bulk');
    expect(content.countries.get(XA)?.row.data.depth).toBe('researched');
    expect([...content.countryShared.keys()]).toEqual(['eu']);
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

describe('countries: comparability (data model of 2026-12-09)', () => {
  it('reads the chart basis, scale order, part current, declared ends and the shared record', () => {
    const { content, issues } = checkTree(countriesTree());
    expect(issues).toEqual([]);
    const tax = content.countryCatalogue?.data.criteria.find((c) => c.id === 'tax');
    const holding = tax?.sub_criteria.find((s) => s.id === 'holding-period');
    expect(holding?.chart).toMatchObject({ order: 'scale', part: 'current' });
    expect(holding?.chart?.basis).toBe('A private person who buys today and sells later.');
    expect(content.countryShared.get('eu')?.data.facts['register']?.fields).toHaveProperty(
      'by_home_state',
    );
  });

  it('refuses an undeclared end, an end with a value and parts of part current not named by date', () => {
    const root = countriesTree();
    edit(root, `${XA}/facts.yaml`, 'end: no-tax', 'end: no-such-end\n          amount: 0');
    edit(root, `${XA}/facts.yaml`, 'acquired-before-2021-03-01:', 'before-the-reform:');
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        `${XA}/facts.yaml: criteria.tax.wealth-tax.fields.threshold: amount: an end has no amount`,
        `${XA}/facts.yaml: criteria.tax.wealth-tax.fields.threshold.end: "no-such-end" is not one of the declared ends (no-tax)`,
        `${XA}/facts.yaml: criteria.tax.holding-period.parts.before-the-reform: the chart compares today's case: name a part acquired-before-<date> or acquired-from-<date>`,
      ]),
    );
  });

  it('refuses a chart without basis where the new keys need it, and a scale with misplaced ends', () => {
    const root = countriesTree();
    edit(
      root,
      'countries/catalogue.yaml',
      '          basis: A private person who buys today and sells later.\n',
      '',
    );
    edit(
      root,
      'countries/catalogue.yaml',
      'Tax-free after a holding period\n',
      'Tax-free after a holding period\n                end: high\n',
    );
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        'countries/catalogue.yaml: criteria[0].sub_criteria[2].chart.basis: required with order, part current (R1)',
        'countries/catalogue.yaml: criteria[0].sub_criteria[2].fields.answer.answers: a scale has at most one low end and one high end',
      ]),
    );
  });

  it('asks only the rows researched_rows lists for that sub-criterion, and refuses it from others', () => {
    const root = countriesTree();
    researchedRows(root, ['countries/xa', 'countries/xb']);
    edit(root, 'countries/xc/facts.yaml', XC_WEALTH_TAX, '');
    expect(issuesOf(root)).toEqual([]);
    const bundle = buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT });
    const wealth = bundle.library.countries?.catalogue.criteria[0]?.sub_criteria.find(
      (sub) => sub.id === 'wealth-tax',
    );
    expect(wealth?.researched_rows).toEqual(['countries/xa', 'countries/xb']);

    const unlisted = countriesTree();
    researchedRows(unlisted, ['countries/xa', 'countries/xb']);
    expect(issuesOf(unlisted)).toEqual([
      'countries/xc/facts.yaml: criteria.tax.wealth-tax: not yet researched for this row: add the row to researched_rows when it is researched',
    ]);
    const missing = countriesTree();
    researchedRows(missing, ['countries/xa', 'countries/xc']);
    edit(missing, 'countries/xc/facts.yaml', XC_WEALTH_TAX, '');
    expect(issuesOf(missing)).toEqual([
      'countries/xb/facts.yaml: criteria.tax.wealth-tax: not yet researched for this row: add the row to researched_rows when it is researched',
      'countries/xc/facts.yaml: criteria.tax.wealth-tax: missing: every sub-criterion of the catalogue is recorded',
    ]);
  });

  it('carries a not_read fact with its reason, and refuses one without a reason or with typed values', () => {
    const root = countriesTree();
    edit(root, 'countries/xc/facts.yaml', XC_WEALTH_TAX, XC_WEALTH_TAX_NOT_READ);
    expect(issuesOf(root)).toEqual([]);
    const bundle = buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT });
    const xc = bundle.library.countries?.facts.find((row) => row.product_id === 'countries/xc');
    const wealth = xc?.criteria['tax']?.['wealth-tax'];
    expect(
      wealth !== undefined && 'status' in wealth ? [wealth.status, wealth.reason] : [],
    ).toEqual([
      'not_read',
      "The tax office's page did not load, and no other issuer publishes the law.",
    ]);

    const bare = countriesTree();
    edit(
      bare,
      'countries/xc/facts.yaml',
      XC_WEALTH_TAX,
      XC_WEALTH_TAX_NOT_READ.replace(/ {6}reason: .*\n/, ''),
    );
    expect(issuesOf(bare).some((issue) => issue.includes('required with not_read'))).toBe(true);
    const typed = countriesTree();
    edit(
      typed,
      'countries/xc/facts.yaml',
      XC_WEALTH_TAX,
      `${XC_WEALTH_TAX_NOT_READ}      fields:\n        answer: not-levied\n`,
    );
    expect(
      issuesOf(typed).some((issue) => issue.includes('a not_read fact has no typed value')),
    ).toBe(true);
  });

  it('asks a bulk-depth row for the bulk sub-criteria only, and no events', () => {
    const root = countriesTree();
    edit(root, 'countries/xd/row.yaml', 'depth: bulk', 'depth: researched');
    expect(issuesOf(root)).toContain(
      'countries/xd/facts.yaml: criteria.tax.income-tax: missing: every sub-criterion of the catalogue is recorded',
    );
    const extra = countriesTree();
    edit(
      extra,
      'countries/xd/facts.yaml',
      'criteria:\n  tax:\n',
      "criteria:\n  tax:\n    wealth-tax:\n      status: not_found\n      summary: Nothing was found for Deltaria.\n      independent_sources: 0\n      checked_on: '2026-12-09'\n",
    );
    writeFileSync(
      join(extra, 'countries/xd/events.yaml'),
      "product_id: countries/xd\ncoverage:\n  - kinds: [default]\n    from: '2000-01-01'\n    to: '2026-12-09'\nevents: []\n",
    );
    expect(issuesOf(extra)).toEqual(
      expect.arrayContaining([
        'countries/xd/facts.yaml: criteria.tax.wealth-tax: a bulk-depth row records the bulk sub-criteria only',
        'countries/xd/events.yaml: events: a bulk-depth row has no events until it is researched',
      ]),
    );
    const empty = countriesTree();
    edit(empty, 'countries/xd/facts.yaml', '    tax-level:', '    tax-level-gone:');
    expect(issuesOf(empty)).toEqual(
      expect.arrayContaining([
        'countries/xd/facts.yaml: criteria.tax.tax-level: missing: a bulk-depth row records every bulk sub-criterion',
      ]),
    );
  });

  it('checks the shared record against the catalogue and the rows that cite it', () => {
    const root = countriesTree();
    edit(root, 'countries/shared/eu/facts.yaml', '            authorised: null\n', '');
    edit(
      root,
      'countries/shared/eu/facts.yaml',
      '      - src-example-statistics',
      '      - src-example-nowhere',
    );
    edit(root, `${XA}/facts.yaml`, '- eu/register', '- eu/no-such-fact');
    expect(issuesOf(root)).toEqual(
      expect.arrayContaining([
        'countries/shared/eu/facts.yaml: facts.register.fields.by_home_state.rows[1].authorised: required: declared column (null where the source holds nothing)',
        'countries/shared/eu/facts.yaml: evidence[0].sources[0]: unknown source "src-example-nowhere"',
        `${XA}/facts.yaml: criteria.tax.tax-level.shared_from[0]: eu/no-such-fact is not a fact of the shared record`,
      ]),
    );
    const moved = countriesTree();
    edit(moved, 'countries/shared/eu/facts.yaml', 'record: eu', 'record: xx');
    expect(
      issuesOf(moved).some((issue) => issue.startsWith('countries/shared/eu/facts.yaml: record')),
    ).toBe(true);
    const table = countriesTree();
    edit(
      table,
      'countries/catalogue.yaml',
      '          more:\n            - threshold\n',
      '          more:\n            - threshold\n            - firms\n',
    );
    edit(
      table,
      'countries/catalogue.yaml',
      '          threshold:\n',
      '          firms:\n            type: list\n            items:\n              - name\n          threshold:\n',
    );
    expect(issuesOf(table)).toContain(
      'countries/catalogue.yaml: criteria[0].sub_criteria[1].fields.firms: a list field belongs in a shared record, not on a sub-criterion',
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
      'countries/xd',
    ]);
    expect(countries?.facts.map((file) => file.product_id)).toEqual([
      'countries/xa',
      'countries/xb',
      'countries/xc',
      'countries/xd',
    ]);
    expect(countries?.rows.map((row) => row.depth)).toEqual([
      'researched',
      'researched',
      'researched',
      'bulk',
    ]);
    expect(countries?.shared?.map((record) => record.record)).toEqual(['eu']);
    expect(Object.keys(bundle.checksums)).toContain('countries/shared/eu/facts.yaml');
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
      const file = join(tempDir('bundle-'), `${name}-bundle.json`);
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
    (tax['wealth-tax']!['fields'] as Record<string, unknown>)['threshold'] = {
      end: 'no-such-end',
      period: 2026,
    };
    const holding = tax['holding-period']!.parts!;
    holding['before-the-reform'] = holding['acquired-before-2021-03-01']!;
    delete holding['acquired-before-2021-03-01'];
    const xd = raw.library.countries.facts[3]!;
    xd.criteria['tax']!['wealth-tax'] = xb!.criteria['tax']!['wealth-tax']!;
    const shared = (
      raw.library.countries as unknown as { shared: { facts: Record<string, Fact> }[] }
    ).shared[0]!.facts['register']!;
    (shared['fields'] as Record<string, { rows: Record<string, unknown>[] }>)[
      'by_home_state'
    ]!.rows[0]!['extra'] = 1;
    tax['tax-level']!['shared_from'] = ['eu/no-such-fact'];
    const surcharge = (tax['income-tax']!['subnational'] as { low: Record<string, unknown> }).low;
    surcharge['tooltip'] = { top_rate: { value: '1 %', evidence: ['ev-405'] } };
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
      "countries/xa.criteria.tax.wealth-tax.fields.threshold: end 'no-such-end' is not a declared end",
      'countries/xa.criteria.tax.holding-period.parts.before-the-reform: not a part named by date',
      'countries/xd.criteria.tax.wealth-tax: a bulk-depth row records the bulk sub-criteria only',
      "countries.shared.eu.register.fields.by_home_state: rows[0]: keys ['authorised', 'entries', 'extra', 'home_state'] != ['authorised', 'entries', 'home_state']",
      'countries/xa.criteria.tax.tax-level: eu/no-such-fact is not a fact of the shared record',
      'countries/xa.criteria.tax.income-tax.subnational.low.tooltip.top_rate: not a tooltip field of the chart',
      'countries/xa.criteria.tax.income-tax: unknown evidence id ev-405',
    ]) {
      expect(lines).toContain(expected);
    }
  });

  it.runIf(python)(
    'reads researched_rows: listed rows record the sub-criterion, others may not',
    () => {
      const root = countriesTree();
      researchedRows(root, ['countries/xa', 'countries/xb']);
      edit(root, 'countries/xc/facts.yaml', XC_WEALTH_TAX, '');
      const bundle = renderBundle(
        buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT }),
      );
      const run = (text: string, name: string) => {
        const file = join(tempDir('bundle-'), `${name}-bundle.json`);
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
      type Planted = {
        library: {
          countries: {
            catalogue: {
              criteria: { sub_criteria: { id: string; researched_rows?: string[] }[] }[];
            };
            facts: { criteria: Record<string, Record<string, unknown>> }[];
          };
        };
      };
      const raw = JSON.parse(bundle.bundle) as Planted;
      const wealth = raw.library.countries.catalogue.criteria[0]!.sub_criteria.find(
        (sub) => sub.id === 'wealth-tax',
      )!;
      wealth.researched_rows = ['countries/xa', 'countries/xc'];
      const result = run(JSON.stringify(raw), 'planted');
      expect(result.status).toBe(1);
      const lines = result.stdout.split('\n').map((line) => line.trim());
      expect(lines).toContain(
        'countries/xb.criteria.tax.wealth-tax: not yet researched for this row (researched_rows)',
      );
      expect(lines).toContain('countries/xc.criteria.tax.wealth-tax: missing');
    },
  );

  it.runIf(python)(
    'reads not_read: a reason is required, and only there or with not_applicable',
    () => {
      const root = countriesTree();
      edit(root, 'countries/xc/facts.yaml', XC_WEALTH_TAX, XC_WEALTH_TAX_NOT_READ);
      const bundle = renderBundle(
        buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT }),
      );
      const run = (text: string, name: string) => {
        const file = join(tempDir('bundle-'), `${name}-bundle.json`);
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
      type Planted = {
        library: {
          countries: {
            facts: {
              product_id: string;
              criteria: Record<string, Record<string, Record<string, unknown>>>;
            }[];
          };
        };
      };
      const raw = JSON.parse(bundle.bundle) as Planted;
      const rows = raw.library.countries.facts;
      const xc = rows.find((row) => row.product_id === 'countries/xc')!;
      delete xc.criteria['tax']!['wealth-tax']!['reason'];
      const xa = rows.find((row) => row.product_id === 'countries/xa')!;
      xa.criteria['tax']!['income-tax']!['reason'] = 'x';
      const result = run(JSON.stringify(raw), 'planted');
      expect(result.status).toBe(1);
      const lines = result.stdout.split('\n').map((line) => line.trim());
      expect(lines).toContain('countries/xc.criteria.tax.wealth-tax: not_read without a reason');
      expect(lines).toContain(
        'countries/xa.criteria.tax.income-tax: a reason only with not_applicable or not_read',
      );
    },
  );
});
