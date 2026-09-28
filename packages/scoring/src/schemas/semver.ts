import { SEMVER } from './ids.ts';

function compareIdentifiers(a: string, b: string): number {
  const numericA = /^\d+$/.test(a);
  const numericB = /^\d+$/.test(b);
  if (numericA && numericB) return compareNumeric(a, b);
  if (numericA) return -1;
  if (numericB) return 1;
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** Compares two digit strings without leading zeros by value, without converting to a number. */
function compareNumeric(a: string, b: string): number {
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Semantic Versioning 2.0.0 precedence (semver.org §11): -1, 0 or 1. Build metadata is ignored;
 * a pre-release sorts before its release (`1.0.0-rc.1` < `1.0.0`). Throws on an invalid version.
 */
export function compareSemver(a: string, b: string): number {
  const [ma, mb] = [SEMVER.exec(a), SEMVER.exec(b)];
  if (ma === null) throw new Error(`not a semantic version: ${JSON.stringify(a)}`);
  if (mb === null) throw new Error(`not a semantic version: ${JSON.stringify(b)}`);
  for (let i = 1; i <= 3; i += 1) {
    const order = compareNumeric(ma[i] ?? '', mb[i] ?? '');
    if (order !== 0) return order;
  }
  const [pa, pb] = [ma[4], mb[4]];
  if (pa === undefined || pb === undefined) {
    if (pa === pb) return 0;
    return pa === undefined ? 1 : -1;
  }
  const [ia, ib] = [pa.split('.'), pb.split('.')];
  for (let i = 0; i < Math.min(ia.length, ib.length); i += 1) {
    const order = compareIdentifiers(ia[i] ?? '', ib[i] ?? '');
    if (order !== 0) return order;
  }
  if (ia.length === ib.length) return 0;
  return ia.length < ib.length ? -1 : 1;
}
