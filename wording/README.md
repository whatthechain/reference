# Wording lists

The wording guide (concept paper §15) draws the advice boundary with words. These lists name the
prohibited terms per language and the permitted alternatives. All five gates use them (architecture,
Appendix C): reference CI, the CMS publish gate, the UI string lint, the assistant output filter, and
licence and embed texts. Scoped rules apply at the UI string lint only (see "Scoped rules").

Every list is marked `LEGAL_REVIEW(wording-<locale>)`: counsel reviews each rule, term and exception
per jurisdiction before launch and after each change.

## Files

- `en.yaml`: English
- `de.yaml`: German
- `es.yaml`: Spanish (P3-M5), a draft for native and counsel review; served only once the readiness
  gate approves the locale
- `en-GB.yaml`: United Kingdom, in addition to `en.yaml` (see "Per-jurisdiction lists"); empty until
  the UK legal research fills it with the FCA financial-promotion rules, `LEGAL_REVIEW(locale-uk)`
- `en-US.yaml`: United States, in addition to `en.yaml`; empty until counsel scopes the US rules
  (deposit-insurance claims, implied regulator approval: a commented draft in the file),
  `LEGAL_REVIEW(wording-en-US)`

## Format

```yaml
locale: en # must match the file name
jurisdiction: GB # only in a per-jurisdiction list: the file is then en-GB.yaml
rules:
  - id: recommend # kebab-case; the same concept keeps the same id in every language
    terms: # prohibited terms and phrases (at least one)
      - recommend*
    except: # optional: phrases that contain a term but are allowed as a whole
      - FATF recommendation*
    permitted: # suggested alternatives, shown to editors and in lint messages
      - ranks under this weighting
    scope: # optional: message-key prefixes; the rule then applies to those UI messages only
      - Academy
    skipIn: # optional: content-model contexts in which the rule does not apply
      - blockquote
      - disputedNote
    note: >- # optional: why, and what is deliberately not flagged
      ...
```

A language list needs at least one rule; a per-jurisdiction list may be empty.

### Per-jurisdiction lists

`<locale>-<JURISDICTION>.yaml` (platform ADR-140) carries `locale` and a `jurisdiction` (ISO 3166-1
alpha-2, `GB`) and applies **in addition to** the language list `<locale>.yaml`, which must exist.
It holds the rules one jurisdiction adds, such as the UK financial-promotion rules.

- Content with a jurisdiction gets that jurisdiction's list. Content without one gets the lists of
  every jurisdiction of its language: English text is read in the UK too. The wording CI of this
  repository lints the reference content (which has no jurisdiction) with the language list and
  every `<locale>-*.yaml` list of that language.
- The platform's UI string lint applies the lists of every locale of a language to the base
  message file (`en.json`), and a locale's own list to its sparse file (`en-GB.json`).

### Contexts (`skipIn`)

A rule with `skipIn` (platform ADR-140) does not apply to text inside the named content-model
contexts:

- `blockquote`: a quotation, with its attribution.
- `disputedNote`: the attributed "disputed" note.

A gate that knows the context of a text segment passes it to the matcher; the CMS publish gate does
for those two nodes, and this repository's CI does for Markdown blockquote lines (`> …`). UI
strings, assistant output, licence and embed texts have no context, so every rule applies to them.

### What this repository's CI lints

`pnpm wording` (`tools/review/src/wording.ts`, `FIELD_RULES`) lints the human-readable fields of
the reference content: the criterion, sub-criterion and anchor names and descriptions of
`method/versions/*.yaml`, the criterion translations (`translations/de.yaml`, `translations/es.yaml`,
each under its own language's list), `method/**/*.md`, the `name` and `description` of
`categories/*.yaml`, `criteria.*.rationale` and `criteria.*.reasons.*.{reason,not_higher}` of
`products/*/*/assessment.yaml`,
`items.*.statement` of `products/*/*/evidence.yaml`, `changes.*.reason` of `changes/*.yaml` and the
whole of `committee/**/*.md`. Ids, source titles, URLs and `fixtures/` are not linted.

Two kinds of text are not WhatTheChain's words and are never a hit. The exceptions live in the tool,
not in the lists, so the lists (which the platform hashes into its own lint) stay as reviewed:

- **Names of rated products**, in every linted field: the `name` of every
  `products/<category>/<id>/product.yaml` (the product schema has no brand or alias field).
  Matching normalises like the matcher (case, accents, apostrophes, hyphens and spaces between the
  words), so "Best Wallet" also covers "BEST WALLET", "Best-Wallet", "bestwallet" and the
  possessive "Best Wallet's". A name of several words written without a space may carry any ending
  ("bestwallettoken"). Domains are covered through the name: a full stop ends a word, so
  "bestwallet.com" and "help.bestwallet.com" hold the name "bestwallet" and the rest is no term. A
  generic plural or longer word ("best wallets", without an apostrophe) is not the name and is still
  a hit; a generic "best wallet" in the singular cannot be told from the name and passes.
- **Verbatim quotes in evidence statements**, in `items.*.statement` of
  `products/*/*/evidence.yaml` only: text inside "…", “…”, '…' or ‘…’ (YAML escapes such as `\"`
  and `''` resolved) is the provider's words. A straight or single mark opens a quote only after a
  non-word character and before a non-space, and closes it only after a non-space and before a
  non-word character, so the apostrophes of "it's" and "Ledger's" never start one; a mark without
  its closing mark quotes nothing. A hit outside the quotes of the same statement is still reported.
  Rationales, method files, minutes and changes are linted in full, quotes included: there the
  words are WhatTheChain's, and a quotation belongs in a Markdown blockquote with attribution.

`LEGAL_REVIEW(wording-exceptions)`: counsel reviews that quoted provider text in evidence statements
and the names of rated products are exempt from the wording lint.

### The verdict rule

`verdict` names words that pass judgement on a party: "scam", "fraud", "rigged" ("Betrüger",
"Abzocke", "abgekartet"; "estafa", "fraude", "amañado"). A verdict about a named party is a
statement of fact or opinion that the editorial line avoids (defamation risk; in German law
Äußerungsrecht): it has to be proven. Quote it in a blockquote with attribution, or describe the
facts (convictions, charges, a regulator's findings). The terms are whole words with narrow
exceptions, so a victim's own words ("I think I have been scammed", "ich wurde betrogen", "he
sufrido una estafa"), "fraudulent payments" and the German "betrug" (amounted to) stay clean, and
convictions and charges can be stated ("convicted of fraud", "wegen Betrugs verurteilt").

### Scoped rules

A rule with `scope` (platform ADR-134) applies only to the platform's UI messages whose key path
starts with one of the prefixes. A prefix is one or more key segments joined by dots and matches
whole segments: `Academy` covers `Academy` and `Academy.hero.title`, not `AcademyNews`;
`account.academy` covers `account.academy.overview`. A `*` at the end of the last segment covers
every segment that starts with it: `Mail.exam*` covers `Mail.examSignIn.subject` and
`Mail.examCredential.body`.

Every other gate skips scoped rules: the CI of this repository, the CMS publish gate, the assistant
filter, licence and embed texts, and string literals in the platform's components. Use a scope for
words that are wrong only in a narrow context (calling an exam credential a "token"), and that
course titles or lessons legitimately use when they teach the topic.

### Term syntax

Matching runs on normalised text, so a term is written once and covers the variants:

| Written in the term                  | Matches in the text                                                                       |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| any letter case                      | any letter case                                                                           |
| accents and umlauts                  | with or without them; German `ä ö ü ß` also as `ae oe ue ss`                              |
| Spanish `á é í ó ú ü ñ`              | with or without the accent or tilde (`ñ` also as `n`)                                     |
| an apostrophe (`don't`, `editor's`)  | with, without, or with a typographic apostrophe                                           |
| a space or hyphen between words      | a space, any hyphen or dash, a line break, or nothing (`Kauf-Signal` covers "Kaufsignal") |
| `word*`                              | the word with any ending (`recommend*` covers "recommended", "recommendations")           |
| `*word`                              | the word at the end of a compound (`*empfehl*` covers "Kaufempfehlung")                   |
| no `*`                               | whole words only (`riskless` does not match inside a longer word)                         |
| a Spanish word of 4+ letters, no `*` | also with up to two enclitic pronouns (`compra ahora` covers "cómpralo ahora")            |

Words are sequences of letters and digits. A hit is reported with its rule id, its position in the
original text and the permitted alternatives.

An `except` phrase suppresses a hit only when the hit lies entirely inside the exception, so "we
recommend the FATF recommendations" still reports "recommend".

## Principles

- **Precision first.** A term only goes in when its plain reading in our copy is advice, a
  suitability claim, a call to transact, a price call or a promise. Single words with legitimate
  factual uses ("best", "should", "forecast", "signal", "guaranteed", "Anlageberatung") are
  covered through the phrases that make them advice, never alone.
- **Negation is not an escape.** "We do not recommend" is still flagged: rephrase with what the
  methodology measures.
- **Disclaimers stay clean.** "WhatTheChain does not give investment, legal or tax advice" and
  "No price signals" pass.

## Changing a list

1. Edit the YAML here and describe the reason in the pull request.
2. In the platform repository, run `pnpm wording:sync` to regenerate
   `packages/wording/src/lists/<locale>.ts`; `pnpm wording:check` fails while the generated files
   are stale.
3. Add a test sentence for every new term (a hit) and for every false positive it must not produce
   (clean) to `packages/wording/src/matcher.test.ts`.
