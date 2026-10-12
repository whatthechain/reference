/**
 * Locales that can have a wording list: the same set as the `locale` of the reference wording
 * list schema. ES joined in Phase 3 (P3-M5) as a draft list behind the readiness gate. Spanish
 * text normalises like English (accents, `ü` and `ñ` fold to the base letter); term compilation
 * adds Spanish enclitic pronouns (see `compileTerm`).
 */
export const WORDING_LOCALES = ['en', 'de', 'es'] as const;
export type WordingLocale = (typeof WORDING_LOCALES)[number];

export function isWordingLocale(value: unknown): value is WordingLocale {
  return (WORDING_LOCALES as readonly unknown[]).includes(value);
}

/**
 * One rule of a wording list (`wording/<locale>.yaml`; term syntax in wording/README.md). This is
 * the shape `parseWordingList` of `@whatthechain/scoring/schemas` returns per rule, so parsed lists
 * are passed in as they are; the package itself neither reads files nor depends on a validator.
 */
export interface WordingRule {
  readonly id: string;
  /** Prohibited terms and phrases. */
  readonly terms: readonly string[];
  /** Phrases that contain a term but are allowed as a whole (a hit fully inside one is dropped). */
  readonly except?: readonly string[] | undefined;
  /** Suggested alternatives, shown to editors and in lint messages. */
  readonly permitted: readonly string[];
  /**
   * Optional message-key prefixes (`Academy`, `Mail.exam*`): the rule applies only to UI messages
   * under them. `createListMatcher` skips scoped rules; a caller that knows the message key passes
   * them to `createMatcher` itself.
   */
  readonly scope?: readonly string[] | undefined;
  readonly note?: string | undefined;
  /** Optional. When present it must equal the matcher's locale. */
  readonly locale?: WordingLocale | undefined;
}

/** A whole wording list, as parsed from `wording/<locale>.yaml`. */
export interface WordingList {
  readonly locale: WordingLocale;
  readonly rules: readonly WordingRule[];
}

/** A prohibited term found in a text. Offsets are UTF-16 indices into the original text. */
export interface WordingHit {
  ruleId: string;
  locale: WordingLocale;
  start: number;
  end: number;
  /** `text.slice(start, end)` */
  match: string;
  permitted: readonly string[];
}
