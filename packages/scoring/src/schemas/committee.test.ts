import { describe, expect, it } from 'vitest';
import {
  bundleSchema,
  committeeDocumentSchema,
  committeeFrontMatterSchema,
  DISPUTE_ID,
  parseBundle,
  parseCommitteeDocument,
  parseCommitteeFrontMatter,
  validate,
} from './index.ts';
import { APPENDIX_A_BUNDLE } from './samples.test-data.ts';

const SHA = `sha256:${'a'.repeat(64)}`;

const minutes = {
  path: 'committee/minutes/2026-10-01.md',
  kind: 'minutes',
  date: '2026-10-01',
  title: 'Minutes of the session on 1 October 2026',
  refs: ['hardware-wallets/example-a', 'ratings-2026-10-15'],
  body: '## Attendance\n\nThree members.',
  sha256: SHA,
};

const decision = {
  path: 'committee/disputes/D-2026-7K3QX9.md',
  kind: 'dispute_decision',
  date: '2026-10-20',
  title: 'Decision on dispute D-2026-7K3QX9',
  refs: ['D-2026-7K3QX9', 'changes/2026-10-20-example-a-privacy.yaml', 'inc-2013-cy-bail-in'],
  body: 'The committee changed the privacy score because the vendor published new logs.',
  sha256: SHA,
};

const messages = (input: unknown) =>
  validate(committeeDocumentSchema, input).map((issue) => `${issue.path}: ${issue.message}`);

describe('committee documents', () => {
  it('parses minutes and a dispute decision', () => {
    expect(parseCommitteeDocument(minutes)).toEqual(minutes);
    expect(parseCommitteeDocument(decision)).toEqual(decision);
    expect(
      parseCommitteeDocument({ ...minutes, path: 'committee/minutes/2026-10-01-extra.md' }).path,
    ).toBe('committee/minutes/2026-10-01-extra.md');
  });

  it('ties the path to the kind, the date and the dispute id', () => {
    expect(messages({ ...minutes, kind: 'dispute_decision' })).toEqual([
      'kind: must be minutes for committee/minutes/2026-10-01.md',
    ]);
    expect(messages({ ...minutes, date: '2026-10-02' })).toEqual([
      'date: must match the date in the file name (2026-10-01)',
    ]);
    expect(messages({ ...decision, refs: [] })).toEqual([
      'refs: must include the dispute id D-2026-7K3QX9',
    ]);
    expect(messages({ ...decision, path: 'committee/disputes/d-2026-7k3qx9.md' })).toEqual([
      'path: must be committee/minutes/<date>[-<slug>].md or committee/disputes/<dispute id>.md',
    ]);
    expect(messages({ ...minutes, path: 'committee/rules.md' })).toHaveLength(1);
  });

  it('accepts only known kinds of reference and a real checksum', () => {
    expect(messages({ ...minutes, refs: ['Exchange A'] })).toEqual([
      'refs[0]: must be a dispute id, product id, incident id, release tag or changes/<date>-<slug>.yaml',
    ]);
    expect(messages({ ...minutes, refs: ['ratings-2026-10-15', 'ratings-2026-10-15'] })).toEqual([
      'refs[1]: duplicate "ratings-2026-10-15"',
    ]);
    expect(
      messages({ ...minutes, body: '  ', sha256: 'sha256:…' }).map((m) => m.split(':')[0]),
    ).toEqual(['body', 'sha256']);
  });

  it('parses front matter with default refs', () => {
    expect(
      parseCommitteeFrontMatter({ kind: 'minutes', date: '2026-10-01', title: 'Minutes' }),
    ).toEqual({ kind: 'minutes', date: '2026-10-01', title: 'Minutes', refs: [] });
    expect(
      validate(committeeFrontMatterSchema, { kind: 'agenda', date: 'x', title: '' }),
    ).toHaveLength(3);
  });

  it('dispute ids are upper-case Crockford base32', () => {
    expect(DISPUTE_ID.test('D-2026-7K3QX9')).toBe(true);
    expect(DISPUTE_ID.test('D-2026-7K3QXU')).toBe(false);
    expect(DISPUTE_ID.test('d-2026-7k3qx9')).toBe(false);
  });
});

describe('committee documents in the bundle library', () => {
  type Mutable = Record<string, any>;
  const withCommittee = (docs: unknown[], checksums: Record<string, string>) => {
    const input = JSON.parse(APPENDIX_A_BUNDLE) as Mutable;
    input['library']['committee'] = docs;
    Object.assign(input['checksums'], checksums);
    return input;
  };

  it('are optional, sorted by path and hashed like the bundle checksums', () => {
    const bundle = parseBundle(
      withCommittee([decision, minutes], { [decision.path]: SHA, [minutes.path]: SHA }),
    );
    expect(bundle.library.committee?.map((doc) => doc.path)).toEqual([decision.path, minutes.path]);
    expect(parseBundle(JSON.parse(APPENDIX_A_BUNDLE)).library.committee).toBeUndefined();
  });

  it('rejects unsorted documents and a sha256 that differs from the checksum', () => {
    const issues = validate(
      bundleSchema,
      withCommittee([minutes, decision], { [minutes.path]: `sha256:${'b'.repeat(64)}` }),
    ).map((issue) => `${issue.path}: ${issue.message}`);
    expect(issues).toEqual([
      'library.committee[1].path: must be sorted by path ("committee/disputes/D-2026-7K3QX9.md" after "committee/minutes/2026-10-01.md")',
      `library.committee[0].sha256: must be the bundle's checksum of ${minutes.path}`,
      `library.committee[1].sha256: must be the bundle's checksum of ${decision.path}`,
    ]);
  });
});
