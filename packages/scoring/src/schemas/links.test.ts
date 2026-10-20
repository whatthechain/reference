import { describe, expect, it } from 'vitest';
import { LINK_HOST_DENYLIST, productLinksSchema, productSchema, validate, vendorUrlProblem } from './index.ts';
import { PRODUCT_A } from './samples.test-data.ts';

const LINKS = {
  official: 'https://maker-a.example/products/hardware-a',
  official_by_jurisdiction: { DE: 'https://maker-a.example/de/hardware-a' },
  checked_on: '2026-10-20',
};

describe('vendorUrlProblem', () => {
  it('accepts a plain https product page', () => {
    expect(vendorUrlProblem('https://maker-a.example/')).toBeNull();
    expect(vendorUrlProblem('https://shop.maker-a.example/en/hardware-a')).toBeNull();
  });

  it.each([
    ['not a url', 'must be a URL'],
    ['http://maker-a.example/', 'must be an https URL'],
    ['https://user:pw@maker-a.example/', 'must not carry credentials'],
    ['https://maker-a.example/?ref=abc', 'must not carry a query string'],
    ['https://maker-a.example/?', 'must not carry a query string'],
    ['https://maker-a.example/#offer', 'must not carry a fragment'],
    ['https://maker-a.example/#', 'must not carry a fragment'],
    ['https://bit.ly/abc', 'host is on the affiliate and redirect denylist'],
    ['https://www.awin1.com/x', 'host is on the affiliate and redirect denylist'],
    ['https://maker-a.example/ref/abc', 'path looks like a referral, invite or campaign link'],
    ['https://maker-a.example/Promo', 'path looks like a referral, invite or campaign link'],
    ['https://maker-a.example/join/AB12CD', 'path looks like a referral, invite or campaign link'],
  ])('rejects %s', (url, problem) => {
    expect(vendorUrlProblem(url)).toBe(problem);
  });

  it('keeps the denylist to bare lower-case hosts', () => {
    for (const host of LINK_HOST_DENYLIST) expect(host).toMatch(/^[a-z0-9.-]+$/);
  });
});

describe('product links', () => {
  it('accepts official, country pages, store ids and the check date', () => {
    const links = { ...LINKS, app_stores: { ios: '1456732565', android: 'io.example.wallet' } };
    expect(validate(productLinksSchema, links)).toEqual([]);
    expect(validate(productSchema, { ...PRODUCT_A, links })).toEqual([]);
  });

  it('requires the official page and the check date', () => {
    expect(validate(productLinksSchema, {}).map((issue) => issue.path)).toEqual([
      'official',
      'checked_on',
    ]);
  });

  it('rejects regional keys, store URLs and unknown fields', () => {
    const issues = validate(productLinksSchema, {
      ...LINKS,
      official_by_jurisdiction: { EEA: 'https://maker-a.example/eu' },
      app_stores: { ios: 'https://apps.apple.com/app/id1456732565', android: 'x' },
      tracking: 'utm',
    });
    expect(issues.map((issue) => issue.path)).toEqual([
      'official_by_jurisdiction.EEA',
      'app_stores.ios',
      'app_stores.android',
      '(root)',
    ]);
  });

  it('reports a bad country page with its key', () => {
    expect(
      validate(productLinksSchema, {
        ...LINKS,
        official_by_jurisdiction: { DE: 'https://maker-a.example/de?aff=1' },
      }),
    ).toEqual([
      { path: 'official_by_jurisdiction.DE', message: 'must not carry a query string' },
    ]);
  });

  it('allows country pages only where the product is available', () => {
    const links = { ...LINKS, official_by_jurisdiction: { GB: 'https://maker-a.example/uk' } };
    expect(validate(productSchema, { ...PRODUCT_A, links })).toEqual([
      { path: 'links.official_by_jurisdiction.GB', message: 'not in availability' },
    ]);
    expect(validate(productSchema, { ...PRODUCT_A, availability: [], links })).toEqual([]);
  });
});
