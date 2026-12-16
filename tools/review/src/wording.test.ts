import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  jurisdictionListFiles,
  lintedFiles,
  lintWording,
  productNames,
  quotedSpans,
} from './wording.ts';
import { change, changesYaml, fixtureRepo, REFERENCE_ROOT, type Repo } from './repo.test-data.ts';

const repos: Repo[] = [];
const repo = () => {
  const created = fixtureRepo();
  repos.push(created);
  return created;
};
afterEach(() => {
  for (const created of repos.splice(0)) created.cleanup();
});

const ASSESSMENT = 'products/hardware-wallets/hardware-a/assessment.yaml';
const PRODUCT = 'products/hardware-wallets/hardware-a/product.yaml';
const EVIDENCE = 'products/hardware-wallets/hardware-a/evidence.yaml';
const evidence = (...statements: string[]) =>
  [
    'product_id: hardware-wallets/hardware-a',
    'items:',
    ...statements.flatMap((statement, index) => [
      `  - id: ev-${String(index + 1).padStart(3, '0')}`,
      `    statement: ${JSON.stringify(statement)}`,
    ]),
    '',
  ].join('\n');
const hits = (r: Repo) =>
  lintWording(r.dir).findings.map((f) => [f.file, f.field, f.hit.ruleId, f.hit.match]);

describe('wording', () => {
  it('passes the fixture content', () => {
    const r = repo();
    expect(r.run('wording')).toEqual({
      code: 0,
      out: 'wording: 8 files clean under the en list',
      err: '',
    });
  });

  it('fails a prohibited term in a rationale with file, position, rule and alternatives', () => {
    const r = repo();
    r.set(ASSESSMENT, ['criteria', 'privacy', 'rationale'], 'Telemetry is off. We recommend it.');
    const result = r.run('wording');
    expect(result.code).toBe(1);
    const line =
      r
        .read(ASSESSMENT)
        .split('\n')
        .findIndex((text) => text.includes('We recommend')) + 1;
    const column = (r.read(ASSESSMENT).split('\n')[line - 1] ?? '').indexOf('recommend') + 1;
    expect(result.err).toBe(
      [
        'wording: 1 prohibited term in 8 files (en list); rephrase with a permitted alternative:',
        `  ${ASSESSMENT}:${String(line)}:${String(column)}  criteria.privacy.rationale  "recommend"  rule recommend; permitted: ranks under this weighting | rated by | according to the published methodology`,
      ].join('\n'),
    );
  });

  it('lints the reasons of a criterion, headline, reason and not_higher', () => {
    const r = repo();
    r.set(ASSESSMENT, ['criteria', 'privacy', 'reasons'], {
      privacy: {
        headline: 'Our pick for privacy.',
        reason: 'We recommend it.',
        not_higher: 'The best choice otherwise.',
      },
    });
    expect(hits(r).map(([, field]) => field)).toEqual([
      'criteria.privacy.reasons.privacy.headline',
      'criteria.privacy.reasons.privacy.reason',
      'criteria.privacy.reasons.privacy.not_higher',
    ]);
  });

  it("lints an offer fact's detail at any depth, and no other offer field (PP-M3)", () => {
    const r = repo();
    r.write(
      'products/hardware-wallets/hardware-a/offer.yaml',
      [
        'product_id: hardware-wallets/hardware-a',
        'products:',
        '  recurring_buy:',
        '    status: yes',
        '    detail: Our pick for savings.',
        '    claim: The best choice.',
        'by_market:',
        '  AT:',
        '    products:',
        '      staking:',
        '        detail: We recommend it.',
        '',
      ].join('\n'),
    );
    expect(hits(r).map(([file, field]) => [file, field])).toEqual([
      ['products/hardware-wallets/hardware-a/offer.yaml', 'products.recurring_buy.detail'],
      ['products/hardware-wallets/hardware-a/offer.yaml', 'by_market.AT.products.staking.detail'],
    ]);
  });

  it('lints every human-readable field kind and nothing else', () => {
    const r = repo();
    // The glossary, matrix and incidents moved to the editorial repository (ADR-162 of the
    // platform); the platform checks their wording on import. Files left here are not linted.
    r.write('method/methodology.md', '# Method\n\nThe best choice for you.\n')
      .write('committee/disputes/D-2026-7K3QX9.md', '---\ntitle: T\n---\nWe recommend it.\n')
      .write(
        'glossary/terms/seed-phrase.yaml',
        [
          'id: seed-phrase',
          'term: Buy now', // the display name is not linted
          'definition: >-',
          '  Words that restore a wallet.',
          '  You should write them down.',
          'category: ownership-and-custody',
          'confusions:',
          '  - term: private-key',
          '    explanation: "A price target is not a key."',
          '',
        ].join('\n'),
      )
      .write(
        'matrix/money.yaml',
        'id: money\ntitle: Money\nforms: [{id: cash, name: Cash}]\nproperties: [{id: fees, name: Guaranteed returns}]\ncells: [{form: cash, property: fees, value: null}]\n',
      )
      .write(
        'changes/2026-10-15-x.yaml',
        changesYaml([
          change({
            product: 'hardware-a',
            criterion: 'cost',
            old: 61,
            new: 60,
            reason: 'Our pick now.',
          }),
        ]),
      )
      .write(
        'incidents/inc-2013-cy-bail-in.yaml',
        'id: inc-2013-cy-bail-in\ntitle: Risk-free deposits\n',
      )
      .write(
        'products/hardware-wallets/hardware-a/evidence.yaml',
        'product_id: x\nitems:\n  - id: ev-1\n    statement: Top wallets list.\n',
      )
      .write('sources/src-x-y.yaml', 'id: src-x-y\ntitle: Best wallets\n')
      .write('fixtures/x/categories/c.yaml', 'name: Best wallets\n');
    const { findings } = lintWording(r.dir);
    expect(
      findings.map((f) => [f.file, f.line, f.column, f.field, f.hit.ruleId, f.hit.match]),
    ).toEqual([
      ['changes/2026-10-15-x.yaml', 8, 18, 'changes[0].reason', 'recommend', 'Our pick'],
      ['committee/disputes/D-2026-7K3QX9.md', 4, 4, '(text)', 'recommend', 'recommend'],
      ['method/methodology.md', 3, 5, '(text)', 'best-choice', 'best choice'],
      [
        'products/hardware-wallets/hardware-a/evidence.yaml',
        4,
        16,
        'items[0].statement',
        'best-choice',
        'Top wallets',
      ],
    ]);
  });

  it("lints a criterion translation under its own language's list (ADR-167)", () => {
    const r = repo();
    const es = (description: string) =>
      [
        'language: es',
        'method_version: 0.0.0-fixture',
        'catalogues:',
        '  hardware-wallets:',
        '    security:',
        '      name: Seguridad',
        `      description: ${description}`,
        '      state: draft',
      ].join('\n');
    r.write('wording/es.yaml', readFileSync(join(REFERENCE_ROOT, 'wording/es.yaml'), 'utf8'));
    r.write('translations/es.yaml', es('We recommend a secure element.'));
    expect(lintWording(r.dir).findings).toEqual([]);
    r.write('translations/es.yaml', es('Lo recomendamos.'));
    expect(lintWording(r.dir).findings.map((f) => [f.file, f.line, f.field, f.hit.match])).toEqual([
      [
        'translations/es.yaml',
        7,
        'catalogues.hardware-wallets.security.description',
        'recomendamos',
      ],
    ]);
  });

  it('lints each licence catalogue label under its own language (PP-M4)', () => {
    const r = repo();
    r.write('wording/es.yaml', readFileSync(join(REFERENCE_ROOT, 'wording/es.yaml'), 'utf8'));
    r.write('wording/de.yaml', readFileSync(join(REFERENCE_ROOT, 'wording/de.yaml'), 'utf8'));
    const regimes = (en: string, es: string) =>
      [
        'regimes:',
        '  - id: mica',
        '    label:',
        `      en: ${en}`,
        '      de: Zulassung',
        `      es: ${es}`,
        '    short_label:',
        '      en: MiCA',
        '      de: MiCA',
        '      es: We recommend it',
      ].join('\n');
    r.write('licences/regimes.yaml', regimes('Authorisation', 'Autorización'));
    expect(lintWording(r.dir).findings).toEqual([]);
    r.write('licences/regimes.yaml', regimes('We recommend it', 'Lo recomendamos'));
    expect(lintWording(r.dir).findings.map((f) => [f.file, f.line, f.field, f.hit.match])).toEqual([
      ['licences/regimes.yaml', 4, 'regimes[0].label.en', 'recommend'],
      ['licences/regimes.yaml', 6, 'regimes[0].label.es', 'recomendamos'],
    ]);
  });

  it('lints a register name under its own language and nothing else in a source', () => {
    const r = repo();
    r.write('wording/es.yaml', readFileSync(join(REFERENCE_ROOT, 'wording/es.yaml'), 'utf8'));
    r.write('wording/de.yaml', readFileSync(join(REFERENCE_ROOT, 'wording/de.yaml'), 'utf8'));
    const source = (en: string, es: string) =>
      [
        'id: src-esma-interim-mica-casps-csv',
        'title: We recommend it',
        'register_name:',
        `  en: ${en}`,
        '  de: MiCA-Interimsregister der ESMA',
        `  es: ${es}`,
        '  state: draft',
      ].join('\n');
    r.write(
      'sources/src-esma-interim-mica-casps-csv.yaml',
      source('ESMA interim MiCA register', 'Registro provisional MiCA de la ESMA'),
    );
    expect(lintWording(r.dir).findings).toEqual([]);
    r.write(
      'sources/src-esma-interim-mica-casps-csv.yaml',
      source('We recommend it', 'Lo recomendamos'),
    );
    expect(lintWording(r.dir).findings.map((f) => [f.file, f.line, f.field, f.hit.match])).toEqual([
      ['sources/src-esma-interim-mica-casps-csv.yaml', 4, 'register_name.en', 'recommend'],
      ['sources/src-esma-interim-mica-casps-csv.yaml', 6, 'register_name.es', 'recomendamos'],
    ]);
  });

  it('applies the per-jurisdiction lists of the locale in addition to the language list', () => {
    const r = repo();
    r.write('categories/c.yaml', 'id: c\nname: C\ndescription: "A regulated offer."\n');
    expect(lintWording(r.dir).findings).toEqual([]);
    r.write(
      'wording/en-GB.yaml',
      'locale: en\njurisdiction: GB\nrules:\n  - id: uk-only\n    terms: [regulated offer]\n    permitted: [x]\n',
    ).write('wording/de-AT.yaml', 'locale: de\njurisdiction: AT\nrules: []\n');
    expect(jurisdictionListFiles(r.dir, 'en')).toEqual(['wording/en-GB.yaml']);
    expect(lintWording(r.dir).findings.map((f) => [f.file, f.hit.ruleId, f.hit.match])).toEqual([
      ['categories/c.yaml', 'uk-only', 'regulated offer'],
    ]);
  });

  it('skips verdict words inside a Markdown blockquote, not outside it', () => {
    const r = repo();
    r.write(
      'committee/minutes/2026-10-01.md',
      '# Minutes\n\n> It is a scam,\n> wrote the complainant.\n\nThe complainant says the token is a scam.\n',
    );
    expect(lintWording(r.dir).findings.map((f) => [f.line, f.column, f.hit.match])).toEqual([
      [6, 32, 'is a scam'],
    ]);
  });

  it('finds repeated terms in one field at their own positions', () => {
    const r = repo();
    r.write('categories/c.yaml', 'id: c\nname: C\ndescription: "Buy now, buy now."\n');
    const { findings } = lintWording(r.dir);
    expect(findings.map((f) => [f.line, f.column, f.hit.match])).toEqual([
      [3, 15, 'Buy now'],
      [3, 24, 'buy now'],
    ]);
  });

  it('points at the value when the matched text is not in the source verbatim', () => {
    const r = repo();
    r.write('categories/c.yaml', 'id: c\nname: C\ndescription: "you\\x20should"\n');
    const { findings } = lintWording(r.dir);
    expect(findings.map((f) => [f.line, f.column, f.hit.match])).toEqual([[3, 14, 'you should']]);
  });

  it('reports a file that is not valid YAML', () => {
    const r = repo();
    r.write('categories/broken.yaml', 'name: [unclosed\n');
    const result = r.run('wording');
    expect(result.code).toBe(1);
    expect(result.err).toContain('categories/broken.yaml: invalid YAML');
  });

  it('lints only content directories', () => {
    const r = repo();
    r.write('fixtures/categories/x.yaml', 'name: x\n').write('wording/README.md', 'x\n');
    const files = lintedFiles(r.dir).map((file) => file.path);
    expect(files).toContain('method/versions/0.0.0-fixture.yaml');
    expect(
      files.filter((file) => file.startsWith('fixtures/') || file.startsWith('wording/')),
    ).toEqual([]);
    expect(files).not.toContain('changes/README.md');
  });

  it('rejects an unknown locale and a missing list', () => {
    const r = repo();
    expect(r.run('wording', '--locale', 'fr')).toMatchObject({ code: 2 });
    expect(r.run('wording', '--locale', 'de').err).toContain('wording/de.yaml');
  });
  it('exempts the name of a rated product in every field, with its variants', () => {
    const r = repo();
    r.set(PRODUCT, ['name'], 'Best Wallet');
    expect(productNames(r.dir)).toContain('Best Wallet');
    r.set(
      ASSESSMENT,
      ['criteria', 'privacy', 'rationale'],
      "Best Wallet's app (BEST WALLET, Best-Wallet) at help.bestwallet.com, bestwallettoken and Best Wallet’s terms.",
    )
      .write(EVIDENCE, evidence('The bestwallet.com FAQ names Best Wallet.'))
      .write('method/methodology.md', '# Method\n\nBest Wallet is rated like every wallet.\n');
    expect(hits(r)).toEqual([]);
  });

  it('still flags a generic plural next to a product name', () => {
    const r = repo();
    r.set(PRODUCT, ['name'], 'Best Wallet');
    r.set(
      ASSESSMENT,
      ['criteria', 'privacy', 'rationale'],
      'Best Wallet is not on best wallets lists.',
    );
    expect(hits(r)).toEqual([
      [ASSESSMENT, 'criteria.privacy.rationale', 'best-choice', 'best wallets'],
    ]);
  });

  it('exempts a verbatim quote in an evidence statement, in every quotation style', () => {
    const r = repo();
    r.write(
      EVIDENCE,
      evidence(
        'The FAQ says "we recommend a backup".',
        'The site says “You should enable 2FA”.',
        "The help page says 'buy now and save'.",
        'The blog calls it ‘the best wallet for beginners’.',
      ),
    );
    expect(hits(r)).toEqual([]);
  });

  it('still flags the same quote in a rationale', () => {
    const r = repo();
    r.set(
      ASSESSMENT,
      ['criteria', 'privacy', 'rationale'],
      'The FAQ says "we recommend a backup".',
    );
    expect(hits(r)).toEqual([[ASSESSMENT, 'criteria.privacy.rationale', 'recommend', 'recommend']]);
  });

  it("does not open a quote at an apostrophe inside a word (it's, Ledger's)", () => {
    const r = repo();
    r.write(
      EVIDENCE,
      evidence("It's Ledger's view; we recommend nothing, the makers' FAQ says 'none'."),
    );
    expect(hits(r)).toEqual([[EVIDENCE, 'items[0].statement', 'recommend', 'recommend']]);
    expect(quotedSpans("it's Ledger’s users' 'quote' and 4.7\" screens")).toEqual([[21, 28]]);
  });

  it('still flags a hit outside the quote in the same statement', () => {
    const r = repo();
    r.write(EVIDENCE, evidence('The FAQ says "you should back up"; you should too.'));
    const { findings } = lintWording(r.dir);
    expect(findings.map((f) => [f.field, f.hit.match, f.line, f.column])).toEqual([
      ['items[0].statement', 'you should', 4, 54],
    ]);
  });
});
