// Research data beyond the ranking (RD-M1): the release check and the bundle for fixtures/research-data,
// and one refusal per broken copy of it.
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildBundle, renderBundle } from './bundle.ts';
import { REPO_ROOT } from './cli.ts';
import { checkTree, formatIssue, inputFiles } from './content.ts';
import { cleanTemps, FIXTURE, put, researchTree, tempDir } from './test-support.ts';

afterAll(cleanTemps);

const AT = '2026-11-30T09:00:00Z';
const FULL = 'products/exchanges/exchange-full';
const PARTIAL = 'products/exchanges/exchange-partial';
const WALLET = 'products/hardware-wallets/wallet-traffic';
const SERIES = 'measurements/order-book-depth/exchanges/exchange-full.yaml';

const issuesOf = (root: string) => checkTree(root).issues.map(formatIssue);

const edit = (root: string, path: string, from: string, to: string) => {
  const file = join(root, path);
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`${path} does not contain ${from}`);
  writeFileSync(file, text.replace(from, to));
};

describe('research data: release check', () => {
  it('accepts the research data fixture tree', () => {
    const root = researchTree();
    const { content, issues } = checkTree(root);
    expect(issues).toEqual([]);
    expect(content.products.get('exchanges/exchange-full')?.events?.data.events).toHaveLength(17);
    expect(content.products.get('exchanges/exchange-partial')?.events?.data).toMatchObject({
      coverage: [{ kinds: ['theft', 'suspension'] }],
      events: [],
    });
    expect(
      content.products.get('hardware-wallets/wallet-traffic')?.events?.data.coverage,
    ).toBeUndefined();
    expect(
      content.products.get('hardware-wallets/wallet-traffic')?.traffic?.data.phases,
    ).toHaveLength(3);
    expect(content.products.get('exchanges/exchange-bare')?.events).toBeUndefined();
    expect([...content.measurementProtocols.keys()]).toEqual(['order-book-depth']);
    expect(content.measurements.map((entry) => entry.file)).toEqual([
      SERIES,
      'measurements/order-book-depth/exchanges/exchange-partial.yaml',
    ]);
    expect(inputFiles(root)).toContain(SERIES);
  });

  it('refuses an unknown evidence id in access, entities, events and traffic', () => {
    const root = researchTree();
    edit(root, `${FULL}/product.yaml`, 'evidence: [ev-help-at]', 'evidence: [ev-404]');
    edit(root, `${FULL}/product.yaml`, 'evidence: [ev-white-label]', 'evidence: [ev-405]');
    edit(root, `${FULL}/events.yaml`, 'evidence: [ev-incident-2024]', 'evidence: [ev-406]');
    edit(root, `${WALLET}/tests/traffic.yaml`, 'evidence: [ev-traffic-on]', 'evidence: [ev-407]');
    const not = (dir: string) => `(not in ${dir}/evidence.yaml)`;
    expect(issuesOf(root)).toEqual([
      `${FULL}/events.yaml: events[0].evidence[0]: unknown evidence id "ev-406" ${not(FULL)}`,
      `${FULL}/product.yaml: access.AT.evidence[0]: unknown evidence id "ev-404" ${not(FULL)}`,
      `${FULL}/product.yaml: entities.infrastructure_provider[0].evidence[0]: unknown evidence id "ev-405" ${not(FULL)}`,
      `${WALLET}/tests/traffic.yaml: phases[2].evidence[0]: unknown evidence id "ev-407" ${not(WALLET)}`,
    ]);
  });

  it('refuses desk-only fields and natural persons by name', () => {
    const root = researchTree();
    edit(
      root,
      `${FULL}/product.yaml`,
      '    status: excluded\n',
      '    status: excluded\n    tier: T1\n',
    );
    edit(
      root,
      `${PARTIAL}/product.yaml`,
      '      name: Exchange Partial AG',
      '      type: person\n      name: Exchange Partial AG',
    );
    edit(root, `${FULL}/events.yaml`, 'events:', 'gaps: []\nevents:');
    edit(
      root,
      `${WALLET}/events.yaml`,
      '    severity: high\n',
      '    severity: high\n    person: A. Person\n',
    );
    edit(root, SERIES, 'series:', 'reach_score: 4\nseries:');
    edit(
      root,
      `${WALLET}/assessment.yaml`,
      '      security: { status',
      '      security: { desk_ceiling: 75, status',
    );
    expect(issuesOf(root)).toEqual([
      `${SERIES}: reach_score: desk-only field (ADR-155): never in the reference repository`,
      `${FULL}/events.yaml: gaps: desk-only field (ADR-155): never in the reference repository`,
      `${FULL}/product.yaml: access.CH.tier: desk-only field (ADR-155): never in the reference repository`,
      `${PARTIAL}/product.yaml: entities.contracting[0].type: no natural persons: an entity is a legal person`,
      `${WALLET}/assessment.yaml: criteria.security.basis.security.desk_ceiling: desk-only field (ADR-155): never in the reference repository`,
      `${WALLET}/events.yaml: events[0].person: no natural persons: an entity is a legal person`,
    ]);
  });

  it('refuses events outside their coverage, an uncovered kind and an unlicensed tracker', () => {
    const root = researchTree();
    edit(root, `${FULL}/events.yaml`, "start: '2019'", "start: '2018'");
    edit(root, `${FULL}/events.yaml`, 'kind: outage', 'kind: vulnerability');
    edit(root, `${FULL}/events.yaml`, "start: '2026-10'", "start: '2026-11'");
    edit(
      root,
      `${PARTIAL}/events.yaml`,
      'events: []',
      "events: [{ id: evt-x, kind: theft, start: '2019-01-01', summary: Fictional., evidence: [ev-terms] }]",
    );
    edit(
      root,
      `${WALLET}/events.yaml`,
      '    unfixed: true\n',
      "    unfixed: true\n    fixed: '2025-03-01'\n",
    );
    expect(issuesOf(root)).toEqual([
      `${FULL}/events.yaml: events[16].start: outside the coverage of suspension (2014-01-01 to 2026-10-31)`,
      `${FULL}/events.yaml: events[1].start: outside the coverage of enforcement (2019-01-01 to 2026-10-31)`,
      `${FULL}/events.yaml: events[3].kind: kind vulnerability is not in coverage`,
      `${PARTIAL}/events.yaml: events[0].start: outside the coverage of theft (2020-01-01 to 2026-10-31)`,
      `${WALLET}/events.yaml: events[1].unfixed: not with a fixed date`,
    ]);
  });

  it('refuses an unquoted start or end, never reading it as a number or a timestamp', () => {
    const root = researchTree();
    edit(root, `${FULL}/events.yaml`, "start: '2016'", 'start: 2016');
    edit(root, `${FULL}/events.yaml`, "end: '2021-06'", 'end: 2021-06');
    edit(root, `${FULL}/events.yaml`, "start: '2021-05-19'", 'start: 2021-05-19');
    edit(root, `${FULL}/events.yaml`, "end: '2021-05-20'", 'end: 2021-05-20');
    const quoted = "must be a quoted date ('2021', '2021-05' or '2021-05-14')";
    expect(issuesOf(root)).toEqual([
      `${FULL}/events.yaml: events[0].start: ${quoted}`,
      `${FULL}/events.yaml: events[3].end: ${quoted}`,
      `${FULL}/events.yaml: events[4].end: ${quoted}`,
      `${FULL}/events.yaml: events[4].start: ${quoted}`,
    ]);
  });

  it('refuses a tracker amount whose sources state no licence', () => {
    const root = researchTree();
    edit(
      root,
      `${FULL}/evidence.yaml`,
      'sources: [src-example-tracker]',
      'sources: [src-example-provider]',
    );
    expect(issuesOf(root)).toEqual([
      `${FULL}/events.yaml: events[8].amount_basis: tracker: the evidence must cite a registered source with a stated licence`,
    ]);
  });

  it('refuses availability that disagrees with access', () => {
    const root = researchTree();
    edit(root, `${FULL}/product.yaml`, 'availability: [AT, DE, GB]', 'availability: [DE, GB, US]');
    expect(issuesOf(root)).toEqual([
      `${FULL}/product.yaml: availability: must be the jurisdictions access records as available (missing AT, not available in access: US)`,
    ]);
  });

  it('refuses a traffic recipient without data and a store basis', () => {
    const root = researchTree();
    edit(root, `${WALLET}/tests/traffic.yaml`, '        receives: [address]\n', '');
    edit(root, `${PARTIAL}/product.yaml`, 'basis: provider-terms', 'basis: app-store');
    const issues = issuesOf(root);
    expect(issues[0]).toMatch(new RegExp(`^${PARTIAL}/product.yaml: access.DE.basis: `));
    expect(issues[1]).toBe(
      `${WALLET}/tests/traffic.yaml: phases[1].hosts[1].receives: required with kind address_recipient`,
    );
    expect(issues).toHaveLength(2);
  });

  it('refuses basis keys outside the method and a not_applicable that disagrees with na', () => {
    const root = researchTree();
    edit(root, `${PARTIAL}/assessment.yaml`, '      incidents: { status', '      audits: { status');
    edit(
      root,
      `${FULL}/assessment.yaml`,
      '      spread: { status: not_applicable',
      '      spread: { status: found',
    );
    edit(root, `${WALLET}/assessment.yaml`, '      privacy: { status', '      tracking: { status');
    expect(issuesOf(root)).toEqual([
      `${FULL}/assessment.yaml: criteria.cost.basis.spread.status: must be not_applicable: the sub-score is na`,
      `${PARTIAL}/assessment.yaml: criteria.security.basis.audits: not a sub-criterion of security (has: custody-model, proof-of-reserves, incidents, protection-mechanisms)`,
      `${WALLET}/assessment.yaml: criteria.privacy.basis.tracking: not a sub-criterion of privacy (has: privacy)`,
    ]);
  });

  it('refuses product references that no release carries', () => {
    const root = researchTree();
    edit(
      root,
      `${FULL}/product.yaml`,
      'product: exchanges/exchange-partial',
      'product: exchanges/nowhere',
    );
    rmSync(join(root, `${PARTIAL}/assessment.yaml`));
    put(
      root,
      'products/exchanges/exchange-new/product.yaml',
      'id: exchanges/exchange-new\ncategory: exchanges\nname: Exchange New\nentities:\n  contracting:\n    - { jurisdictions: [all], name: New Ltd, country: DE, evidence: [ev-1] }\n  custodian: { product: exchanges/exchange-partial, evidence: [ev-1] }\n',
    );
    put(
      root,
      'products/exchanges/exchange-new/evidence.yaml',
      "product_id: exchanges/exchange-new\nitems:\n  - { id: ev-1, statement: Fictional., sources: [src-example-provider], retrieved_on: '2026-10-20' }\n",
    );
    expect(issuesOf(root)).toEqual([
      'products/exchanges/exchange-full/product.yaml: entities.infrastructure_provider[0].product: unknown product "exchanges/nowhere"',
      'products/exchanges/exchange-new/product.yaml: entities.custodian.product: product "exchanges/exchange-partial" is not assessed, so no release carries it',
    ]);
  });

  it('refuses mismatched ids, protocols and unexpected research files', () => {
    const root = researchTree();
    edit(
      root,
      `${FULL}/events.yaml`,
      'product_id: exchanges/exchange-full',
      'product_id: exchanges/exchange-bare',
    );
    edit(root, SERIES, 'protocol_version: 1.0.0', 'protocol_version: 1.1.0');
    edit(
      root,
      'measurements/order-book-depth/exchanges/exchange-partial.yaml',
      'product_id: exchanges/exchange-partial',
      'product_id: exchanges/exchange-full',
    );
    put(
      root,
      'measurements/swap-quote/exchanges/exchange-full.yaml',
      readFileSync(join(root, SERIES), 'utf8'),
    );
    put(
      root,
      'measurements/no-such/protocol.yaml',
      readFileSync(join(root, 'measurements/order-book-depth/protocol.yaml'), 'utf8'),
    );
    put(root, 'measurements/stray.yaml', 'x: 1\n');
    put(root, `${FULL}/tests/other.yaml`, 'x: 1\n');
    put(
      root,
      'measurements/order-book-depth/exchanges/exchange-ghost.yaml',
      readFileSync(join(root, SERIES), 'utf8').replace(
        'exchanges/exchange-full',
        'exchanges/exchange-ghost',
      ),
    );
    expect(issuesOf(root)).toEqual([
      'measurements/no-such/protocol.yaml: id: must match the directory (no-such)',
      "measurements/order-book-depth/exchanges/exchange-full.yaml: protocol_version: must be the protocol's version (1.0.0)",
      'measurements/order-book-depth/exchanges/exchange-ghost.yaml: product_id: unknown product "exchanges/exchange-ghost"',
      "measurements/order-book-depth/exchanges/exchange-ghost.yaml: protocol_version: must be the protocol's version (1.0.0)",
      'measurements/order-book-depth/exchanges/exchange-partial.yaml: product_id: must match the path (exchanges/exchange-partial)',
      'measurements/stray.yaml: (file): unexpected file in the reference tree',
      'measurements/swap-quote/exchanges/exchange-full.yaml: protocol: must match the directory (swap-quote)',
      `${FULL}/events.yaml: product_id: must be exchanges/exchange-full`,
      `${FULL}/tests/other.yaml: (file): unexpected file in the reference tree`,
    ]);
  });

  it('refuses a series whose protocol has no protocol file', () => {
    const root = researchTree();
    rmSync(join(root, 'measurements/order-book-depth/protocol.yaml'));
    expect(issuesOf(root)).toEqual([
      `${SERIES}: protocol: no measurements/order-book-depth/protocol.yaml`,
      'measurements/order-book-depth/exchanges/exchange-partial.yaml: protocol: no measurements/order-book-depth/protocol.yaml',
    ]);
  });
});

describe('research data: bundle', () => {
  it('carries every research block of the scored products, sorted', () => {
    const { library, checksums } = buildBundle({
      root: researchTree(),
      tag: 'ratings-2026-11-30',
      generatedAt: AT,
    });
    expect(library.events?.map((file) => file.product_id)).toEqual([
      'exchanges/exchange-full',
      'exchanges/exchange-partial',
      'hardware-wallets/wallet-traffic',
    ]);
    const settlement = library.events?.[0]?.events.find((e) => e.id === 'evt-2023-settlement');
    expect(settlement?.authority).toHaveLength(2);
    const fine = library.events?.[0]?.events.find((e) => e.id === 'evt-2025-fine');
    expect(fine?.authority).toEqual([{ name: 'Example Union Authority', country: 'EU' }]);
    expect(library.traffic?.map((file) => file.product_id)).toEqual([
      'hardware-wallets/wallet-traffic',
    ]);
    expect(library.measurement_protocols?.map((entry) => entry.id)).toEqual(['order-book-depth']);
    expect(library.measurements?.map((file) => file.product_id)).toEqual([
      'exchanges/exchange-full',
      'exchanges/exchange-partial',
    ]);
    const full = library.products.find((product) => product.id === 'exchanges/exchange-full');
    // A joint counterparty last, and two providers.
    expect(full?.entities?.contracting.map((entry) => entry.role)).toEqual([
      'terms',
      'terms',
      'fiat-funds',
      'terms',
    ]);
    expect(full?.entities?.infrastructure_provider).toHaveLength(2);
    expect(full?.access?.['US']).toMatchObject({ status: 'excluded', store_disagrees: true });
    expect(library.assessments[0]?.criteria['security']?.basis).toBeUndefined();
    expect(Object.keys(checksums)).toContain(SERIES);
  });

  it('leaves the research files of unassessed products out, and protocols nobody uses', () => {
    const root = researchTree();
    rmSync(join(root, `${PARTIAL}/assessment.yaml`));
    edit(
      root,
      `${FULL}/product.yaml`,
      '    - product: exchanges/exchange-partial\n',
      '    - entity: { name: Partial AG, country: AT }\n',
    );
    rmSync(join(root, SERIES));
    rmSync(join(root, `${FULL}/events.yaml`));
    rmSync(join(root, `${PARTIAL}/events.yaml`));
    rmSync(join(root, `${WALLET}/events.yaml`));
    const { library } = buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT });
    expect(library.measurements).toBeUndefined();
    expect(library.measurement_protocols).toBeUndefined();
    expect(library.events).toBeUndefined();
    expect(library.traffic).toHaveLength(1);
  });

  it('refuses a period that is not closed for publication at the release date', () => {
    expect(() =>
      buildBundle({
        root: researchTree(),
        tag: 'ratings-2026-10-15',
        generatedAt: '2026-10-15T09:00:00Z',
      }),
    ).toThrow(
      'period not closed for publication: publishable on 2026-10-30, the release is of 2026-10-15',
    );
  });

  it('adds no research key to a tree without research data', () => {
    const { library } = buildBundle({ root: FIXTURE, tag: 'ratings-2026-10-15', generatedAt: AT });
    for (const key of ['events', 'measurement_protocols', 'measurements', 'traffic']) {
      expect(Object.hasOwn(library, key)).toBe(false);
    }
  });
});

describe('licence catalogue (PP-M4)', () => {
  it('checks licences and register searches against the catalogue and the sources', () => {
    const root = researchTree();
    edit(
      root,
      `${FULL}/product.yaml`,
      '- regime: de-kwg-crypto-custody',
      '- regime: de-kwg-custody',
    );
    edit(root, `${FULL}/product.yaml`, "since: '2021-03'", "since: '2025-03'");
    edit(root, `${FULL}/product.yaml`, 'subdivision: US-TX', 'subdivision: CA-ON');
    edit(
      root,
      `${FULL}/product.yaml`,
      "register: src-example-search-register\n          checked_on: '2026-10-20'",
      "register: src-example-unknown\n          checked_on: '2999-01-01'",
    );
    const at = `${FULL}/product.yaml: entities.contracting`;
    expect(issuesOf(root)).toEqual([
      `${at}[0].licences[1].subdivision: must be a subdivision of US`,
      `${at}[0].register_checks[0].checked_on: 2999-01-01 is in the future`,
      `${at}[0].register_checks[0].register: unknown source "src-example-unknown"`,
      `${at}[1].licences[0].regime: regime "de-kwg-custody" is not in licences/regimes.yaml`,
    ]);
  });

  it('warns on a licence dated outside its regime, and needs both catalogue files', () => {
    const root = researchTree();
    edit(root, `${FULL}/product.yaml`, "since: '2021-03'", "since: '2025-03'");
    const { issues, warnings } = checkTree(root);
    expect(issues).toEqual([]);
    expect(warnings.map(formatIssue)).toContain(
      `${FULL}/product.yaml: entities.contracting[1].licences[0].since: 2025-03 is outside the regime de-kwg-crypto-custody (2020-01-01 to 2024-12-29)`,
    );
    rmSync(join(root, 'licences/services.yaml'));
    expect(issuesOf(root)).toEqual([
      'licences/services.yaml: (file): missing: the catalogue needs both files (licences/regimes.yaml is there)',
      `${FULL}/product.yaml: entities.contracting[0].licences[0].services[0]: service "custody-and-administration" is not in licences/services.yaml`,
      `${FULL}/product.yaml: entities.contracting[0].licences[0].services[1]: service "exchange-for-funds" is not in licences/services.yaml`,
      `${FULL}/product.yaml: entities.contracting[0].licences[1].services[0]: service "money-transmission" is not in licences/services.yaml`,
    ]);
  });

  it('bundles the catalogue, and refuses a search dated after the release', () => {
    const { library } = buildBundle({
      root: researchTree(),
      tag: 'ratings-2026-11-30',
      generatedAt: AT,
    });
    expect(library.licences?.regimes.map((regime) => `${regime.id}:${regime.kind}`)).toEqual([
      'mica:authorisation',
      'us-money-transmitter-licence:authorisation',
      'de-kwg-crypto-custody:authorisation',
      'pl-virtual-currency-register:register-entry',
    ]);
    expect(library.licences?.services.map((service) => service.id)).toEqual([
      'custody-and-administration',
      'exchange-for-funds',
      'money-transmission',
    ]);
    const full = library.products.find((product) => product.id === 'exchanges/exchange-full');
    expect(full?.entities?.contracting[0]?.register_checks?.[0]).toMatchObject({
      register: 'src-example-search-register',
      result: 'no-entry',
    });
    expect(() =>
      buildBundle({
        root: researchTree(),
        tag: 'ratings-2026-10-19',
        generatedAt: '2026-10-19T09:00:00Z',
      }),
    ).toThrow(/searched on 2026-10-20, after the release of 2026-10-19/);
  });
});

describe('criterion reasons: release check', () => {
  const ASSESSMENT = `${FULL}/assessment.yaml`;
  const at = (path: string) => `${ASSESSMENT}: ${path}`;

  it('accepts the fixture reasons without warnings, and bundles them', () => {
    const root = researchTree();
    expect(checkTree(root)).toMatchObject({ issues: [], warnings: [] });
    const { library } = buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT });
    const full = library.assessments.find((a) => a.product_id === 'exchanges/exchange-full');
    expect(full?.rated_for).toBe('DE');
    expect(full?.criteria['security']?.reasons?.['incidents']).toEqual({
      reason: 'Fictional. The March 2024 hot-wallet theft was made good within a week.',
      not_higher: 'Fictional. No status page history was read.',
      evidence: ['ev-incident-2024', 'ev-data-2025'],
    });
  });

  it('refuses rated_for outside availability, a missing key and evidence the criterion lacks', () => {
    const root = researchTree();
    edit(root, ASSESSMENT, 'rated_for: DE', 'rated_for: US');
    edit(
      root,
      ASSESSMENT,
      'evidence: [ev-terms]\n      proof',
      'evidence: [ev-white-label]\n      proof',
    );
    edit(
      root,
      ASSESSMENT,
      '      spread:\n        reason: Fictional. Closed to new retail customers (rule 8).\n',
      '',
    );
    expect(issuesOf(root)).toEqual([
      at(`criteria.cost.reasons: give a reason for every key (missing: spread)`),
      at(
        `criteria.security.reasons.custody-model.evidence[0]: "ev-white-label" is not in the criterion's evidence`,
      ),
      at(`rated_for: must be one of the product's availability codes (AT, DE, GB)`),
    ]);
  });

  it('refuses rated_for on a product without availability', () => {
    const root = researchTree();
    const bare = 'products/exchanges/exchange-bare';
    edit(
      root,
      `${bare}/assessment.yaml`,
      'method_version: 1.5.0+fixture',
      'method_version: 1.5.0+fixture\nrated_for: DE',
    );
    expect(issuesOf(root)).toContain(
      `${bare}/assessment.yaml: rated_for: the product has no availability, so it cannot be rated for DE`,
    );
  });
});

describe('research data: py-check', () => {
  const python = spawnSync('python3', ['--version']).status === 0;

  it.runIf(python)('names each planted reasons problem', () => {
    const root = researchTree();
    const bundle = renderBundle(buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT }));
    type Planted = {
      library: {
        assessments: {
          product_id: string;
          rated_for?: string;
          criteria: Record<string, { reasons?: Record<string, Record<string, unknown>> }>;
        }[];
      };
    };
    const raw = JSON.parse(bundle.bundle) as Planted;
    const full = raw.library.assessments.find((a) => a.product_id === 'exchanges/exchange-full');
    if (full === undefined) throw new Error('no exchange-full');
    full.rated_for = 'US';
    Object.assign(full.criteria['cost']?.reasons?.['spread'] ?? {}, { not_higher: 'More.' });
    Object.assign(full.criteria['security']?.reasons?.['incidents'] ?? {}, { evidence: ['ev-x'] });
    delete full.criteria['control']?.reasons?.['control'];
    const file = join(tempDir('bundle-'), 'reasons-bundle.json');
    writeFileSync(file, JSON.stringify(raw));
    const result = spawnSync(
      'python3',
      [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(1);
    const lines = result.stdout.split('\n').map((line) => line.trim());
    const at = 'exchanges/exchange-full';
    for (const expected of [
      `${at}.rated_for: US not in availability`,
      `${at}.criteria.cost.reasons.spread.not_higher: only below 100 (is na)`,
      `${at}.criteria.security.reasons.incidents.evidence: ev-x not in the criterion's evidence`,
      `${at}.criteria.control.reasons: keys [] != ['control']`,
    ]) {
      expect(lines).toContain(expected);
    }
  });

  it.runIf(python)('names each planted licence problem (PP-M4)', () => {
    const root = researchTree();
    const bundle = renderBundle(buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT }));
    type Entity = {
      register?: { source: string };
      licences?: Record<string, unknown>[];
      register_checks?: Record<string, unknown>[];
    };
    type Planted = {
      library: {
        products: { id: string; entities?: { contracting: Entity[] } }[];
        licences: { regimes: Record<string, unknown>[] };
      };
    };
    const raw = JSON.parse(bundle.bundle) as Planted;
    const full = raw.library.products.find((p) => p.id === 'exchanges/exchange-full');
    const [global, europe] = full?.entities?.contracting ?? [];
    if (global === undefined || europe === undefined) throw new Error('no entities');
    Object.assign(global.licences?.[0] ?? {}, { services: ['money-transmission'] });
    Object.assign(global.licences?.[1] ?? {}, { subdivision: 'CA-ON' });
    Object.assign(global.register_checks?.[0] ?? {}, {
      register: 'src-example-register',
      evidence: ['ev-x'],
      checked_on: '2026-12-01',
    });
    Object.assign(europe.licences?.[0] ?? {}, { regime: 'unknown' });
    Object.assign(raw.library.licences.regimes[0] ?? {}, { source: 'src-x' });
    const file = join(tempDir('bundle-'), 'licences-bundle.json');
    writeFileSync(file, JSON.stringify(raw));
    const result = spawnSync(
      'python3',
      [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(1);
    const lines = result.stdout.split('\n').map((line) => line.trim());
    const at = 'exchanges/exchange-full.entities.contracting';
    for (const expected of [
      `${at}[0].licences[0].services: money-transmission is not a mica service`,
      `${at}[0].licences[1].subdivision: CA-ON not in US`,
      `${at}[0].register_checks[0]: unknown evidence id ev-x`,
      `${at}[0].register_checks[0]: the entity has an entry in src-example-register`,
      `${at}[0].register_checks[0]: searched on 2026-12-01, after the release`,
      `${at}[1].licences[0].regime: unknown not in the catalogue`,
      'licences.regimes.mica: unknown source src-x',
    ]) {
      expect(lines).toContain(expected);
    }
  });

  it.runIf(python)('agrees with the research bundle and names each planted event problem', () => {
    const root = researchTree();
    const bundle = renderBundle(buildBundle({ root, tag: 'ratings-2026-11-30', generatedAt: AT }));
    const run = (text: string) => {
      const file = join(tempDir('bundle-'), `${String(text.length)}-bundle.json`);
      writeFileSync(file, text);
      return spawnSync(
        'python3',
        [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
        {
          encoding: 'utf8',
        },
      );
    };
    expect(run(bundle.bundle).stdout).toMatch(/^ok {3}/);
    type Planted = { library: { events: { events: Record<string, unknown>[] }[] } };
    const raw = JSON.parse(bundle.bundle) as Planted;
    const [full, , wallet] = raw.library.events;
    const at = (id: string) => full?.events.find((e) => e['id'] === id) ?? {};
    Object.assign(at('evt-2020-reprimand'), { start: '2018-01-01' });
    Object.assign(at('evt-2021-outage'), { ongoing: true, compensation: 'full' });
    Object.assign(at('evt-2024-hot-wallet'), { amount: 5 });
    Object.assign(at('evt-2025-account-data'), { amount_basis: 'press' });
    Object.assign(at('evt-2024-partner-loss'), { evidence: ['ev-incident-2024'] });
    Object.assign(at('evt-2025-fine'), { authority: [], individual: 'A. Person' });
    Object.assign(wallet?.events[0] ?? {}, { fixed: '2024-01-01', unfixed: true });
    Object.assign(at('evt-2016-cold-storage'), { end: '2015-12' });
    Object.assign(at('evt-2019-order'), { start: '2019-5' });
    Object.assign(at('evt-2021-degraded'), { end: '2021-13' });
    Object.assign(at('evt-2026-delays'), { start: '2026-11' });
    Object.assign(at('evt-2025-dns'), { start: 2025, end: '2025-02-14' });
    Object.assign(wallet?.events[1] ?? {}, { unfixed: undefined, fixed: '2025-03' });
    // A list of providers: each party is checked at its index.
    type Parties = { library: { products: { id: string; entities?: Record<string, unknown> }[] } };
    const product = (raw as unknown as Parties).library.products.find(
      (p) => p.id === 'exchanges/exchange-full',
    );
    const providers = product?.entities?.['infrastructure_provider'] as Record<string, unknown>[];
    Object.assign(providers[1] ?? {}, { evidence: ['ev-planted'] });
    const result = run(JSON.stringify(raw));
    expect(result.status).toBe(1);
    const lines = result.stdout.split('\n').map((line) => line.trim());
    const full_ = 'events.exchanges/exchange-full.events';
    for (const expected of [
      `${full_}[2]: start 2018-01-01 outside the coverage of enforcement`,
      `${full_}[4]: ongoing with an end`,
      `${full_}[4].compensation: only for kind theft`,
      `${full_}[7]: amount without currency or currency without amount`,
      `${full_}[13]: amount_basis must go with an amount`,
      `${full_}[8]: tracker amount without a cited source with a stated licence`,
      `${full_}[10].authority: must be a non-empty list`,
      `${full_}[10].individual: natural person`,
      `${full_}[0]: end before start`,
      `${full_}[1].start: 2019-5 not YYYY, YYYY-MM or YYYY-MM-DD`,
      `${full_}[3].end: 2021-13 not YYYY, YYYY-MM or YYYY-MM-DD`,
      `${full_}[16]: start 2026-11 outside the coverage of suspension`,
      'events.hardware-wallets/wallet-traffic.events[1].fixed: 2025-03 not YYYY-MM-DD',
      `${full_}[9].start: 2025 must be a quoted date ('2021', '2021-05' or '2021-05-14')`,
      'events.hardware-wallets/wallet-traffic.events[0]: fixed with unfixed',
      'events.hardware-wallets/wallet-traffic.events[0]: fixed before reported',
      'exchanges/exchange-full.entities.infrastructure_provider[1]: unknown evidence id ev-planted',
    ]) {
      expect(lines).toContain(expected);
    }
  });
});
