import { normalise } from './normalise.ts';
import type { WordingLocale } from './types.ts';

const WORD_CHAR = '[\\p{L}\\p{N}]';
const WORD_CORE = /^[\p{L}\p{N}]+$/u;
// Spanish attaches unstressed object pronouns to imperatives, infinitives and gerunds ("cómprelo",
// "véndeselo", "recomendárnoslo"); the stress accent this adds is folded away by `normalise`.
const ES_ENCLITICS = '(?:me|te|se|nos|os|l[aeo]s?){0,2}';
// Shorter words ("ti", "te", "ya") are pronouns and particles, never verbs that take enclitics.
const ES_ENCLITIC_MIN = 4;

/**
 * Compiles one list term (README term syntax) to a regular-expression source that runs on
 * normalised text. Words are joined by an optional space, so a phrase also matches its compound
 * ("kauf signal" matches "kaufsignal"); `*` at a word's start or end allows a compound head or an
 * ending. German folded umlauts also match the bare vowel; a Spanish word of four or more letters
 * without a trailing `*` also matches with up to two enclitic pronouns attached.
 * Throws on a term that is empty or contains anything but letters, digits and `*`.
 */
export function compileTerm(term: string, locale: WordingLocale): string {
  const words = normalise(term, locale).text.split(' ').filter(Boolean);
  if (words.length === 0) throw new Error(`wording: empty term ${JSON.stringify(term)}`);
  const parts = words.map((word, index) => {
    const head = word.startsWith('*');
    const tail = word.length > 1 && word.endsWith('*');
    const core = word.slice(head ? 1 : 0, tail ? -1 : undefined);
    if (!WORD_CORE.test(core)) {
      throw new Error(
        `wording: invalid word ${JSON.stringify(word)} in term ${JSON.stringify(term)}`,
      );
    }
    // German text may drop the umlaut ("fur" for "für"): the folded "ue" also matches a bare "u".
    let letters = locale === 'de' ? core.replace(/([aou])e/g, '$1e?') : core;
    // Spanish: a whole word also matches with attached enclitic pronouns ("compra ahora" covers
    // "cómpralo ahora"); a word ending in `*` already allows any ending.
    if (locale === 'es' && !tail && core.length >= ES_ENCLITIC_MIN) letters += ES_ENCLITICS;
    // Whole-word boundaries only at the ends of the phrase, and only where no `*` is written.
    const lead = head ? `${WORD_CHAR}*` : index === 0 ? `(?<!${WORD_CHAR})` : '';
    const trail = tail ? `${WORD_CHAR}*` : index === words.length - 1 ? `(?!${WORD_CHAR})` : '';
    return `${lead}${letters}${trail}`;
  });
  return parts.join(' ?');
}

/** One global regular expression for a list of terms; longer terms win at the same position. */
export function compileTerms(terms: readonly string[], locale: WordingLocale): RegExp | null {
  if (terms.length === 0) return null;
  const sources = terms.map((term) => compileTerm(term, locale));
  sources.sort((a, b) => b.length - a.length);
  return new RegExp(sources.map((source) => `(?:${source})`).join('|'), 'gu');
}
