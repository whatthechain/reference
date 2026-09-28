import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compareSemver } from './index.ts';

describe('compareSemver', () => {
  it('follows the semver.org precedence example', () => {
    const ordered = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
      '1.0.1',
      '1.1.0',
      '1.10.0',
      '2.0.0',
      '10.0.0',
    ];
    for (let i = 0; i < ordered.length; i += 1) {
      for (let j = 0; j < ordered.length; j += 1) {
        const [a, b] = [ordered[i] ?? '', ordered[j] ?? ''];
        expect(compareSemver(a, b), `${a} vs ${b}`).toBe(i < j ? -1 : i > j ? 1 : 0);
      }
    }
  });

  it('ignores build metadata and puts the fixture version below 1.0.0', () => {
    expect(compareSemver('1.0.0+build.1', '1.0.0+build.2')).toBe(0);
    expect(compareSemver('0.0.0-fixture', '1.0.0')).toBe(-1);
    expect(compareSemver('1.0.0-1', '1.0.0-a')).toBe(-1);
    expect(compareSemver('1.0.0-a', '1.0.0-1')).toBe(1);
  });

  it('rejects anything but a semantic version', () => {
    expect(() => compareSemver('1.0', '1.0.0')).toThrow('not a semantic version: "1.0"');
    expect(() => compareSemver('1.0.0', 'v1.0.0')).toThrow('not a semantic version: "v1.0.0"');
  });

  it('agrees with numeric order on release versions', () => {
    const part = fc.nat({ max: 10_000 });
    fc.assert(
      fc.property(fc.tuple(part, part, part), fc.tuple(part, part, part), (a, b) => {
        const expected = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
        expect(compareSemver(a.join('.'), b.join('.'))).toBe(Math.sign(expected));
      }),
    );
  });
});
