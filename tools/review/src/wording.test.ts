import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { jurisdictionListFiles, lintedFiles, lintWording } from './wording.ts';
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
});
