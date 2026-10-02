// Test helper: the reference repository's own wording lists, parsed with the reference schema.
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { parseWordingList } from '@whatthechain/scoring/schemas';
import { createListMatcher } from './matcher.ts';
import type { WordingHit, WordingList, WordingLocale } from './types.ts';

/** Locales with a list in wording/ today. */
export const LIST_LOCALES = ['en', 'de', 'es'] as const satisfies readonly WordingLocale[];
export type ListLocale = (typeof LIST_LOCALES)[number];

function load(locale: ListLocale): WordingList {
  const url = new URL(`../../../wording/${locale}.yaml`, import.meta.url);
  return parseWordingList(parse(readFileSync(url, 'utf8')), `wording/${locale}.yaml`);
}

export const LISTS: Readonly<Record<ListLocale, WordingList>> = {
  en: load('en'),
  de: load('de'),
  es: load('es'),
};

const MATCHERS = {
  en: createListMatcher(LISTS.en),
  de: createListMatcher(LISTS.de),
  es: createListMatcher(LISTS.es),
};

export function findProhibited(text: string, locale: ListLocale): WordingHit[] {
  return MATCHERS[locale](text);
}

export function isClean(text: string, locale: ListLocale): boolean {
  return findProhibited(text, locale).length === 0;
}
