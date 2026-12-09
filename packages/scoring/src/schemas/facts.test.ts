// Product facts (PF-M1): the measurement extensions (protocol kind, cadence and order sizes, the new
// metrics, reported periods, snapshots) and the bundle keys offers and measurement_snapshots.
import { describe, expect, it } from 'vitest';
import {
  bundleSchema,
  deskOnlyIssues,
  isReportedPeriod,
  measurementFileSchema,
  measurementProtocolSchema,
  measurementSnapshotFileSchema,
  openPeriods,
  openSnapshots,
  orderSizeIssues,
  parseBundle,
  parseMeasurement,
  parseMeasurementProtocol,
  protocolKind,
  seriesKey,
  snapshotIssues,
  validate,
} from './index.ts';
import { ASSET_SYMBOL } from './ids.ts';
import { PAIR } from './research.ts';
import { APPENDIX_A_BUNDLE } from './samples.test-data.ts';

const sorted = (schema: Parameters<typeof validate>[0], input: unknown) =>
  validate(schema, input)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .sort();

const PROTOCOL = {
  id: 'order-book-depth',
  version: '1.0.0',
  name: 'Order-book depth',
  description: 'Fictional.',
  published_after_days: 7,
};
const sampled = (extra: Record<string, unknown> = {}) => ({
  start: '2026-11-01',
  end: '2026-11-30',
  median: 1,
  p90: 2,
  n: 10,
  not_filled: 0,
  ...extra,
});
const reported = (day: string, value = 5) => ({ start: day, end: day, value });
const file = (protocol: string, series?: unknown[], snapshots?: unknown[]) => ({
  product_id: 'exchanges/a',
  protocol,
  protocol_version: '1.0.0',
  ...(series === undefined ? {} : { series }),
  ...(snapshots === undefined ? {} : { snapshots }),
});
const web = (day: string, extra: Record<string, unknown> = {}) => ({
  observed_on: day,
  domain: 'a.example',
  checks: {},
  ...extra,
});
const list = (day: string, assets: unknown[] = [{ symbol: 'BTC' }]) => ({
  observed_on: day,
  source: 'public-endpoint',
  assets,
});

describe('measurement protocols', () => {
  it('parses an existing protocol to the same object, and reads kind, cadence and order sizes', () => {
    expect(parseMeasurementProtocol(PROTOCOL)).toEqual(PROTOCOL);
    expect(protocolKind(parseMeasurementProtocol(PROTOCOL))).toBe('series');
    const parsed = parseMeasurementProtocol({
      ...PROTOCOL,
      kind: 'snapshot',
      cadence: 'weekly',
      order_sizes: [{ amount: 100, currency: 'EUR' }],
    });
    expect(parsed.cadence).toEqual(['weekly']);
    expect(protocolKind(parsed)).toBe('snapshot');
    expect(
      parseMeasurementProtocol({ ...PROTOCOL, cadence: ['daily', 'monthly'] }).cadence,
    ).toEqual(['daily', 'monthly']);
  });

  it('refuses an unknown kind, an empty or repeated cadence and duplicate order sizes', () => {
    expect(
      sorted(measurementProtocolSchema, {
        ...PROTOCOL,
        kind: 'stream',
        order_sizes: [
          { amount: 100, currency: 'EUR' },
          { amount: 100, currency: 'EUR' },
        ],
      }),
    ).toEqual([
      'kind: Invalid option: expected one of "series"|"snapshot"',
      'order_sizes[1]: duplicate order size (100 EUR)',
    ]);
    expect(sorted(measurementProtocolSchema, { ...PROTOCOL, cadence: [] })).toHaveLength(1);
    expect(sorted(measurementProtocolSchema, { ...PROTOCOL, order_sizes: [] })).toEqual([
      'order_sizes: leave it out instead',
    ]);
  });

  it('lists the orders a protocol does not size', () => {
    const protocol = parseMeasurementProtocol({
      ...PROTOCOL,
      order_sizes: [{ amount: 100, currency: 'EUR' }],
    });
    const series = (order?: unknown) => ({
      metric: 'slippage',
      unit: 'bp',
      pair: 'BTC/EUR',
      ...(order === undefined ? {} : { order }),
      periods: [sampled()],
    });
    const parsed = parseMeasurement(
      file('order-book-depth', [
        series({ amount: 100, currency: 'EUR' }),
        series({ amount: 500, currency: 'EUR' }),
        { ...series(), metric: 'half_spread' },
      ]),
    );
    expect(orderSizeIssues(parsed, protocol)).toEqual([
      {
        path: ['series', 1, 'order'],
        message: 'not an order size of protocol order-book-depth (100 EUR)',
      },
    ]);
    expect(orderSizeIssues(parsed, parseMeasurementProtocol(PROTOCOL))).toEqual([]);
  });
});

describe('measurement series: new metrics', () => {
  it('parses reported periods, reserve series per asset and basis, and a volume without a pair', () => {
    const parsed = parseMeasurement(
      file('reserves', [
        {
          metric: 'reserves_value',
          unit: 'asset',
          asset: 'BTC',
          basis: 'report',
          periods: [reported('2026-10-31')],
        },
        {
          metric: 'reserves_value',
          unit: 'asset',
          asset: 'BTC',
          basis: 'on-chain',
          periods: [reported('2026-11-01')],
        },
        {
          metric: 'reserve_ratio',
          unit: 'percent',
          basis: 'report',
          periods: [reported('2026-10-31', 101)],
        },
      ]),
    );
    const [first, second] = parsed.series ?? [];
    expect(first && seriesKey(first)).toBe('reserves_value    BTC report');
    expect(second && seriesKey(second)).toBe('reserves_value    BTC on-chain');
    expect(first?.periods[0] && isReportedPeriod(first.periods[0])).toBe(true);
    const volume = parseMeasurement(
      file('reported-volume', [
        { metric: 'volume_24h', unit: 'EUR', periods: [reported('2026-12-01')] },
      ]),
    );
    expect(volume.series?.[0]?.pair).toBeUndefined();
    expect(openPeriods(volume, 1, '2026-12-02')).toEqual([]);
    expect(openPeriods(volume, 1, '2026-12-01')).toHaveLength(1);
    expect(openPeriods({}, 1, '2026-12-01')).toEqual([]);
  });

  it('refuses the wrong period shape, pair, order, basis and unit for a metric', () => {
    expect(
      sorted(
        measurementFileSchema,
        file('reserves', [
          { metric: 'reserves_value', unit: 'asset', pair: 'BTC/EUR', periods: [sampled()] },
          {
            metric: 'reserve_ratio',
            unit: 'EUR',
            basis: 'report',
            order: { amount: 1, currency: 'EUR' },
            periods: [reported('2026-10-31')],
          },
        ]),
      ),
    ).toEqual([
      'series[0].asset: required with unit asset',
      'series[0].basis: required for reserves_value',
      'series[0].pair: not for reserves_value',
      'series[0].periods[0]: a reserves_value period is reported: start, end and value',
      'series[1].order: not for reserve_ratio',
      'series[1].unit: must be percent',
    ]);
    expect(
      sorted(
        measurementFileSchema,
        file('order-book-depth', [
          { metric: 'slippage', unit: 'count', basis: 'report', periods: [reported('2026-11-01')] },
        ]),
      ),
    ).toEqual([
      'series[0].basis: not for slippage',
      'series[0].pair: required for slippage',
      'series[0].periods[0]: a slippage period is sampled: median, p90, n and not_filled',
      'series[0].unit: count only for listed_assets',
    ]);
    expect(
      sorted(
        measurementFileSchema,
        file(
          'asset-list',
          [{ metric: 'listed_assets', unit: 'percent', periods: [reported('2026-11-01')] }],
          [list('2026-11-01')],
        ),
      ),
    ).toEqual(['series[0].unit: must be count']);
  });

  it('refuses a period with both shapes, or neither', () => {
    expect(
      sorted(
        measurementFileSchema,
        file('reported-volume', [
          {
            metric: 'volume_24h',
            unit: 'EUR',
            periods: [
              { ...reported('2026-12-01'), n: 3 },
              { start: '2026-12-02', end: '2026-12-02' },
            ],
          },
        ]),
      ),
    ).toEqual([
      'series[0].periods[0].n: not in a reported period (value)',
      'series[0].periods[1].median: required in a sampled period (a reported period has value only)',
      'series[0].periods[1].n: required in a sampled period (a reported period has value only)',
      'series[0].periods[1].not_filled: required in a sampled period (a reported period has value only)',
      'series[0].periods[1].p90: required in a sampled period (a reported period has value only)',
      'series[0].periods[1]: a volume_24h period is reported: start, end and value',
    ]);
  });

  it('keeps a new metric to its protocol and refuses series under web-security', () => {
    expect(
      sorted(
        measurementFileSchema,
        file('order-book-depth', [
          { metric: 'volume_24h', unit: 'EUR', periods: [reported('2026-12-01')] },
        ]),
      ),
    ).toEqual(['series[0].metric: volume_24h belongs to protocol reported-volume']);
    expect(
      sorted(
        measurementFileSchema,
        file('reserves', [
          { metric: 'slippage', unit: 'bp', pair: 'BTC/EUR', periods: [sampled()] },
        ]),
      ),
    ).toEqual([
      'series[0].metric: not a metric of protocol reserves (holds: reserves_value, liabilities_value, reserve_ratio)',
    ]);
    expect(
      sorted(
        measurementFileSchema,
        file(
          'web-security',
          [{ metric: 'listed_assets', unit: 'count', periods: [reported('2026-12-01')] }],
          [web('2026-11-30')],
        ),
      ),
    ).toEqual(['series[0].metric: protocol web-security holds no series']);
  });
});

describe('measurement snapshots', () => {
  it('parses web-security and asset-list snapshots and finds the open ones', () => {
    const parsed = parseMeasurement(
      file('web-security', undefined, [
        web('2026-11-23'),
        web('2026-11-30', {
          checks: {
            tls: { version: '1.3', certificate_valid: true },
            dmarc: { status: 'present', policy: 'reject' },
            cdn_waf: { status: 'present', vendor: 'Example CDN' },
            cookie_flags: ['secure'],
            blocklists: { status: 'not-listed', lists_checked: 3 },
          },
        }),
      ]),
    );
    expect(parsed.series).toBeUndefined();
    expect(openSnapshots(parsed, 7, '2026-12-07')).toEqual([]);
    expect(openSnapshots(parsed, 7, '2026-12-06')).toEqual([
      { path: ['snapshots', 1, 'observed_on'], publishableOn: '2026-12-07' },
    ]);
    expect(openSnapshots({}, 7, '2026-12-06')).toEqual([]);
    expect(
      parseMeasurement(
        file('asset-list', undefined, [
          list('2026-12-05', [
            {
              symbol: 'BTC',
              networks: [{ network: 'bitcoin', withdrawal_fee: '0.0001', unit: 'BTC' }],
            },
            { symbol: 'ETH', pairs: ['ETH/EUR'] },
          ]),
        ]),
      ).snapshots,
    ).toHaveLength(1);
  });

  it('refuses a file with neither, a wrong payload, too many, unsorted and repeated snapshots', () => {
    expect(sorted(measurementFileSchema, file('web-security'))).toEqual([
      '(root): needs series, snapshots or both',
    ]);
    const thirteen = Array.from({ length: 13 }, (_, i) => web(`2026-11-${String(i + 10)}`));
    expect(sorted(measurementFileSchema, file('web-security', undefined, thirteen))).toEqual([
      'snapshots: at most 12 snapshots (the latest)',
    ]);
    expect(
      sorted(
        measurementFileSchema,
        file('web-security', undefined, [
          web('2026-11-30', { source: 'public-endpoint' }),
          { observed_on: '2026-11-30', checks: {} },
          web('2026-11-23'),
        ]),
      ),
    ).toEqual([
      'snapshots[0].source: not under web-security',
      'snapshots[1].domain: required under web-security',
      'snapshots[1].observed_on: snapshots must be sorted by observed_on, each date once',
      'snapshots[2].observed_on: snapshots must be sorted by observed_on, each date once',
    ]);
    expect(
      sorted(
        measurementFileSchema,
        file(
          'order-book-depth',
          [{ metric: 'half_spread', unit: 'bp', pair: 'BTC/EUR', periods: [sampled()] }],
          [web('2026-11-30')],
        ),
      ),
    ).toEqual([
      'snapshots: no snapshots under protocol order-book-depth (only web-security, asset-list)',
    ]);
  });

  it('refuses unsorted assets, fees without units, repeated networks and odd checks', () => {
    expect(
      sorted(
        measurementFileSchema,
        file('asset-list', undefined, [
          list('2026-12-05', [
            {
              symbol: 'ETH',
              networks: [
                { network: 'ethereum', withdrawal_fee: '0.1' },
                { network: 'arbitrum', unit: 'ETH' },
              ],
            },
            { symbol: 'USDC' },
          ]),
        ]),
      ),
    ).toEqual([
      'snapshots[0].assets[0].networks[0].unit: withdrawal_fee and unit go together',
      'snapshots[0].assets[0].networks[1].withdrawal_fee: withdrawal_fee and unit go together',
    ]);
    expect(
      sorted(
        measurementFileSchema,
        file('asset-list', undefined, [
          list('2026-12-05', [
            { symbol: 'ETH', networks: [{ network: 'ethereum' }, { network: 'ethereum' }] },
            { symbol: 'BTC' },
          ]),
        ]),
      ),
    ).toEqual([
      'snapshots[0].assets[0].networks[1].network: duplicate network "ethereum"',
      'snapshots[0].assets[1].symbol: assets must be sorted by symbol, each once',
    ]);
    expect(
      sorted(
        measurementFileSchema,
        file('web-security', undefined, [
          web('2026-11-30', {
            domain: '10.0.0.1',
            checks: {
              dmarc: { status: 'absent', policy: 'reject' },
              cdn_waf: { status: 'unknown', vendor: 'X' },
              cookie_flags: ['secure', 'secure'],
            },
          }),
        ]),
      ),
    ).toEqual([
      'snapshots[0].checks.cdn_waf.vendor: only with status present',
      'snapshots[0].checks.cookie_flags[1]: duplicate "secure"',
      'snapshots[0].checks.dmarc.policy: only with status present',
      'snapshots[0].domain: must be a lower-case host name (no IP address)',
    ]);
    expect(snapshotIssues('asset-list', [])).toEqual([]);
  });

  it('keeps four asset lists and takes the symbols exchanges list', () => {
    const lists = (n: number) =>
      Array.from({ length: n }, (_, i) => list(`2026-11-${String(i + 10)}`, [{ symbol: 'BTC' }]));
    expect(sorted(measurementFileSchema, file('asset-list', undefined, lists(4)))).toEqual([]);
    expect(sorted(measurementFileSchema, file('asset-list', undefined, lists(5)))).toEqual([
      'snapshots: at most 4 snapshots (the latest)',
    ]);
    const symbols = ['A', 'BRK.B', 'X2Y2', 'ABCDEFGHIJKLMNO'];
    expect(
      sorted(
        measurementFileSchema,
        file('asset-list', undefined, [
          list(
            '2026-12-05',
            symbols.sort().map((symbol) => ({ symbol, pairs: [`${symbol}/USDT`] })),
          ),
        ]),
      ),
    ).toEqual([]);
    for (const symbol of ['', '.A', 'A.', 'ABCDEFGHIJKLMNOP', 'btc', 'A-B']) {
      expect(ASSET_SYMBOL.test(symbol), symbol).toBe(false);
      expect(PAIR.test(`${symbol}/EUR`), symbol).toBe(false);
    }
    expect(PAIR.test('A/USDT')).toBe(true);
    expect(PAIR.test('BRK.B/USD')).toBe(true);
  });

  it('checks a bundle entry like a file', () => {
    expect(
      sorted(measurementSnapshotFileSchema, {
        product_id: 'exchanges/a',
        protocol: 'reserves',
        protocol_version: '1.0.0',
        snapshots: [web('2026-11-30')],
      }),
    ).toEqual(['snapshots: no snapshots under protocol reserves (only web-security, asset-list)']);
  });
});

describe('desk-only options', () => {
  it('adds desk and person keys', () => {
    expect(
      deskOnlyIssues({ note: 'x', ceo: 'y' }, { deskKeys: ['note'], personKeys: ['ceo'] }),
    ).toEqual([
      { path: 'note', message: 'desk-only field (ADR-155): never in the reference repository' },
      { path: 'ceo', message: 'no natural persons: an entity is a legal person' },
    ]);
  });
});

/** The Appendix A bundle with an offer and snapshots, consistent; tests break one thing each. */
function factsBundle() {
  const bundle = JSON.parse(APPENDIX_A_BUNDLE) as {
    generated_at: string;
    library: Record<string, unknown> & { assessments: Record<string, unknown>[] };
  };
  const lib = bundle.library;
  lib.assessments[0]!['rated_for'] = 'DE';
  lib['offers'] = [
    {
      product_id: 'hardware-wallets/example-a',
      schema: 'offer/1',
      as_of: '2026-10-15',
      market: 'DE',
      products: { spot: { status: 'yes', checked_on: '2026-10-01', evidence: ['ev-001'] } },
    },
  ];
  lib['measurement_protocols'] = [
    { ...PROTOCOL, id: 'order-book-depth', order_sizes: [{ amount: 100, currency: 'EUR' }] },
    { ...PROTOCOL, id: 'web-security', kind: 'snapshot', cadence: ['weekly'] },
  ];
  lib['measurements'] = [
    {
      product_id: 'hardware-wallets/example-a',
      protocol: 'order-book-depth',
      protocol_version: '1.0.0',
      series: [
        {
          metric: 'slippage',
          unit: 'bp',
          pair: 'BTC/EUR',
          order: { amount: 100, currency: 'EUR' },
          periods: [sampled({ start: '2026-09-01', end: '2026-09-30' })],
        },
      ],
    },
  ];
  lib['measurement_snapshots'] = [
    {
      product_id: 'hardware-wallets/example-a',
      protocol: 'web-security',
      protocol_version: '1.0.0',
      snapshots: [web('2026-10-01')],
    },
  ];
  return bundle;
}

describe('bundle product facts', () => {
  it('accepts consistent offers and snapshots', () => {
    const parsed = parseBundle(factsBundle());
    expect(parsed.library.offers).toHaveLength(1);
    expect(parsed.library.measurement_snapshots?.[0]?.snapshots).toHaveLength(1);
  });

  it('refuses unknown evidence and products, a market other than rated_for and unsorted offers', () => {
    const bundle = factsBundle();
    const lib = bundle.library as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    lib['offers'][0].products.spot.evidence = ['ev-404'];
    lib['offers'][0].market = 'AT';
    lib['offers'].push({ ...lib['offers'][0], product_id: 'hardware-wallets/gone', market: 'DE' });
    lib['offers'].push({ ...lib['offers'][0] });
    expect(sorted(bundleSchema, bundle)).toEqual(
      [
        "library.offers[0].market: must be the assessment's rated_for (DE)",
        'library.offers[0].products.spot.evidence[0]: unknown evidence id "ev-404"',
        "library.offers[2].market: must be the assessment's rated_for (DE)",
        'library.offers[2].product_id: must be sorted by product_id ("hardware-wallets/example-a" after "hardware-wallets/gone")',
        'library.offers[2].products.spot.evidence[0]: unknown evidence id "ev-404"',
        'library.offers[1].product_id: offer for unknown product "hardware-wallets/gone"',
      ].sort(),
    );
    const none = factsBundle();
    delete none.library.assessments[0]!['rated_for'];
    expect(sorted(bundleSchema, none)).toEqual([
      "library.offers[0].market: must be the assessment's rated_for (none)",
    ]);
  });

  it('refuses snapshots under a series protocol, a wrong version, an unknown protocol or product and open ones', () => {
    const bundle = factsBundle();
    const lib = bundle.library as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    lib['measurement_protocols'][1].kind = undefined;
    lib['measurement_snapshots'][0].protocol_version = '2.0.0';
    lib['measurement_snapshots'][0].snapshots = [web('2026-10-10')];
    lib['measurement_snapshots'].push({
      ...lib['measurement_snapshots'][0],
      protocol: 'zz-web',
      product_id: 'hardware-wallets/gone',
    });
    expect(sorted(bundleSchema, bundle)).toEqual(
      [
        "library.measurement_snapshots[0].protocol_version: must be the protocol's version (1.0.0)",
        'library.measurement_snapshots[0].protocol: protocol web-security is a series protocol: no snapshots',
        'library.measurement_snapshots[0].snapshots[0].observed_on: snapshot not closed for publication: publishable on 2026-10-17, the release is of 2026-10-15',
        'library.measurement_snapshots[1].product_id: snapshots for unknown product "hardware-wallets/gone"',
        'library.measurement_snapshots[1].protocol: protocol "zz-web" is not in measurement_protocols',
        'library.measurement_snapshots[1].snapshots: no snapshots under protocol zz-web (only web-security, asset-list)',
      ].sort(),
    );
  });

  it('refuses snapshots inside measurements, a series alone under a snapshot protocol and an odd order', () => {
    const bundle = factsBundle();
    const lib = bundle.library as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    lib['measurements'][0].series[0].order = { amount: 500, currency: 'EUR' };
    lib['measurements'].push({
      product_id: 'hardware-wallets/example-a',
      protocol: 'web-security',
      protocol_version: '1.0.0',
      snapshots: [web('2026-10-01')],
    });
    lib['measurement_snapshots'] = [];
    expect(sorted(bundleSchema, bundle)).toEqual(
      [
        'library.measurements[0].series[0].order: not an order size of protocol order-book-depth (100 EUR)',
        'library.measurements[1].snapshots: a bundle carries snapshots in measurement_snapshots',
        'library.measurements[1]: protocol web-security takes snapshots: a series alone is refused',
      ].sort(),
    );
  });
});
