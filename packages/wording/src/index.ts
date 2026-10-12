// @whatthechain/wording: the advice boundary drawn by words (concept §15, architecture Appendix C).
// Pure and free of runtime dependencies: no I/O, no Node built-ins (enforced by zero-deps.test.ts).
// The lists live in wording/<locale>.yaml of the reference repository; callers parse them (for
// example with parseWordingList of @whatthechain/scoring/schemas) and pass them in.
export { createListMatcher, createMatcher } from './matcher.ts';
export type { WordingMatcher } from './matcher.ts';
export { normalise } from './normalise.ts';
export type { NormalisedText } from './normalise.ts';
export { compileTerm, compileTerms } from './pattern.ts';
export { isWordingContext, isWordingLocale, WORDING_CONTEXTS, WORDING_LOCALES } from './types.ts';
export type {
  WordingContext,
  WordingHit,
  WordingList,
  WordingLocale,
  WordingRule,
} from './types.ts';
