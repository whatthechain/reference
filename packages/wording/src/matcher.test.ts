import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { findProhibited, isClean, LIST_LOCALES, LISTS } from './lists.test-data.ts';
import type { ListLocale } from './lists.test-data.ts';
import { createListMatcher, createMatcher } from './matcher.ts';
import { compileTerm } from './pattern.ts';
import { isWordingLocale, WORDING_LOCALES } from './types.ts';

type WordingLocale = ListLocale;

const hitsOf = (text: string, locale: WordingLocale) =>
  findProhibited(text, locale).map((hit) => [hit.ruleId, hit.match]);

describe('English list', () => {
  it.each([
    ['We recommend a hardware wallet.', 'recommend', 'recommend'],
    ['We do not recommend this exchange.', 'recommend', 'recommend'],
    ['Recommended for beginners', 'recommend', 'Recommended'],
    ['Our recommendations for 2027', 'recommend', 'recommendations'],
    ['A recommendation engine picks for you.', 'recommend', 'recommendation'],
    ['Our pick: Wallet A', 'recommend', 'Our pick'],
    ['Editor’s choice', 'recommend', 'Editor’s choice'],
    ['Top-Pick of the month', 'recommend', 'Top-Pick'],
    ['We advise holding keys yourself.', 'recommend', 'We advise'],
    ['This is the best choice.', 'best-choice', 'best choice'],
    ['A better choice than a bank', 'best-choice', 'better choice'],
    ['The best wallets of 2027', 'best-choice', 'best wallets'],
    ['Best for you: Wallet B', 'best-choice', 'Best for you'],
    ['The best cryptocurrencies to hold', 'best-choice', 'best cryptocurrencies'],
    ['Top wallets this year', 'best-choice', 'Top wallets'],
    ['This wallet is suitable for you.', 'suitable-for-you', 'suitable for you'],
    ['suitable for your needs', 'suitable-for-you', 'suitable for your'],
    ['Find the exchange that is right for you', 'suitable-for-you', 'right for you'],
    ['You should buy Bitcoin.', 'you-should', 'You should'],
    ['You shouldn’t wait.', 'you-should', 'You shouldn’t'],
    ['You ought to diversify.', 'you-should', 'You ought to'],
    ['Buy now!', 'buy-now', 'Buy now'],
    ['Buy-now offer', 'buy-now', 'Buy-now'],
    ["Don't miss out on the rally.", 'buy-now', "Don't miss out"],
    ['Time to buy the dip', 'buy-now', 'buy the dip'],
    ['Our price target is 150,000.', 'price-target', 'price target'],
    ['Bitcoin price prediction 2030', 'price-target', 'price prediction'],
    ['A strong buy signal', 'price-target', 'buy signal'],
    ['Independent advice since 2026', 'independent-advice', 'Independent advice'],
    ['Unbiased advice on wallets', 'independent-advice', 'Unbiased advice'],
    ['Guaranteed returns of 8 %', 'guaranteed-returns', 'Guaranteed returns'],
    ['A risk-free way to earn yield', 'guaranteed-returns', 'risk-free'],
    ['a risk free return', 'guaranteed-returns', 'risk free'],
    ['Staking is riskless.', 'guaranteed-returns', 'riskless'],
    ["You can't go wrong with it.", 'guaranteed-returns', "can't go wrong"],
    ['Stablecoins cannot lose money.', 'guaranteed-returns', 'cannot lose money'],
  ])('flags %j as %s', (text, ruleId, match) => {
    expect(hitsOf(text, 'en')).toEqual([[ruleId, match]]);
  });

  // Realistic permitted copy: the wording guide's own alternatives, the homepage draft and the
  // current UI strings. Precision matters as much as recall.
  it.each([
    'Ranks under this weighting: 82 of 100.',
    'Ranking by your weighting',
    'Highest rated under the default weighting.',
    'An independent rating according to the published methodology.',
    'The criterion measures who controls the keys; the chart shows the property.',
    'WhatTheChain explains, measures and compares. It does not give investment, legal or tax advice and does not tell you what to buy.',
    'No account. No ads. No price signals. Methodology and conflicts of interest are public.',
    'make informed, independent decisions without being told what to buy.',
    'Which product serves my purpose, judged on criteria I can see?',
    'The reader should not have to believe WhatTheChain. They should be able to see.',
    'Staff should sign in with a passkey.',
    'Best practice: store your recovery codes offline.',
    'At best, the fee is 0.1 %.',
    'The best exchange rate on the day of the transfer.',
    'Real interest rate: a nominal rate minus inflation, compared with the risk-free rate.',
    'Economists use the risk-free interest rate as a benchmark.',
    'Deposits are guaranteed up to EUR 100,000 per bank and customer.',
    'The central bank publishes an inflation forecast every quarter.',
    'The FATF recommendations on virtual assets apply to exchanges.',
    'A Commission recommendation on the digital euro was published in 2023.',
    'If you lose your recovery phrase, you cannot recover the wallet.',
    'You cannot lose access as long as the recovery codes are safe.',
    "Don't miss the filing deadline for your tax return.",
    'Buy-side and sell-side analysts disagree.',
    'What 100 DM or 100 € from that year buys today.',
    'Search 300 terms and explainers',
    'Sign in with a passkey',
    'If this address belongs to an active account, a sign-in link is on its way.',
    'Top of the page',
    'Our pickaxe is a metaphor for mining.',
    'Shouldering the cost of custody',
    'Recommit your changes.',
  ])('keeps %j clean', (text) => {
    expect(hitsOf(text, 'en')).toEqual([]);
  });

  it('reports a hit next to an exception that does not cover it', () => {
    expect(hitsOf('We recommend the FATF recommendations.', 'en')).toEqual([
      ['recommend', 'recommend'],
    ]);
  });

  it('reports several rules in text order with offsets and alternatives', () => {
    const text = 'You should buy now: our price target is suitable for you.';
    const hits = findProhibited(text, 'en');
    expect(hits.map((hit) => [hit.ruleId, hit.start, hit.end])).toEqual([
      ['you-should', 0, 10],
      ['buy-now', 11, 18],
      ['price-target', 24, 36],
      ['suitable-for-you', 40, 56],
    ]);
    expect(hits[0]?.permitted).toContain('according to the published methodology');
    expect(hits.every((hit) => hit.locale === 'en')).toBe(true);
  });
});

describe('German list', () => {
  it.each([
    ['Wir empfehlen eine Hardware-Wallet.', 'recommend', 'empfehlen'],
    ['Unsere Kaufempfehlung für 2027', 'recommend', 'Kaufempfehlung'],
    ['Anlageempfehlungen der Redaktion', 'recommend', 'Anlageempfehlungen'],
    ['Die Redaktion empfiehlt Wallet A.', 'recommend', 'empfiehlt'],
    ['Empfohlen für Einsteiger', 'recommend', 'Empfohlen'],
    ['sehr empfehlenswert', 'recommend', 'empfehlenswert'],
    ['Unser Tipp: Wallet B', 'recommend', 'Unser Tipp'],
    ['Wir raten Ihnen zu einer Hardware-Wallet.', 'recommend', 'Wir raten Ihnen'],
    ['Das ist die beste Wahl.', 'best-choice', 'beste Wahl'],
    ['Mit der besten Wahl fahren Sie gut.', 'best-choice', 'besten Wahl'],
    ['Testsieger 2027', 'best-choice', 'Testsieger'],
    ['Diese Wallet ist für Sie geeignet.', 'suitable-for-you', 'für Sie geeignet'],
    ['für Sie geeignete Produkte', 'suitable-for-you', 'für Sie geeignete'],
    ['fuer Sie geeignet', 'suitable-for-you', 'fuer Sie geeignet'],
    ['fur Sie geeignet', 'suitable-for-you', 'fur Sie geeignet'],
    ['Das passt zu Ihnen.', 'suitable-for-you', 'passt zu Ihnen'],
    ['Sie sollten jetzt handeln.', 'you-should', 'Sie sollten'],
    ['Du solltest Bitcoin halten.', 'you-should', 'Du solltest'],
    ['Jetzt kaufen!', 'buy-now', 'Jetzt kaufen'],
    ['Kaufen Sie jetzt.', 'buy-now', 'Kaufen Sie jetzt'],
    ['Bevor es zu spät ist', 'buy-now', 'Bevor es zu spät ist'],
    ['Bevor es zu spaet ist', 'buy-now', 'Bevor es zu spaet ist'],
    ['Unser Kursziel liegt bei 150.000.', 'price-target', 'Kursziel'],
    ['Bitcoin-Kursziele für 2030', 'price-target', 'Kursziele'],
    ['Kurs-Prognose 2030', 'price-target', 'Kurs-Prognose'],
    ['Ein starkes Kaufsignal', 'price-target', 'Kaufsignal'],
    ['Verkaufssignale erkennen', 'price-target', 'Verkaufssignale'],
    ['Unabhängige Beratung seit 2026', 'independent-advice', 'Unabhängige Beratung'],
    ['unabhaengige Anlageberatung', 'independent-advice', 'unabhaengige Anlageberatung'],
    ['Neutrale Finanzberatung', 'independent-advice', 'Neutrale Finanzberatung'],
    ['Garantierte Rendite von 8 %', 'guaranteed-returns', 'Garantierte Rendite'],
    ['garantiert steigende Kurse', 'guaranteed-returns', 'garantiert steigende'],
    ['Staking ist risikolos.', 'guaranteed-returns', 'risikolos'],
    ['eine risikofreie Anlage', 'guaranteed-returns', 'risikofreie'],
    ['GARANTIERTE ERTRÄGE', 'guaranteed-returns', 'GARANTIERTE ERTRÄGE'],
  ])('flags %j as %s', (text, ruleId, match) => {
    expect(hitsOf(text, 'de')).toEqual([[ruleId, match]]);
  });

  it.each([
    'Rangiert unter dieser Gewichtung: 82 von 100.',
    'Ranking nach Ihrer Gewichtung',
    'Eine unabhängige Bewertung gemäß der veröffentlichten Methodik.',
    'Das Kriterium misst, wer die Schlüssel kontrolliert; die Grafik zeigt die Eigenschaft.',
    'WhatTheChain erklärt, misst und vergleicht. WhatTheChain bietet keine Anlage-, Rechts- oder Steuerberatung und sagt niemandem, was gekauft werden soll.',
    'Dies ist keine Anlageberatung.',
    'Was gilt nach dem WpHG als Anlageberatung?',
    'Kein Konto. Keine Werbung. Keine Kurssignale. Methodik und Interessenkonflikte sind öffentlich.',
    'ohne dass ihnen jemand sagt, was sie kaufen sollen.',
    'Sollten Sie Fragen haben, schreiben Sie uns.',
    'Welches Produkt erfüllt meinen Zweck?',
    'Die Bundesbank veröffentlicht eine Konjunkturprognose.',
    'Das Diskursziel der Debatte war Transparenz.',
    'Der risikolose Zins ist ein Maßstab der Geldpolitik.',
    'Der risikofreie Zinssatz sank.',
    'Einlagen sind bis 100.000 Euro gesetzlich garantiert.',
    'Die Empfehlung der Kommission zum digitalen Euro',
    'Die FATF-Empfehlungen gelten für Kryptobörsen.',
    'Nach bestem Wissen und bestenfalls vollständig.',
    'Die Abgabefrist nicht verpassen.',
    'Mit einem Passkey anmelden',
    'Wenn diese Adresse zu einem aktiven Konto gehört, ist ein Anmeldelink unterwegs.',
    'Zwei alte eiserne Schlüssel auf einem geschlossenen Notizbuch',
    'Unabhängigkeit der Bewertung',
  ])('keeps %j clean', (text) => {
    expect(hitsOf(text, 'de')).toEqual([]);
  });
});

describe('lists', () => {
  it.each(LIST_LOCALES)('%s: every permitted alternative passes its own list', (locale) => {
    for (const rule of LISTS[locale].rules) {
      for (const phrase of rule.permitted) expect(hitsOf(phrase, locale)).toEqual([]);
    }
  });

  it('keeps the same rule ids in every locale', () => {
    const ids = (locale: WordingLocale) => LISTS[locale].rules.map((rule) => rule.id);
    expect(ids('de')).toEqual(ids('en'));
  });

  it.each(LIST_LOCALES)(
    '%s: every list has its locale, and rules have terms and alternatives',
    (locale) => {
      expect(LISTS[locale].locale).toBe(locale);
      for (const rule of LISTS[locale].rules) {
        expect(rule.terms.length).toBeGreaterThan(0);
        expect(rule.permitted.length).toBeGreaterThan(0);
      }
    },
  );
});

describe('normalisation', () => {
  it.each([
    ['RECOMMEND', 'RECOMMEND'],
    ['ｒｅｃｏｍｍｅｎｄ', 'ｒｅｃｏｍｍｅｎｄ'],
    ['réçommend', 'réçommend'],
    ['récommend', 'récommend'],
    ['recom­mend', 'recom­mend'],
    ['recom​mend', 'recom​mend'],
  ])('matches %j', (text, match) => {
    expect(hitsOf(text, 'en')).toEqual([['recommend', match]]);
  });

  it.each([
    ['you should', 'you should'],
    ['you\n  should', 'you\n  should'],
    ['buy – now', 'buy – now'],
    ['dont miss out', 'dont miss out'],
    ['don’t miss out', 'don’t miss out'],
    ['riskfree', 'riskfree'],
  ])('treats %j as the phrase', (text, match) => {
    expect(hitsOf(text, 'en').map(([, m]) => m)).toEqual([match]);
  });

  it('folds German umlauts, ß and ẞ both ways', () => {
    expect(hitsOf('BEVOR ES ZU SPÄT IST', 'de')).toHaveLength(1);
    expect(hitsOf('BEVOR ES ZU SPÄẞT IST', 'de')).toEqual([]);
    expect(hitsOf('Kursziel', 'de')).toEqual(
      hitsOf('KURSZIEL', 'de').map(() => ['price-target', 'Kursziel']),
    );
  });

  it('keeps an empty text clean', () => {
    expect(isClean('', 'en')).toBe(true);
    expect(isClean('   ', 'de')).toBe(true);
  });
});

describe('createMatcher', () => {
  const rule = { id: 'x', locale: 'en', terms: ['alpha'], permitted: ['beta'] } as const;

  it('matches custom rules', () => {
    expect(createMatcher([rule], 'en')('Alpha')).toEqual([
      { ruleId: 'x', locale: 'en', start: 0, end: 5, match: 'Alpha', permitted: ['beta'] },
    ]);
  });

  it('orders overlapping hits by start, then end, then rule id', () => {
    const match = createMatcher(
      [
        { ...rule, id: 'y', terms: ['alpha beta'] },
        { ...rule, id: 'z' },
        { ...rule, id: 'x' },
        { ...rule, id: 'w', terms: ['beta'] },
      ],
      'en',
    );
    expect(match('alpha beta').map((hit) => [hit.ruleId, hit.start, hit.end])).toEqual([
      ['x', 0, 5],
      ['z', 0, 5],
      ['y', 0, 10],
      ['w', 6, 10],
    ]);
  });

  it('rejects a rule of another locale', () => {
    expect(() => createMatcher([rule], 'de')).toThrow('rule x is en, expected de');
  });

  it('rejects a rule without terms', () => {
    expect(() => createMatcher([{ ...rule, terms: [] }], 'en')).toThrow('rule x has no terms');
  });

  it.each(['', ' - ', '*', '**', '50 %', 'a.b'])('rejects the term %j', (term) => {
    expect(() => compileTerm(term, 'en')).toThrow(/wording: (empty term|invalid word)/);
  });
});

// ── Properties ────────────────────────────────────────────────────────────────────────────────

const NEUTRAL = ['the', 'wallet', 'rating', 'shows', 'keys', 'fee', 'data', 'under', 'euro', '42'];
const PROHIBITED_EN = [
  ['recommend', 'recommend'],
  ['recommendations', 'recommend'],
  ['best choice', 'best-choice'],
  ['you should', 'you-should'],
  ['buy now', 'buy-now'],
  ['price target', 'price-target'],
  ['independent advice', 'independent-advice'],
  ['risk-free', 'guaranteed-returns'],
] as const;
const PROHIBITED_DE = [
  ['Kaufempfehlung', 'recommend'],
  ['beste Wahl', 'best-choice'],
  ['für Sie geeignet', 'suitable-for-you'],
  ['Sie sollten', 'you-should'],
  ['jetzt kaufen', 'buy-now'],
  ['Kursziel', 'price-target'],
  ['unabhängige Beratung', 'independent-advice'],
  ['risikolos', 'guaranteed-returns'],
] as const;

const words = fc.array(fc.constantFrom(...NEUTRAL), { maxLength: 6 });
const separator = fc.constantFrom(' ', '  ', '\n', '\t', ' ', ' \r\n ');

describe('properties', () => {
  it('offsets map back to the original text, for any text', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'grapheme', maxLength: 80 }),
        fc.constantFrom(...LIST_LOCALES),
        (text, locale) => {
          const hits = findProhibited(text, locale);
          expect(isClean(text, locale)).toBe(hits.length === 0);
          for (const hit of hits) {
            expect(hit.start).toBeGreaterThanOrEqual(0);
            expect(hit.end).toBeGreaterThan(hit.start);
            expect(text.slice(hit.start, hit.end)).toBe(hit.match);
          }
        },
      ),
    );
  });

  it.each([
    ['en', PROHIBITED_EN],
    ['de', PROHIBITED_DE],
  ] as const)(
    '%s: a planted term is found at its offset and re-found in its match',
    (locale, list) => {
      fc.assert(
        fc.property(words, fc.constantFrom(...list), words, (before, [term, ruleId], after) => {
          const prefix = before.map((word) => `${word} `).join('');
          const text = `${prefix}${term}${after.map((word) => ` ${word}`).join('')}`;
          const hits = findProhibited(text, locale);
          expect(hits.map((hit) => [hit.ruleId, hit.start, hit.match])).toEqual([
            [ruleId, prefix.length, term],
          ]);
          expect(findProhibited(term, locale).map((hit) => hit.ruleId)).toEqual([ruleId]);
        }),
      );
    },
  );

  it('hits are stable under case changes (ASCII keeps offsets)', () => {
    const ascii = PROHIBITED_EN.map(([term]) => term);
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...NEUTRAL, ...ascii), { maxLength: 8 }),
        fc.array(fc.boolean(), { minLength: 200, maxLength: 200 }),
        (parts, upper) => {
          const text = parts.join(' ');
          const mixed = text.replace(/[a-z]/g, (c: string, i: number) =>
            upper[i % upper.length] ? c.toUpperCase() : c,
          );
          const strip = (locale: WordingLocale, t: string) =>
            findProhibited(t, locale).map(({ ruleId, start, end }) => [ruleId, start, end]);
          expect(strip('en', mixed)).toEqual(strip('en', text));
        },
      ),
    );
  });

  it.each([
    ['en', PROHIBITED_EN],
    ['de', PROHIBITED_DE],
  ] as const)('%s: hits are stable under whitespace changes', (locale, list) => {
    const vocabulary = [...NEUTRAL, ...list.map(([term]) => term)];
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...vocabulary), { maxLength: 8 }),
        fc.array(separator, { minLength: 8, maxLength: 8 }),
        (parts, separators) => {
          const plain = parts.join(' ');
          const spaced = parts
            .map((part, i) => (i === 0 ? part : `${separators[i] ?? ' '}${part}`))
            .join('');
          const ids = (t: string) => findProhibited(t, locale).map((hit) => hit.ruleId);
          expect(ids(spaced)).toEqual(ids(plain));
        },
      ),
    );
  });
});

// ── Public package API (differences from the platform's @wtc/wording) ─────────────────────────

describe('list input', () => {
  it('accepts rules without a locale, as parseWordingList returns them', () => {
    const match = createMatcher([{ id: 'x', terms: ['alpha'], permitted: ['beta'] }], 'de');
    expect(match('ALPHA').map((hit) => [hit.ruleId, hit.locale, hit.match])).toEqual([
      ['x', 'de', 'ALPHA'],
    ]);
  });

  it('builds a matcher from a whole list in its locale', () => {
    const match = createListMatcher({
      locale: 'de',
      rules: [
        { id: 'x', terms: ['*empfehl*'], except: ['FATF Empfehlung*'], permitted: ['misst'] },
      ],
    });
    expect(match('Kaufempfehlung und FATF-Empfehlungen').map((hit) => hit.match)).toEqual([
      'Kaufempfehlung',
    ]);
  });

  it('matches the parsed reference lists exactly like the per-locale helper', () => {
    const text = 'We recommend the best choice. Wir empfehlen die beste Wahl.';
    expect(createListMatcher(LISTS.en)(text)).toEqual(findProhibited(text, 'en'));
    expect(createListMatcher(LISTS.de)(text)).toEqual(findProhibited(text, 'de'));
  });

  it('orders rule ids by code units, not by locale collation', () => {
    const rule = { terms: ['alpha'], permitted: ['beta'] };
    const match = createMatcher(
      [
        { ...rule, id: 'b' },
        { ...rule, id: 'a-b' },
        { ...rule, id: 'a0' },
        { ...rule, id: 'ab' },
      ],
      'en',
    );
    expect(match('alpha').map((hit) => hit.ruleId)).toEqual(['a-b', 'a0', 'ab', 'b']);
  });

  it('knows the locales of the reference wording list schema', () => {
    expect(WORDING_LOCALES).toEqual(['en', 'de', 'es']);
    expect(isWordingLocale('es')).toBe(true);
    expect(isWordingLocale('fr')).toBe(false);
    expect(isWordingLocale(undefined)).toBe(false);
  });

  it('normalises Spanish like English (no German folding)', () => {
    const match = createMatcher([{ id: 'x', terms: ['recomendamos'], permitted: ['mide'] }], 'es');
    expect(match('Recomendámos').map((hit) => hit.match)).toEqual(['Recomendámos']);
    const de = createMatcher([{ id: 'x', terms: ['fuer'], permitted: ['y'] }], 'es');
    expect(de('für')).toEqual([]);
  });
});
