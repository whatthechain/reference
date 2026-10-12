import { z } from 'zod';
import { checkUniqueIds, kebabIdSchema, textSchema } from './ids.ts';

/** Locales with a wording list; ES joins in Phase 3 through the readiness gate. */
export const WORDING_LOCALES = ['en', 'de', 'es'] as const;

/**
 * A term or exception phrase (wording/README.md, "Term syntax"): words of letters and digits,
 * joined by spaces or hyphens, with `*` only at the start or end of a word. Apostrophes are
 * ignored by the matcher and allowed here.
 */
const WORD = /^\*?[\p{L}\p{N}]+\*?$/u;

function isValidTerm(term: string): boolean {
  const words = term
    .replace(/['’]/g, '')
    .split(/[\s\-‐‑‒–—]+/u)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => WORD.test(word));
}

const termSchema = textSchema.refine(isValidTerm, {
  error: 'must be words of letters and digits, with * only at the start or end of a word',
});

/**
 * A message-key prefix of a scoped rule (ADR-134 of the platform): dot-separated key segments such
 * as `Academy` or `account.academy`, the last of which may end in `*` to cover every segment that
 * starts with it (`Mail.exam*` covers `Mail.examSignIn`).
 */
const SCOPE = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\*?$/;

const scopeSchema = textSchema.regex(SCOPE, {
  error: 'must be message key segments joined by dots, optionally ending in *',
});

export const wordingRuleSchema = z.strictObject({
  id: kebabIdSchema,
  terms: z.array(termSchema).min(1),
  except: z.array(termSchema).optional(),
  permitted: z.array(textSchema).min(1),
  /**
   * Optional: the rule applies only to the platform's UI messages under these key prefixes. Gates
   * without message keys (this repository's CI, the CMS publish gate, the assistant filter) skip it.
   */
  scope: z.array(scopeSchema).min(1).optional(),
  note: textSchema.optional(),
});

/** wording/<locale>.yaml, exactly the format of wording/README.md. */
export const wordingListSchema = z
  .strictObject({
    locale: z.enum(WORDING_LOCALES),
    rules: z.array(wordingRuleSchema).min(1),
  })
  .superRefine((list, ctx) => checkUniqueIds(list.rules, ctx, ['rules']))
  .meta({ title: 'Wording list', description: 'Prohibited terms and permitted alternatives.' });

export type WordingRule = z.infer<typeof wordingRuleSchema>;
export type WordingList = z.infer<typeof wordingListSchema>;
