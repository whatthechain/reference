import type { WordingLocale } from './types.ts';

/**
 * Text folded for matching, with a map back to the original. `text[i]` came from
 * `original.slice(starts[i], ends[i])`.
 */
export interface NormalisedText {
  text: string;
  starts: number[];
  ends: number[];
}

// One base code point with its combining marks, or a run of marks without a base.
const SEGMENT = /\P{M}\p{M}*|\p{M}+/gsu;
const MARKS = /\p{M}/gu;
// Invisible or orthographic characters that never separate words: soft hyphen, zero-width
// characters, word joiner, BOM and apostrophes (so "don't", "don’t" and "dont" match alike).
const DROPPED = /^[\u00AD\u200B-\u200D\u2060\uFEFF'\u2018\u2019\u02BC\u0060\u00B4\u2032]/u;
// Whitespace (incl. no-break and line separators) and every hyphen and dash.
const SEPARATOR = /^[\s\p{Pd}]/u;

function fold(segment: string, locale: WordingLocale): string {
  let folded = segment.normalize('NFKC').toLowerCase();
  if (locale === 'de') {
    folded = folded
      .replaceAll('ä', 'ae')
      .replaceAll('ö', 'oe')
      .replaceAll('ü', 'ue')
      .replaceAll('ß', 'ss');
  }
  return folded.normalize('NFD').replace(MARKS, '');
}

/**
 * Case folding, Unicode NFKC, diacritics (DE: ä/ö/ü/ß as ae/oe/ue/ss), dropped apostrophes and
 * invisible characters, and every run of whitespace, hyphens and dashes as one space.
 */
export function normalise(original: string, locale: WordingLocale): NormalisedText {
  let text = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (const segment of original.matchAll(SEGMENT)) {
    const start = segment.index;
    const end = start + segment[0].length;
    if (DROPPED.test(segment[0])) continue;
    if (SEPARATOR.test(segment[0])) {
      if (text.endsWith(' ')) {
        ends[ends.length - 1] = end;
      } else {
        text += ' ';
        starts.push(start);
        ends.push(end);
      }
      continue;
    }
    const folded = fold(segment[0], locale);
    // One entry per UTF-16 unit, as regular-expression indices count them.
    starts.push(...Array<number>(folded.length).fill(start));
    ends.push(...Array<number>(folded.length).fill(end));
    text += folded;
  }
  return { text, starts, ends };
}
