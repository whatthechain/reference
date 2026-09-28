# WhatTheChain – Reference

The public reference layer of WhatTheChain: the methodology, criteria catalogues, product evidence and ratings, glossary registry, source register, incidents, committee minutes, conflict register snapshots, and the `@whatthechain/scoring` package.

Anyone can check a published rating: the release bundles are signed, and the platform recomputes every score from this repository before it shows it.

> Status: bootstrap (P0-M1). Content, schemas and the scoring package arrive in P1-M1/P1-M2.

## Layout (planned)

```
method/ categories/ products/ glossary/ sources/ incidents/ matrix/
committee/ wording/ registers/ schemas/
packages/scoring/   @whatthechain/scoring (zero deps, integer math)
tools/              validate, lint-wording, score, diff, bundle, sign
tools/py-check/     independent Python re-implementation of scoring
```

## Licence

- Data: Creative Commons, `TODO(to be provided by the client)`: CC BY or CC BY-SA (concept Q5).
- Code: Apache-2.0 by default until decided (`TODO(to be provided by the client)`).
