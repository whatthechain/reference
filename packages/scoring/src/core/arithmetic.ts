/**
 * Upper bound for the sum of a weighting: floor(Number.MAX_SAFE_INTEGER / 100).
 *
 * Scores are at most 100, so every intermediate value (Σ wᵢ·sᵢ ≤ 100·Σ wᵢ, and wᵢ·100 when
 * normalising) stays a safe integer. Weightings above the bound are rejected, never approximated.
 */
export const MAX_WEIGHT_SUM = 90_071_992_547_409;

/** Exact integer division: quotient truncated toward zero, remainder with the numerator's sign. */
export function divmod(
  numerator: number,
  denominator: number,
): [quotient: number, remainder: number] {
  // `%` on integers is exact, and (numerator - remainder) is a multiple of the denominator, so the
  // division below yields an exactly representable integer: no rounding happens at any step.
  const remainder = numerator % denominator;
  return [(numerator - remainder) / denominator, remainder];
}

/**
 * numerator / denominator rounded to the nearest integer, ties to the even neighbour.
 * Both arguments must be safe integers and the denominator must not be 0.
 */
export function roundHalfEven(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
    throw new RangeError('roundHalfEven: numerator and denominator must be safe integers');
  }
  if (denominator === 0) throw new RangeError('roundHalfEven: denominator must not be 0');
  // Half-even is symmetric around 0: round |n| / |d| and restore the sign.
  const negative = numerator < 0 !== denominator < 0;
  const n = numerator < 0 ? -numerator : numerator;
  const d = denominator < 0 ? -denominator : denominator;
  const [quotient, remainder] = divmod(n, d);
  const rest = d - remainder; // distance to the next integer, in units of 1/d
  let rounded = quotient;
  if (remainder > rest || (remainder === rest && quotient % 2 === 1)) rounded = quotient + 1;
  return negative && rounded !== 0 ? -rounded : rounded;
}
