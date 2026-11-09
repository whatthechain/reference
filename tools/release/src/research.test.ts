// Research data beyond the ranking (RD-M1): the release check and the bundle for fixtures/research-data,
// and one refusal per broken copy of it.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildBundle } from './bundle.ts';
import { checkTree, formatIssue, inputFiles } from './content.ts';
import { cleanTemps, FIXTURE, put, researchTree } from './test-support.ts';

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
    expect(content.products.get('exchanges/exchange-full')?.events?.data.events).toHaveLength(2);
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
      `${FULL}/product.yaml: entities.infrastructure_provider.evidence[0]: unknown evidence id "ev-405" ${not(FULL)}`,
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
      'products/exchanges/exchange-full/product.yaml: entities.infrastructure_provider.product: unknown product "exchanges/nowhere"',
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
    expect(library.events?.map((file) => file.product_id)).toEqual(['exchanges/exchange-full']);
    expect(library.traffic?.map((file) => file.product_id)).toEqual([
      'hardware-wallets/wallet-traffic',
    ]);
    expect(library.measurement_protocols?.map((entry) => entry.id)).toEqual(['order-book-depth']);
    expect(library.measurements?.map((file) => file.product_id)).toEqual([
      'exchanges/exchange-full',
      'exchanges/exchange-partial',
    ]);
    const full = library.products.find((product) => product.id === 'exchanges/exchange-full');
    expect(full?.entities?.contracting.map((entry) => entry.role)).toEqual([
      'terms',
      'terms',
      'fiat-funds',
    ]);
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
      '    product: exchanges/exchange-partial\n',
      '    entity: { name: Partial AG, country: AT }\n',
    );
    rmSync(join(root, SERIES));
    rmSync(join(root, `${FULL}/events.yaml`));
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
