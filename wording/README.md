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

## Format

```yaml
locale: en # must match the file name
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
    note: >- # optional: why, and what is deliberately not flagged
      ...
```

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
