import { z } from 'zod';
import { checkUniqueIds, kebabIdSchema, textSchema } from './ids.ts';

/** Locales with a wording list; ES joins in Phase 3 through the readiness gate. */
export const WORDING_LOCALES = ['en', 'de', 'es'] as const;

/**
 * Content-model contexts a rule can skip (platform ADR-140): text inside a quotation
 * (`blockquote`) or inside the attributed "disputed" note (`disputedNote`). A gate that knows the
 * context of a text segment passes it to the matcher; UI strings and assistant output have none,
 * so every rule applies to them.
 */
export const WORDING_CONTEXTS = ['blockquote', 'disputedNote'] as const;

/** A jurisdiction of a per-jurisdiction list (`wording/<locale>-<JURISDICTION>.yaml`). */
const JURISDICTION = /^[A-Z]{2}$/;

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
  /**
   * Optional: content-model contexts in which the rule does not apply (a quotation, the attributed
   * disputed note). Without a context passed by the gate, the rule applies.
   */
  skipIn: z.array(z.enum(WORDING_CONTEXTS)).min(1).optional(),
  note: textSchema.optional(),
});

/**
 * wording/<locale>.yaml (a language list) or wording/<locale>-<JURISDICTION>.yaml (a
 * per-jurisdiction list, applied in addition to the language list), exactly the format of
 * wording/README.md. A language list needs at least one rule; a jurisdiction list may be empty
 * while its rules await legal research.
 */
export const wordingListSchema = z
  .strictObject({
    locale: z.enum(WORDING_LOCALES),
    jurisdiction: z
      .string()
      .regex(JURISDICTION, { error: 'must be two capital letters (ISO 3166-1 alpha-2)' })
      .optional(),
    rules: z.array(wordingRuleSchema),
  })
  .superRefine((list, ctx) => {
    if (list.jurisdiction === undefined && list.rules.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['rules'],
        message: 'a language list needs at least one rule',
      });
    }
    checkUniqueIds(list.rules, ctx, ['rules']);
  })
  .meta({ title: 'Wording list', description: 'Prohibited terms and permitted alternatives.' });

export type WordingRule = z.infer<typeof wordingRuleSchema>;
export type WordingList = z.infer<typeof wordingListSchema>;
export type WordingContext = (typeof WORDING_CONTEXTS)[number];

/** The file a list must live in: `<locale>.yaml`, or `<locale>-<jurisdiction>.yaml`. */
export function wordingListFile(list: Pick<WordingList, 'locale' | 'jurisdiction'>): string {
  return list.jurisdiction === undefined
    ? `${list.locale}.yaml`
    : `${list.locale}-${list.jurisdiction}.yaml`;
}
