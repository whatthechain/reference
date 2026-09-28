import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { divmod, MAX_WEIGHT_SUM, roundHalfEven } from './arithmetic.ts';

describe('MAX_WEIGHT_SUM', () => {
  it('is the largest sum whose products with a score of 100 stay safe', () => {
    expect(Number.isSafeInteger(MAX_WEIGHT_SUM * 100)).toBe(true);
    expect(Number.isSafeInteger((MAX_WEIGHT_SUM + 1) * 100)).toBe(false);
  });
});

describe('divmod', () => {
  it.each([
    [7, 2, 3, 1],
    [6, 3, 2, 0],
    [0, 5, 0, 0],
    [-7, 2, -3, -1],
    [Number.MAX_SAFE_INTEGER, 3, 3_002_399_751_580_330, 1],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1, 1, 1],
  ])('%i / %i → %i rem %i', (n, d, q, r) => {
    expect(divmod(n, d)).toEqual([q, r]);
  });

  it('agrees with BigInt division on safe integers', () => {
    fc.assert(
      fc.property(fc.maxSafeNat(), fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }), (n, d) => {
        const [q, r] = divmod(n, d);
        expect(BigInt(q)).toBe(BigInt(n) / BigInt(d));
        expect(BigInt(r)).toBe(BigInt(n) % BigInt(d));
      }),
    );
  });
});

/** Reference: exact half-even rounding in BigInt. */
function bigHalfEven(n: bigint, d: bigint): bigint {
  const negative = n < 0n !== d < 0n;
  const a = n < 0n ? -n : n;
  const b = d < 0n ? -d : d;
  let q = a / b;
  const r = a % b;
  if (2n * r > b || (2n * r === b && q % 2n === 1n)) q += 1n;
  return negative ? -q : q;
}

describe('roundHalfEven', () => {
  it.each([
    [8170, 100, 82], // Appendix A, Hardware A: 81.70
    [8545, 100, 85], // Hardware B: 85.45
    [7930, 100, 79], // Mobile C: 79.30
    [6360, 100, 64], // Mobile D: 63.60
    [5, 2, 2], // 2.5 → 2
    [7, 2, 4], // 3.5 → 4
    [1, 2, 0], // 0.5 → 0
    [3, 2, 2], // 1.5 → 2
    [181, 2, 90], // 90.5 → 90
    [251, 2, 126], // 125.5 → 126
    [2, 3, 1], // 0.67 → 1
    [1, 3, 0], // 0.33 → 0
    [0, 7, 0],
    [100, 1, 100],
    [-5, 2, -2], // symmetric around 0
    [-7, 2, -4],
    [5, -2, -2],
    [-5, -2, 2],
    [-1, 3, 0],
  ])('%i / %i → %i', (n, d, expected) => {
    expect(roundHalfEven(n, d)).toBe(expected);
  });

  it('never returns -0', () => {
    expect(Object.is(roundHalfEven(-1, 3), 0)).toBe(true);
    expect(Object.is(roundHalfEven(1, -3), 0)).toBe(true);
  });

  it('is exact at the edge of the safe range', () => {
    expect(roundHalfEven(Number.MAX_SAFE_INTEGER, 2)).toBe(4_503_599_627_370_496);
    expect(roundHalfEven(Number.MAX_SAFE_INTEGER - 2, 2)).toBe(4_503_599_627_370_494);
    expect(roundHalfEven(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toBe(1);
  });

  it.each([
    [1.5, 2],
    [1, 2.5],
    [Number.NaN, 1],
    [1, Number.POSITIVE_INFINITY],
    [Number.MAX_SAFE_INTEGER + 1, 1],
  ])('rejects non-integer or unsafe arguments (%d, %d)', (n, d) => {
    expect(() => roundHalfEven(n, d)).toThrow(RangeError);
  });

  it('rejects a zero denominator', () => {
    expect(() => roundHalfEven(1, 0)).toThrow('denominator must not be 0');
  });

  it('agrees with an exact BigInt reference', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }),
        fc
          .integer({ min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER })
          .filter((d) => d !== 0),
        (n, d) => {
          expect(BigInt(roundHalfEven(n, d))).toBe(bigHalfEven(BigInt(n), BigInt(d)));
        },
      ),
    );
  });

  it('agrees with the reference on small values, where ties are frequent', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: 1, max: 8 }), (n, d) => {
        expect(BigInt(roundHalfEven(n, d))).toBe(bigHalfEven(BigInt(n), BigInt(d)));
      }),
    );
  });
});
