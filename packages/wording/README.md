# @whatthechain/wording

The matcher behind the WhatTheChain wording guide: it finds prohibited advice terms ("recommend",
"best choice", "suitable for you", "price target", …) in a text, per locale, and reports each hit
with its rule, its position in the original text and the permitted alternatives.

The same matcher runs at every gate of the wording guide: the pull request checks of this
repository, the platform's CMS publish gate, its UI string lint and its assistant output filter.
Anyone can run it on their own copy with the published lists.

- **Pure, no runtime dependencies.** No I/O, no Node built-ins, no locale data: it runs unchanged in
  a browser. A test enforces this.
- **Lists are data.** The package ships no lists. The lists are `wording/<locale>.yaml` in this
  repository (format and term syntax in [wording/README.md](../../wording/README.md)); parse them
  and pass them in.

## Usage

```ts
import { parse } from 'yaml';
import { parseWordingList } from '@whatthechain/scoring/schemas';
import { createListMatcher } from '@whatthechain/wording';

const list = parseWordingList(parse(await readFile('wording/en.yaml', 'utf8')), 'wording/en.yaml');
const match = createListMatcher(list); // throws when a term does not compile

match('We recommend a hardware wallet.');
// [{ ruleId: 'recommend', locale: 'en', start: 3, end: 12, match: 'recommend',
//    permitted: ['ranks under this weighting', 'rated by', 'according to the published methodology'] }]
```

`parseWordingList` validates the file against the reference schema (it needs `zod`); the matcher
accepts any object of the same shape.

## API

| Export                                 | What it does                                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `createListMatcher(list, ...more)`     | A matcher for parsed lists `{ locale, jurisdiction?, rules }` of one locale: a language list, optionally with per-jurisdiction lists. Skips rules with a `scope` (message-key prefixes; they apply to UI messages only). |
| `createMatcher(rules, locale)`         | A matcher for rules of one locale. A rule may carry `locale`; it must then equal `locale`.                                                                                                                               |
| `WordingMatcher`                       | `(text, context?) => WordingHit[]`: hits in text order (start, then end, then rule id by code units). With a `context`, rules whose `skipIn` contains it are skipped.                                                    |
| `WORDING_CONTEXTS`, `isWordingContext` | `blockquote`, `disputedNote`: the contexts a rule can skip with `skipIn`.                                                                                                                                                |
| `WordingHit`                           | `{ ruleId, locale, start, end, match, permitted }`; `start` and `end` are UTF-16 offsets into the original text, `match` is that slice.                                                                                  |
| `normalise(text, locale)`              | The folded text the terms run on, with a map back to the original.                                                                                                                                                       |
| `compileTerm`, `compileTerms`          | A term (or list of terms) as a regular expression over normalised text.                                                                                                                                                  |
| `WORDING_LOCALES`, `isWordingLocale`   | `en`, `de`, `es`: the locales of the wording list schema. Spanish normalises like English.                                                                                                                               |

Normalisation: case, Unicode NFKC, diacritics (German `ä ö ü ß` also as `ae oe ue ss`), apostrophes
and invisible characters dropped, and every run of whitespace, hyphens and dashes read as one space.
An `except` phrase suppresses a hit only when the hit lies entirely inside it.

## Tests

```sh
pnpm --filter @whatthechain/wording test   # Vitest with coverage (≥ 95 %)
```

The tests run the real `wording/en.yaml` and `wording/de.yaml` against sentences that must be flagged
and realistic copy that must stay clean, plus property tests (offsets map back to the original,
stability under case and whitespace changes).

## Licence

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0); full text in `LICENSE`.
