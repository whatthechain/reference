import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { parseWordingList, validate, wordingListSchema } from './index.ts';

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
    expect(list.locale).toBe(file.replace(/\.yaml$/, ''));
    expect(list.rules.length).toBeGreaterThan(0);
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
    expect(validate(wordingListSchema, { locale: 'en', rules: [] })[0]?.path).toBe('rules');
  });
});
