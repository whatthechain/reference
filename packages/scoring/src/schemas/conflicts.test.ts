import { describe, expect, it } from 'vitest';
import { conflictEntrySchema, parseConflictEntry, validate } from './index.ts';

const ENTRY = {
  id: 'coi-maker-a-affiliate',
  party: 'Maker A',
  relationship_type: 'affiliate',
  since: '2026-10-01',
  is_rated_party: true,
};

describe('conflict register entry', () => {
  it('parses an open and an ended entry', () => {
    expect(parseConflictEntry(ENTRY)).toEqual(ENTRY);
    const ended = { ...ENTRY, until: '2026-10-01', tier: 'Gold' };
    expect(validate(conflictEntrySchema, ended)).toEqual([]);
  });

  it('rejects a bad id, an unknown relationship and an end before the start', () => {
    expect(
      validate(conflictEntrySchema, {
        ...ENTRY,
        id: 'maker-a',
        relationship_type: 'friendship',
        until: '2026-09-30',
      }).map((issue) => issue.path),
    ).toEqual(['id', 'relationship_type']);
    expect(validate(conflictEntrySchema, { ...ENTRY, until: '2026-09-30' })).toEqual([
      { path: 'until', message: 'must not be before since' },
    ]);
  });
});
