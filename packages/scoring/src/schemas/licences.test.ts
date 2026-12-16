import { describe, expect, it } from 'vitest';
import {
  catalogueSourceRefs,
  entitiesSchema,
  isMicaRegime,
  licenceCatalogueIssues,
  licenceCatalogueSchema,
  licenceRegimesFileSchema,
  licenceServicesFileSchema,
  parseLicenceRegimes,
  parseLicenceServices,
} from './index.ts';

const labels = (en: string) => ({
  label: { en, de: `${en} (de)`, es: `${en} (es)` },
  short_label: { en, de: en, es: en },
  translation: { en: 'official', de: 'desk', es: 'desk' },
  state: 'approved',
});

const regime = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  jurisdiction: 'EU',
  kind: 'authorisation',
  ...labels(id),
  source: 'src-eu-reg-2023-1114',
  ...extra,
});

const service = (id: string, family: 'mica' | 'other', extra: Record<string, unknown> = {}) => ({
  id,
  regime: family,
  ...labels(id),
  ...extra,
});

const catalogue = licenceCatalogueSchema.parse({
  regimes: [
    regime('mica', { label_sources: { de: 'src-eu-reg-2023-1114-de' } }),
    regime('mica-art60-notification'),
    regime('us-money-transmitter-licence', { jurisdiction: 'US', kind: 'authorisation' }),
    regime('ae-vara-vasp-licence', { jurisdiction: 'AE-DU' }),
    regime('de-kwg-crypto-custody', {
      jurisdiction: 'DE',
      from: '2020-01-01',
      until: '2024-12-29',
    }),
  ],
  services: [
    service('custody-and-administration', 'mica'),
    service('custody', 'other'),
    service('money-transmission', 'other'),
  ],
});

const messagesOf = (
  schema: {
    safeParse: (input: unknown) => {
      error?: { issues: { path: PropertyKey[]; message: string }[] };
    };
  },
  input: unknown,
) =>
  (schema.safeParse(input).error?.issues ?? []).map(
    (issue) => `${issue.path.join('.')}: ${issue.message}`,
  );

describe('licence catalogue (PP-M4)', () => {
  it('parses both files and names the sources each entry cites', () => {
    expect(parseLicenceRegimes({ regimes: [regime('mica')] }).regimes[0]?.kind).toBe(
      'authorisation',
    );
    expect(parseLicenceServices({ services: [service('custody', 'other')] }).services).toHaveLength(
      1,
    );
    expect(
      catalogueSourceRefs(catalogue.regimes, 'regimes')
        .slice(0, 2)
        .map((ref) => `${ref.path.join('.')}=${ref.id}`),
    ).toEqual([
      'regimes.0.source=src-eu-reg-2023-1114',
      'regimes.0.label_sources.de=src-eu-reg-2023-1114-de',
    ]);
    expect(catalogueSourceRefs(catalogue.services, 'services')).toEqual([]);
    expect(isMicaRegime('mica')).toBe(true);
    expect(isMicaRegime('mica-art60-notification')).toBe(true);
    expect(isMicaRegime('micah')).toBe(false);
  });

  it('refuses a missing language, an unknown kind, a period backwards and a duplicate id', () => {
    expect(
      messagesOf(licenceRegimesFileSchema, {
        regimes: [
          regime('mica', { kind: 'licence' }),
          regime('mica', { until: '2019', from: '2020-01-01' }),
          { ...regime('pl'), label: { en: 'Entry', de: 'Eintrag' } },
        ],
      }).sort(),
    ).toEqual([
      expect.stringMatching(/^regimes\.0\.kind: /),
      'regimes.1.until: from is after until',
      'regimes.2.label.es: Invalid input: expected string, received undefined',
    ]);
    expect(
      messagesOf(licenceRegimesFileSchema, {
        regimes: [regime('mica'), regime('mica', { from: '2020-01-01', until: '2019' })],
      }).sort(),
    ).toEqual(['regimes.1.id: duplicate id "mica"', 'regimes.1.until: from is after until']);
    expect(
      messagesOf(licenceServicesFileSchema, {
        services: [service('custody', 'other'), service('custody', 'mica')],
      }),
    ).toEqual(['services.1.id: duplicate id "custody"']);
    expect(
      messagesOf(licenceRegimesFileSchema, { regimes: [regime('x', { jurisdiction: 'Texas' })] }),
    ).toEqual(['regimes.0.jurisdiction: must be an ISO 3166 code, EU, or a subdivision']);
  });

  it('checks the licences of an entities block against the catalogue', () => {
    const licence = (extra: Record<string, unknown>) => ({
      type: 'Licence',
      supervisor: 'Authority',
      evidence: ['ev-001'],
      ...extra,
    });
    const entities = entitiesSchema.parse({
      contracting: [
        {
          jurisdictions: ['all'],
          name: 'Example Ltd',
          country: 'MT',
          evidence: ['ev-001'],
          licences: [
            licence({ regime: 'mica', services: ['custody-and-administration', 'custody'] }),
            licence({
              regime: 'mica-art60-notification',
              services: ['custody-and-administration'],
            }),
            licence({
              regime: 'us-money-transmitter-licence',
              subdivision: 'US-TX',
              services: ['money-transmission'],
            }),
            licence({
              regime: 'us-money-transmitter-licence',
              subdivision: 'CA-ON',
              services: ['custody-and-administration'],
            }),
            licence({ regime: 'ae-vara-vasp-licence', subdivision: 'AE-AZ' }),
            licence({ regime: 'mica', type: 'Other', subdivision: 'MT-01' }),
            licence({ regime: 'de-kwg-crypto-custody', since: '2025-03' }),
            licence({ regime: 'de-kwg-crypto-custody', type: 'Earlier', since: '2019' }),
            licence({ regime: 'de-kwg-crypto-custody', type: 'Within', since: '2021-06' }),
            licence({ regime: 'unknown-regime', services: ['unknown-service'] }),
          ],
        },
      ],
    });
    expect(
      licenceCatalogueIssues(entities, catalogue).map(
        (issue) => `${issue.level} ${issue.path.slice(4).join('.')}: ${issue.message}`,
      ),
    ).toEqual([
      'error 0.services.1: a MiCA licence lists MiCA services; "custody" is another regime\'s',
      'error 3.services.0: "custody-and-administration" is a MiCA service, and "us-money-transmitter-licence" is not a MiCA regime',
      'error 3.subdivision: must be a subdivision of US',
      'error 4.subdivision: only under a regime of one country; ae-vara-vasp-licence is AE-DU',
      'error 5.subdivision: only under a regime of one country; mica is EU',
      'warning 6.since: 2025-03 is outside the regime de-kwg-crypto-custody (2020-01-01 to 2024-12-29)',
      'warning 7.since: 2019 is outside the regime de-kwg-crypto-custody (2020-01-01 to 2024-12-29)',
      'error 9.regime: regime "unknown-regime" is not in licences/regimes.yaml',
      'error 9.services.0: service "unknown-service" is not in licences/services.yaml',
    ]);
    expect(licenceCatalogueIssues(undefined, catalogue)).toEqual([]);
  });
});
