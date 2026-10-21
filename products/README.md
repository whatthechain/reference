# Products

Rated products, one directory per product: `products/<category>/<name>/`. The category must exist
in `categories/` and in the active method version; the product id is `<category>/<name>` in
kebab-case and is never renamed.

| File              | Holds                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `product.yaml`    | `id`, `category`, `name`, `retired` (default `false`), `availability` (ISO 3166-1 alpha-2 jurisdictions) and optional `links` (see below)     |
| `evidence.yaml`   | `product_id` and `items`: numbered facts (`ev-001`, …) with their `sources` (ids from `sources/`), `retrieved_on` date and optional `url`     |
| `assessment.yaml` | `product_id`, `method_version` and one entry per criterion: `score` (0–100), `confidence`, `rationale`, `evidence` ids, optional `sub_scores` |

A criterion that has not been assessed has `score: null` and `confidence: null`: it is shown as "not
rated", never as 0. The history of a product is the Git history of its directory; every changed
score also needs an entry in `changes/`.

No real products yet: the first wallet assessments arrive in P1-M8. The fictional products of the
concept paper's Appendix A live in `fixtures/` and never enter a release.

## Vendor links

`links` names where the maker sells or lists the product. It is a neutral fact, the same for every
rated product, and the platform links to it whether or not a partner programme exists:

| Field                      | Holds                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `official`                 | The product's page on the maker's site or official shop                                                                |
| `official_by_jurisdiction` | Optional country pages, keyed by ISO 3166-1 alpha-2 code (regional keys expanded); only where the product is available |
| `app_stores`               | Optional bare store ids: `ios` (the App Store digits), `android` (the Google Play package)                             |
| `checked_on`               | The day every URL was last opened and found to be the maker's page                                                     |

Every URL is https, with no query string, no fragment, no referral, invite or campaign path, and no
affiliate, shortener or attribution host (`LINK_HOST_DENYLIST` in `@whatthechain/scoring`). Store
ids are bare ids, never store URLs. Affiliate codes never enter this repository: they live in the
platform's commerce admin. The URLs come from the research desk's checked `links.yaml`.

Changes under `products/**` need two approvals from the rating committee (four-eyes rule, see
`docs/governance.md`).
