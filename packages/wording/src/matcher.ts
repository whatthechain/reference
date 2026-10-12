import { normalise } from './normalise.ts';
import { compileTerms } from './pattern.ts';
import type {
  WordingContext,
  WordingHit,
  WordingList,
  WordingLocale,
  WordingRule,
} from './types.ts';

interface CompiledRule {
  rule: WordingRule;
  terms: RegExp;
  except: RegExp | null;
}

type Span = readonly [start: number, end: number];

function spans(pattern: RegExp, text: string): Span[] {
  return [...text.matchAll(pattern)].map((m) => [m.index, m.index + m[0].length] as const);
}

/** Rule ids by UTF-16 code units: the same order in every runtime and locale. */
function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Finds the prohibited terms of a set of rules in a text. `context` names the content-model node
 * the text sits in (a quotation, the disputed note); rules whose `skipIn` contains it are skipped.
 * Without a context (UI strings, assistant output) every rule applies.
 */
export type WordingMatcher = (text: string, context?: WordingContext) => WordingHit[];

/**
 * Builds a matcher for a set of rules (all of one locale). Throws on a rule whose locale differs or
 * whose terms do not compile, so a broken list fails at load time rather than matching nothing.
 */
export function createMatcher(
  rules: readonly WordingRule[],
  locale: WordingLocale,
): WordingMatcher {
  const compiled: CompiledRule[] = rules.map((rule) => {
    if (rule.locale !== undefined && rule.locale !== locale) {
      throw new Error(`wording: rule ${rule.id} is ${rule.locale}, expected ${locale}`);
    }
    const terms = compileTerms(rule.terms, locale);
    if (!terms) throw new Error(`wording: rule ${rule.id} has no terms`);
    return { rule, terms, except: compileTerms(rule.except ?? [], locale) };
  });

  return (original, context) => {
    const { text, starts, ends } = normalise(original, locale);
    const hits: WordingHit[] = [];
    for (const { rule, terms, except } of compiled) {
      if (context !== undefined && rule.skipIn?.includes(context) === true) continue;
      const allowed = except ? spans(except, text) : [];
      for (const [from, to] of spans(terms, text)) {
        if (allowed.some(([a, b]) => a <= from && to <= b)) continue;
        const start = Math.min(...starts.slice(from, to));
        const end = Math.max(...ends.slice(from, to));
        hits.push({
          ruleId: rule.id,
          locale,
          start,
          end,
          match: original.slice(start, end),
          permitted: rule.permitted,
        });
      }
    }
    return hits.sort(
      (a, b) => a.start - b.start || a.end - b.end || compareIds(a.ruleId, b.ruleId),
    );
  };
}

/**
 * A matcher for one or more whole parsed lists of one locale, in that locale: a language list
 * (`wording/<locale>.yaml`) alone, or together with per-jurisdiction lists
 * (`wording/<locale>-<JURISDICTION>.yaml`) that apply in addition to it. Rules with a `scope` are
 * skipped: they apply only to UI messages under their key prefixes, which a plain text gate cannot
 * know. Throws when no list is given or the lists' locales differ.
 */
export function createListMatcher(
  list: WordingList,
  ...more: readonly WordingList[]
): WordingMatcher {
  const lists = [list, ...more];
  const other = lists.find((candidate) => candidate.locale !== list.locale);
  if (other !== undefined) {
    throw new Error(`wording: list ${other.locale} combined with ${list.locale}`);
  }
  return createMatcher(
    lists.flatMap((candidate) => candidate.rules.filter((rule) => rule.scope === undefined)),
    list.locale,
  );
}
