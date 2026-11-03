import { z } from 'zod';
import { dateSchema, JURISDICTION, jurisdictionSchema } from './ids.ts';

/**
 * Neutral vendor links (product.yaml `links`): where the maker sells or lists the product. A fact
 * about the product, not a commercial arrangement, so it rides in the release for every rated
 * product alike. The platform links to it through `/go/`, and a partner link (commerce, never in a
 * release) may only decorate it. Nothing here can carry a referral: https only, no query string,
 * no fragment, no known affiliate or redirect host, no referral path. The rules mirror the research
 * desk's `links_check.py`.
 */

/** Affiliate networks, link shorteners and attribution hosts: never a maker's own page. */
export const LINK_HOST_DENYLIST: readonly string[] = [
  '7eer.net',
  'affiliate.trezor.io',
  'affiliates.binance.com',
  'amzn.to',
  'anrdoezrs.net',
  'app.adjust.com',
  'app.appsflyer.com',
  'app.link',
  'awin1.com',
  'bit.ly',
  'branch.io',
  'dpbolvw.net',
  'go.link',
  'go.skimresources.com',
  'impact.com',
  'jdoqocy.com',
  'kqzyfj.com',
  'linksynergy.com',
  'linktr.ee',
  'lnk.to',
  'onelink.me',
  'page.link',
  'partner.kraken.com',
  'partnerize.com',
  'prf.hn',
  'pxf.io',
  'rebrand.ly',
  'refer.io',
  'referral.org',
  's.click.aliexpress.com',
  'shareasale.com',
  'sjv.io',
  't.co',
  'tinyurl.com',
  'tkqlhce.com',
];

/** Path segments that mark a referral, invite or campaign page. */
const REFERRAL_PATH =
  /\/(?:ref|referral|invite|affiliate|partners?\/[^/]+\/ref|join\/[A-Za-z0-9]{4,}|lp|promo|campaign)(?:\/|$)/i;

function denied(host: string): boolean {
  return LINK_HOST_DENYLIST.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

/** Why `value` cannot be a neutral vendor link, or null when it can. */
export function vendorUrlProblem(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'must be a URL';
  }
  if (url.protocol !== 'https:') return 'must be an https URL';
  if (url.username !== '' || url.password !== '') return 'must not carry credentials';
  if (url.search !== '' || value.includes('?')) return 'must not carry a query string';
  if (url.hash !== '' || value.includes('#')) return 'must not carry a fragment';
  if (denied(url.hostname.toLowerCase())) return 'host is on the affiliate and redirect denylist';
  if (REFERRAL_PATH.test(url.pathname))
    return 'path looks like a referral, invite or campaign link';
  return null;
}

export const vendorUrlSchema = z
  .string()
  .superRefine((value, ctx) => {
    const problem = vendorUrlProblem(value);
    if (problem !== null) ctx.addIssue({ code: 'custom', message: problem });
  })
  .meta({
    format: 'uri',
    pattern: '^https://[^?#]+$',
    description: 'An https URL without query string or fragment.',
  });

/** A bare App Store id (the digits of `id123…`); the platform builds the store URL. */
export const APP_STORE_ID = /^\d{6,12}$/;
/** A bare Google Play package name; the platform builds the store URL. */
export const PLAY_PACKAGE = /^[A-Za-z]\w*(?:\.[A-Za-z_]\w*)+$/;

export const productLinksSchema = z
  .strictObject({
    /** The product's own page on the maker's site or official shop. */
    official: vendorUrlSchema,
    /**
     * Country pages, keyed by ISO 3166-1 alpha-2 code. Regional keys (EEA, EU) are expanded to
     * their member countries before they reach a release.
     */
    official_by_jurisdiction: z
      .record(jurisdictionSchema, vendorUrlSchema)
      .meta({ propertyNames: { pattern: JURISDICTION.source } })
      .optional(),
    /** Bare store ids, never store URLs. */
    app_stores: z
      .strictObject({
        ios: z
          .string()
          .regex(APP_STORE_ID, { error: 'must be a bare numeric App Store id' })
          .optional(),
        android: z
          .string()
          .regex(PLAY_PACKAGE, { error: 'must be a bare Google Play package name' })
          .optional(),
      })
      .optional(),
    /** The day every URL above was last opened and found to be the maker's page. */
    checked_on: dateSchema,
  })
  .meta({ title: 'Product links', description: 'Neutral vendor links of a product.' });

export type ProductLinks = z.infer<typeof productLinksSchema>;
