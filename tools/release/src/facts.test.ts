// Product facts (PF-M1): the release check and the bundle for fixtures/product-facts, one refusal per
// broken copy of it, and the Python checker on a bundle with planted problems.
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildBundle, renderBundle } from './bundle.ts';
import { REPO_ROOT } from './cli.ts';
import { checkTree, formatIssue } from './content.ts';
import { cleanTemps, factsTree, FIXTURE, researchTree, tempDir } from './test-support.ts';

afterAll(cleanTemps);

const AT = '2026-12-07T09:00:00Z';
const TAG = 'ratings-2026-12-07';
const P = 'products/exchanges';
const FULL = `${P}/facts-full`;
const BANK = `${P}/facts-bank`;
const M = 'measurements';

const issuesOf = (root: string) => checkTree(root).issues.map(formatIssue);

const edit = (root: string, path: string, from: string, to: string) => {
  const file = join(root, path);
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`${path} does not contain ${from}`);
  writeFileSync(file, text.replace(from, to));
};

describe('product facts: release check', () => {
  it('accepts the product facts fixture tree', () => {
    const { content, issues, warnings } = checkTree(factsTree());
    expect(issues).toEqual([]);
    expect(warnings).toEqual([]);
    const offers = [...content.products.values()].filter((entry) => entry.offer !== undefined);
    expect(offers.map((entry) => entry.id)).toEqual([
      'exchanges/facts-bank',
      'exchanges/facts-broker',
      'exchanges/facts-full',
      'exchanges/facts-partial',
      'exchanges/facts-unknown',
    ]);
    expect(content.products.get('exchanges/facts-none')?.offer).toBeUndefined();
    expect([...content.measurementProtocols.keys()].sort()).toEqual([
      'asset-list',
      'order-book-depth',
      'reported-volume',
      'reserves',
      'web-security',
    ]);
    expect(content.measurements).toHaveLength(7);
  });

  it('refuses unknown evidence ids, an offer without an assessment and a market other than rated_for', () => {
    const root = factsTree();
    edit(root, `${FULL}/offer.yaml`, 'evidence: [ev-gb]', 'evidence: [ev-404]');
    edit(root, `${FULL}/offer.yaml`, 'market: DE', 'market: AT');
    rmSync(join(root, `${P}/facts-unknown/assessment.yaml`));
    edit(root, `${P}/facts-partial/assessment.yaml`, 'rated_for: DE\n', '');
    const not = `(not in ${FULL}/evidence.yaml)`;
    expect(issuesOf(root)).toEqual([
      `${FULL}/offer.yaml: by_market.GB.products.staking.evidence[0]: unknown evidence id "ev-404" ${not}`,
      `${FULL}/offer.yaml: market: must be the assessment's rated_for (DE)`,
      `${P}/facts-partial/offer.yaml: market: must be the assessment's rated_for (none)`,
      `${P}/facts-unknown/offer.yaml: (file): the product has no assessment, so no release carries its offer`,
    ]);
  });

  it('refuses desk-only keys and persons by name, an amount without a currency and a third-party count', () => {
    const root = factsTree();
    edit(root, `${FULL}/offer.yaml`, 'market: DE', 'market: DE\nsearched: [terms]');
    edit(
      root,
      `${FULL}/offer.yaml`,
      'name: Example Custody AG',
      'name: Example Custody AG, note: x',
    );
    edit(root, `${BANK}/offer.yaml`, 'trust:', 'trust:\n  team_page: { ceo: A. Person }');
    edit(root, `${P}/facts-broker/offer.yaml`, 'breadth:', 'tier: T2\nbreadth:');
    edit(root, `${P}/facts-partial/offer.yaml`, 'method: provider-claim', 'method: third-party');
    expect(issuesOf(root)).toEqual([
      `${BANK}/offer.yaml: trust.team_page.ceo: no natural persons: an entity is a legal person`,
      `${P}/facts-broker/offer.yaml: tier: desk-only field (ADR-155): never in the reference repository`,
      `${FULL}/offer.yaml: searched: desk-only field (ADR-155): never in the reference repository`,
      `${FULL}/offer.yaml: trust.custodians.items[0].note: desk-only field (ADR-155): never in the reference repository`,
      `${P}/facts-partial/offer.yaml: breadth.spot_assets.method: third-party counts never enter the reference (ADR-199, ADR-200)`,
    ]);
    const amount = factsTree();
    edit(
      amount,
      `${BANK}/offer.yaml`,
      '    amount: 100000\n    currency: EUR\n',
      '    amount: 100000\n',
    );
    expect(issuesOf(amount)).toEqual([
      `${BANK}/offer.yaml: trust.account_guarantee.currency: amount and currency go together`,
    ]);
  });

  it('refuses snapshots under a series protocol and a snapshot protocol without snapshots', () => {
    const root = factsTree();
    edit(root, `${M}/web-security/protocol.yaml`, 'kind: snapshot', 'kind: series');
    edit(root, `${M}/asset-list/exchanges/facts-full.yaml`, 'snapshots:', 'retired_snapshots:');
    const issues = issuesOf(root);
    expect(issues).toContain(
      `${M}/web-security/exchanges/facts-broker.yaml: snapshots: protocol web-security is a series protocol: no snapshots`,
    );
    expect(issues).toContain(
      `${M}/web-security/exchanges/facts-full.yaml: snapshots: protocol web-security is a series protocol: no snapshots`,
    );
    expect(issues).toContain(
      `${M}/asset-list/exchanges/facts-full.yaml: (root): unknown key "retired_snapshots"`,
    );
    const bare = factsTree();
    const file = join(bare, `${M}/asset-list/exchanges/facts-full.yaml`);
    const text = readFileSync(file, 'utf8');
    writeFileSync(file, text.slice(0, text.indexOf('snapshots:')));
    expect(issuesOf(bare)).toEqual([
      `${M}/asset-list/exchanges/facts-full.yaml: (file): protocol asset-list takes snapshots: the file has none`,
    ]);
  });

  it('refuses unsorted snapshots, a new metric outside its protocol and an order size outside order_sizes', () => {
    const root = factsTree();
    edit(
      root,
      `${M}/web-security/exchanges/facts-full.yaml`,
      "observed_on: '2026-11-23'",
      "observed_on: '2026-12-23'",
    );
    edit(
      root,
      `${M}/order-book-depth/exchanges/facts-full.yaml`,
      'amount: 100000',
      'amount: 50000',
    );
    edit(
      root,
      `${M}/reserves/exchanges/facts-full.yaml`,
      'metric: reserve_ratio',
      'metric: volume_24h',
    );
    expect(issuesOf(root)).toEqual([
      `${M}/order-book-depth/exchanges/facts-full.yaml: series[3].order: not an order size of protocol order-book-depth (100 EUR, 1000 EUR, 10000 EUR, 100000 EUR)`,
      `${M}/reserves/exchanges/facts-full.yaml: series[2].basis: not for volume_24h`,
      `${M}/reserves/exchanges/facts-full.yaml: series[2].metric: not a metric of protocol reserves (holds: reserves_value, liabilities_value, reserve_ratio)`,
      `${M}/web-security/exchanges/facts-full.yaml: snapshots[1].observed_on: snapshots must be sorted by observed_on, each date once`,
    ]);
  });
});

describe('product facts: bundle', () => {
  it('carries offers and snapshots of the scored products, a file split into series and snapshots', () => {
    const { library, checksums } = buildBundle({ root: factsTree(), tag: TAG, generatedAt: AT });
    expect(library.offers?.map((file) => file.product_id)).toEqual([
      'exchanges/facts-bank',
      'exchanges/facts-broker',
      'exchanges/facts-full',
      'exchanges/facts-partial',
      'exchanges/facts-unknown',
    ]);
    expect(
      library.measurement_snapshots?.map((file) => `${file.protocol} ${file.product_id}`),
    ).toEqual([
      'asset-list exchanges/facts-full',
      'asset-list exchanges/facts-partial',
      'web-security exchanges/facts-broker',
      'web-security exchanges/facts-full',
    ]);
    expect(library.measurements?.map((file) => `${file.protocol} ${file.product_id}`)).toEqual([
      'asset-list exchanges/facts-full',
      'order-book-depth exchanges/facts-full',
      'reported-volume exchanges/facts-full',
      'reserves exchanges/facts-full',
    ]);
    const assetList = library.measurements?.[0];
    expect(assetList && Object.keys(assetList)).toEqual([
      'product_id',
      'protocol',
      'protocol_version',
      'series',
    ]);
    expect(
      library.measurement_protocols?.map((entry) => [entry.id, entry.kind, entry.cadence]),
    ).toEqual([
      ['asset-list', 'snapshot', ['daily', 'monthly']],
      ['order-book-depth', 'series', ['4h']],
      ['reported-volume', 'series', ['daily']],
      ['reserves', 'series', ['on_publication', 'daily']],
      ['web-security', 'snapshot', ['weekly']],
    ]);
    const volume = library.measurements?.find((file) => file.protocol === 'reported-volume');
    expect(volume?.series?.[0]?.periods[0]).toEqual({
      start: '2026-12-01',
      end: '2026-12-01',
      value: 81000000,
    });
    expect(Object.keys(checksums)).toContain(`${FULL}/offer.yaml`);
  });

  it('leaves out the offer and snapshots of an unassessed product, and protocols nobody uses', () => {
    const root = factsTree();
    rmSync(join(root, `${P}/facts-broker/assessment.yaml`));
    rmSync(join(root, `${P}/facts-broker/offer.yaml`));
    rmSync(join(root, `${M}/web-security/exchanges/facts-full.yaml`));
    const { library } = buildBundle({ root, tag: TAG, generatedAt: AT });
    expect(library.offers?.map((file) => file.product_id)).not.toContain('exchanges/facts-broker');
    expect(library.measurement_snapshots?.map((file) => file.protocol)).toEqual([
      'asset-list',
      'asset-list',
    ]);
    expect(library.measurement_protocols?.map((entry) => entry.id)).not.toContain('web-security');
  });

  it('refuses a snapshot that is not closed for publication at the release date', () => {
    expect(() =>
      buildBundle({
        root: factsTree(),
        tag: 'ratings-2026-12-05',
        generatedAt: '2026-12-05T09:00:00Z',
      }),
    ).toThrow(
      'snapshot not closed for publication: publishable on 2026-12-06, the release is of 2026-12-05',
    );
  });

  it('adds no product facts key to a tree without them', () => {
    for (const root of [FIXTURE, researchTree()]) {
      const { library } = buildBundle({ root, tag: TAG, generatedAt: AT });
      expect(Object.hasOwn(library, 'offers')).toBe(false);
      expect(Object.hasOwn(library, 'measurement_snapshots')).toBe(false);
    }
  });
});

describe('product facts: py-check', () => {
  const python = spawnSync('python3', ['--version']).status === 0;

  it.runIf(python)('agrees with the product facts bundle and names each planted problem', () => {
    const root = factsTree();
    const bundle = renderBundle(buildBundle({ root, tag: TAG, generatedAt: AT }));
    const run = (text: string, name: string) => {
      const file = join(tempDir('bundle-'), `${name}-bundle.json`);
      writeFileSync(file, text);
      return spawnSync(
        'python3',
        [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
        { encoding: 'utf8' },
      );
    };
    expect(run(bundle.bundle, 'pf').stdout).toMatch(/^ok {3}/);
    type Lib = Record<string, Record<string, any>[]>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const raw = JSON.parse(bundle.bundle) as { library: Lib };
    const lib = raw.library;
    const offer = (id: string) =>
      lib['offers']!.find((f) => f['product_id'] === `exchanges/${id}`)!;
    const full = offer('facts-full');
    full['by_market'].GB.products.staking.evidence = ['ev-404'];
    full['trust'].custodians.items[0].note = 'x';
    full['trust'].team_page.founder = 'A. Person';
    offer('facts-bank')['market'] = 'AT';
    delete offer('facts-bank')['trust'].account_guarantee.currency;
    offer('facts-partial')['breadth'].spot_assets.method = 'third-party';
    const snaps = lib['measurement_snapshots']!;
    const [listFull, listPartial, webBroker, webFull] = snaps;
    listFull!['snapshots'] = [...listFull!['snapshots'].slice().reverse()];
    listPartial!['snapshots'] = Array.from({ length: 13 }, (_, i) => ({
      ...listPartial!['snapshots'][0],
      observed_on: `2026-10-${String(i + 10)}`,
    }));
    webBroker!['snapshots'][0].observed_on = '2026-12-06';
    webFull!['protocol_version'] = '9.9.9';
    const protocols = lib['measurement_protocols']!;
    protocols.find((p) => p['id'] === 'asset-list')!['kind'] = 'series';
    const measure = (protocol: string) =>
      lib['measurements']!.find((f) => f['protocol'] === protocol)!;
    measure('order-book-depth')['series'][0].order.amount = 250;
    measure('reserves')['series'][0].metric = 'volume_24h';
    const result = run(JSON.stringify(raw), 'planted');
    expect(result.status).toBe(1);
    const lines = result.stdout.split('\n').map((line) => line.trim());
    const o = 'offers.exchanges';
    const s = 'measurement_snapshots';
    for (const expected of [
      `${o}/facts-full.by_market.GB.products.staking: unknown evidence id ev-404`,
      `${o}/facts-full.trust.custodians.items[0].note: desk-only field`,
      `${o}/facts-full.trust.team_page.founder: natural person`,
      `${o}/facts-bank.market: AT is not the assessment's rated_for DE`,
      `${o}/facts-bank.trust.account_guarantee: amount without currency`,
      `${o}/facts-partial.breadth.spot_assets.method: third-party count (never in the reference)`,
      `${s}.asset-list.exchanges/facts-full: snapshots not sorted by observed_on or a date twice`,
      `${s}.asset-list.exchanges/facts-full: protocol asset-list is not a snapshot protocol`,
      `${s}.asset-list.exchanges/facts-partial: 13 snapshots, at most 12`,
      `${s}.web-security.exchanges/facts-broker.snapshots[0]: taken 2026-12-06, not closed for publication on 2026-12-07`,
      `${s}.web-security.exchanges/facts-full: protocol web-security 9.9.9 not in measurement_protocols`,
      'measurements.order-book-depth.exchanges/facts-full: order 250 EUR not an order size of order-book-depth',
      'measurements.reserves.exchanges/facts-full: volume_24h belongs to protocol reported-volume',
      'measurements.reserves.exchanges/facts-full: volume_24h is not a metric of protocol reserves',
    ]) {
      expect(lines).toContain(expected);
    }
  });

  it.runIf(python)(
    'names a snapshot payload of the wrong protocol and a series alone under a snapshot protocol',
    () => {
      const root = factsTree();
      const bundle = renderBundle(buildBundle({ root, tag: TAG, generatedAt: AT }));
      type Lib = Record<string, Record<string, any>[]>; // eslint-disable-line @typescript-eslint/no-explicit-any
      const raw = JSON.parse(bundle.bundle) as { library: Lib };
      const snaps = raw.library['measurement_snapshots']!;
      snaps[3]!['snapshots'][0].source = 'public-endpoint';
      delete snaps[3]!['snapshots'][0].domain;
      snaps[2]!['snapshots'][0].assets = [{ symbol: 'ETH' }, { symbol: 'BTC' }];
      raw.library['measurement_snapshots'] = snaps.slice(1);
      raw.library['measurements']![0]!['snapshots'] = [];
      const file = join(tempDir('bundle-'), 'payload-bundle.json');
      writeFileSync(file, JSON.stringify(raw));
      const result = spawnSync(
        'python3',
        [join(REPO_ROOT, 'tools/py-check/check.py'), '--root', root, file],
        { encoding: 'utf8' },
      );
      const lines = result.stdout.split('\n').map((line) => line.trim());
      const w = 'measurement_snapshots.web-security.exchanges';
      for (const expected of [
        `${w}/facts-full.snapshots[0]: domain missing`,
        `${w}/facts-full.snapshots[0].source: not under web-security`,
        `${w}/facts-broker.snapshots[0].assets: not sorted by symbol or a symbol twice`,
        `${w}/facts-broker.snapshots[0].assets: not under web-security`,
        'measurements.asset-list.exchanges/facts-full: snapshots belong in measurement_snapshots',
        'measurements.asset-list.exchanges/facts-full: protocol asset-list takes snapshots, the file has none',
      ]) {
        expect(lines).toContain(expected);
      }
    },
  );
});
