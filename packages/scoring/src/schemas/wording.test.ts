import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { parseWordingList, validate, wordingListFile, wordingListSchema } from './index.ts';

const WORDING_DIR = new URL('../../../../wording/', import.meta.url);
const files = readdirSync(WORDING_DIR).filter((file) => file.endsWith('.yaml'));

describe('wording lists (wording/README.md)', () => {
  it('finds the EN and DE lists', () => {
    expect(files).toEqual(expect.arrayContaining(['en.yaml', 'de.yaml']));
  });

  it.each(files)('%s parses and its locale matches the file name', (file) => {
    const list = parseWordingList(
      parse(readFileSync(new URL(file, WORDING_DIR), 'utf8')),
      `wording/${file}`,
    );
    expect(wordingListFile(list)).toBe(file);
    if (list.jurisdiction === undefined) expect(list.rules.length).toBeGreaterThan(0);
  });

  it('finds the empty en-GB jurisdiction list', () => {
    expect(files).toContain('en-GB.yaml');
  });

  const rule = {
    id: 'recommend',
    terms: ['recommend*'],
    permitted: ['ranks under this weighting'],
  };

  it('accepts the README term syntax', () => {
    const terms = [
      'recommend*',
      '*empfehl*',
      "editor's pick",
      'Kurs-Ziel*',
      'unabhängig* *beratung*',
      'für Sie geeignet*',
    ];
    expect(
      validate(wordingListSchema, {
        locale: 'de',
        rules: [{ ...rule, terms, except: ['FATF recommendation*'], note: 'Why.' }],
      }),
    ).toEqual([]);
  });

  it('accepts message-key scopes and rejects malformed ones', () => {
    const scope = ['Academy', 'account.academy', 'Mail.exam*', 'Admin.exam_2'];
    expect(validate(wordingListSchema, { locale: 'en', rules: [{ ...rule, scope }] })).toEqual([]);
    const issues = validate(wordingListSchema, {
      locale: 'en',
      rules: [
        { ...rule, id: 'a', scope: [] },
        { ...rule, id: 'b', scope: ['Mail.*exam', 'Academy.', '.Exam', 'Exam**', 'a b'] },
      ],
    });
    expect(issues.map((issue) => issue.path)).toEqual([
      'rules[0].scope',
      'rules[1].scope[0]',
      'rules[1].scope[1]',
      'rules[1].scope[2]',
      'rules[1].scope[3]',
      'rules[1].scope[4]',
    ]);
  });

  it('rejects malformed terms, unknown keys, duplicate ids and a missing permitted list', () => {
    const issues = validate(wordingListSchema, {
      locale: 'fr',
      rules: [
        { ...rule, terms: ['re*commend', '**', 'buy now!'] },
        { ...rule, permitted: [], severity: 'high' },
      ],
    });
    expect(issues.map((issue) => issue.path)).toEqual([
      'locale',
      'rules[0].terms[0]',
      'rules[0].terms[1]',
      'rules[0].terms[2]',
      'rules[1].permitted',
      'rules[1]',
    ]);
    expect(validate(wordingListSchema, { locale: 'en', rules: [rule, rule] })).toEqual([
      { path: 'rules[1].id', message: 'duplicate id "recommend"' },
    ]);
    expect(
      validate(wordingListSchema, { locale: 'en', rules: [{ ...rule, terms: [] }] })[0]?.path,
    ).toBe('rules[0].terms');
    expect(validate(wordingListSchema, { locale: 'en', rules: [] })).toEqual([
      { path: 'rules', message: 'a language list needs at least one rule' },
    ]);
  });

  it('accepts skipIn contexts and rejects unknown or empty ones', () => {
    const skipIn = ['blockquote', 'disputedNote'];
    expect(validate(wordingListSchema, { locale: 'en', rules: [{ ...rule, skipIn }] })).toEqual(
      [],
    );
    const issues = validate(wordingListSchema, {
      locale: 'en',
      rules: [
        { ...rule, id: 'a', skipIn: [] },
        { ...rule, id: 'b', skipIn: ['quote'] },
      ],
    });
    expect(issues.map((issue) => issue.path)).toEqual(['rules[0].skipIn', 'rules[1].skipIn[0]']);
  });

  it('accepts a jurisdiction list, empty or not, and names its file', () => {
    const empty = { locale: 'en', jurisdiction: 'GB', rules: [] };
    expect(validate(wordingListSchema, empty)).toEqual([]);
    expect(validate(wordingListSchema, { ...empty, rules: [rule] })).toEqual([]);
    expect(wordingListFile(parseWordingList(empty))).toBe('en-GB.yaml');
    expect(wordingListFile({ locale: 'de' })).toBe('de.yaml');
    for (const jurisdiction of ['gb', 'GBR', 'G', '']) {
      expect(
        validate(wordingListSchema, { ...empty, jurisdiction }).map((issue) => issue.path),
      ).toEqual(['jurisdiction']);
    }
  });
});
