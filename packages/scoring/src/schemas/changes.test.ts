import { describe, expect, it } from 'vitest';
import {
  CHANGES_FILE,
  changeEntrySchema,
  changesFileSchema,
  parseChanges,
  SchemaError,
  validate,
} from './index.ts';

const entry = {
  product: 'hardware-wallets/example-a',
  criterion: 'privacy',
  old: 74,
  new: 78,
  reason: 'Telemetry opt-out added in firmware 2.3.',
  sources: ['src-vendor-release-notes-2-3'],
  event_type: 'event_driven',
};

describe('changes file (changes/<date>-<slug>.yaml)', () => {
  it('parses the architecture Appendix A example with an event type', () => {
    expect(parseChanges({ changes: [entry] })).toEqual({ changes: [entry] });
  });

  it('allows null for a score that is added or removed', () => {
    expect(validate(changeEntrySchema, { ...entry, old: null })).toEqual([]);
    expect(validate(changeEntrySchema, { ...entry, new: null })).toEqual([]);
  });

  it('rejects an entry that changes nothing', () => {
    expect(validate(changeEntrySchema, { ...entry, new: 74 })).toEqual([
      { path: 'new', message: 'old and new must differ' },
    ]);
    expect(validate(changeEntrySchema, { ...entry, old: null, new: null })).toHaveLength(1);
  });

  it('needs a source unless the method changed', () => {
    expect(validate(changeEntrySchema, { ...entry, sources: [] })).toEqual([
      {
        path: 'sources',
        message: 'must cite at least one source (only a method change may cite none)',
      },
    ]);
    expect(
      validate(changeEntrySchema, { ...entry, sources: [], event_type: 'method_change' }),
    ).toEqual([]);
  });

  it('rejects unknown event types, keys and scores out of range', () => {
    const paths = (input: unknown) => validate(changeEntrySchema, input).map((i) => i.path);
    expect(paths({ ...entry, event_type: 'whim' })).toEqual(['event_type']);
    expect(paths({ ...entry, note: 'x' })).toEqual(['(root)']);
    expect(paths({ ...entry, new: 101 })).toEqual(['new']);
    expect(paths({ ...entry, product: 'example-a' })).toEqual(['product']);
  });

  it('rejects an empty file and two entries for the same score', () => {
    expect(validate(changesFileSchema, { changes: [] }).map((i) => i.path)).toEqual(['changes']);
    expect(() =>
      parseChanges({ changes: [entry, { ...entry, old: 78, new: 80 }] }, 'c.yaml'),
    ).toThrow(
      new SchemaError(
        [{ path: 'changes[1]', message: 'duplicate entry for hardware-wallets/example-a privacy' }],
        'c.yaml',
      ),
    );
  });

  it('names files changes/<YYYY-MM-DD>-<slug>.yaml', () => {
    expect(CHANGES_FILE.exec('changes/2026-10-15-privacy-firmware.yaml')?.[1]).toBe('2026-10-15');
    for (const bad of [
      'changes/2026-10-15.yaml',
      'changes/privacy.yaml',
      'changes/2026-10-15-Privacy.yaml',
      'changes/sub/2026-10-15-x.yaml',
      'changes/2026-10-15-x.yml',
    ]) {
      expect(CHANGES_FILE.test(bad), bad).toBe(false);
    }
  });
});
