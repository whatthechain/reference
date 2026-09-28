# Products

Rated products, one directory per product: `products/<category>/<name>/`. The category must exist
in `categories/` and in the active method version; the product id is `<category>/<name>` in
kebab-case and is never renamed.

| File              | Holds                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `product.yaml`    | `id`, `category`, `name`, `retired` (default `false`) and `availability` (ISO 3166-1 alpha-2 jurisdictions)                                   |
| `evidence.yaml`   | `product_id` and `items`: numbered facts (`ev-001`, …) with their `sources` (ids from `sources/`), `retrieved_on` date and optional `url`     |
| `assessment.yaml` | `product_id`, `method_version` and one entry per criterion: `score` (0–100), `confidence`, `rationale`, `evidence` ids, optional `sub_scores` |

A criterion that has not been assessed has `score: null` and `confidence: null`: it is shown as "not
rated", never as 0. The history of a product is the Git history of its directory; every changed
score also needs an entry in `changes/`.

No real products yet: the first wallet assessments arrive in P1-M8. The fictional products of the
concept paper's Appendix A live in `fixtures/` and never enter a release.

Changes under `products/**` need two approvals from the rating committee (four-eyes rule, see
`docs/governance.md`).
