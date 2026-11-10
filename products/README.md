# Products

Rated products, one directory per product: `products/<category>/<name>/`. The category must exist
in `categories/` and in the active method version; the product id is `<category>/<name>` in
kebab-case and is never renamed.

| File                 | Holds                                                                                                                                                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product.yaml`       | `id`, `category`, `name`, `retired` (default `false`), `availability` (ISO 3166-1 alpha-2 jurisdictions) and optional `links` (see below)                                                                                     |
| `evidence.yaml`      | `product_id` and `items`: numbered facts (`ev-001`, …) with their `sources` (ids from `sources/`), `retrieved_on` date and optional `url`                                                                                     |
| `assessment.yaml`    | `product_id`, `method_version`, optional `rated_for` and `rated_offer`, and one entry per criterion: `score` (0–100), `confidence`, `reasons` or a `rationale` (see below), `evidence` ids, optional `sub_scores` and `basis` |
| `events.yaml`        | Optional: `product_id`, optional per-kind `coverage` and dated `events`, each with evidence ids (see below)                                                                                                                   |
| `tests/traffic.yaml` | Optional: `product_id`, the app, the capture date and per test phase the hosts contacted, by kind (see below)                                                                                                                 |

A criterion that has not been assessed has `score: null` and `confidence: null`: it is shown as "not
rated", never as 0. The history of a product is the Git history of its directory; every changed
score also needs an entry in `changes/`.

No real products yet: the first wallet assessments arrive in P1-M8. The fictional products of the
concept paper's Appendix A live in `fixtures/` and never enter a release.

## Reasons

`reasons` explains a criterion per sub-criterion, keyed like `basis`: the sub-criterion ids, or
the criterion's own id when it has none, one entry for each.

| Field        | Holds                                                                                                                                                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reason`     | Why the product sits at this step, in facts about it (at most 900 characters; `validate` warns above 400). For `null` the read that is missing, for `na` why it does not apply                                         |
| `not_higher` | What the next anchor up needs that the product lacks: only below the top of the scale (at most 600 characters; warning above 200). Missing below the top is a warning until the desk's backfill is done, then an error |
| `evidence`   | The evidence ids the reason rests on; the criterion's `evidence` lists them too                                                                                                                                        |

With `reasons`, the `rationale` is optional and holds only what applies to the criterion as a
whole. Neither names an assessor ("B applied 25"): they state the reconciled decision.
`rated_for` is the jurisdiction the assessment is rated for (rule 5), one of the product's
`availability` codes; it is absent for categories not rated per market (hardware wallets), and
when it is set no text starts with the "Rated for …" preamble it replaces.
`rated_offer` names the offer the assessment rates where a product has several (an on-ramp's
checkout and payment method, a broker's crypto product) and why that one, in at most 400
characters; when it is set no text starts with the "Rated offer: …" preamble it replaces.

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

## Research data beyond the ranking

Optional facts for the platform's research data views (RD-M1 of the platform). None of them is a score input: the
scoring core never reads them, and a product without them shows each view's empty state. Every fact cites evidence
ids from the product's `evidence.yaml`. Desk-only fields (`tier`, `reach`, `reach_*`, `desk_ceiling`, `gaps`) and
natural persons (`type: person`, a `person` or `individual` key) are refused by name (ADR-155 of the platform). The JSON Schemas are in `schemas/`.

| Where                       | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product.yaml` → `access`   | Per jurisdiction (ISO 3166-1 alpha-2): `status` (`available`, `excluded`, `unknown`), `basis` (`provider-terms`, `provider-help`, `provider-country-list`; there is no store basis), `evidence` (required unless `unknown`), `checked_on`, optional `side` (`buy`, `sell`; only with `available`) and `store_disagrees: true` (only with `excluded`). An absent jurisdiction is unknown. With `access`, `availability` must be exactly its `available` jurisdictions.                                                                                                                                                                                                                                                |
| `product.yaml` → `entities` | `contracting`: entries with `jurisdictions` (`[all]` or codes; a code overrides `all`), `role` (`terms` by default, `fiat-funds`, `app-publisher`), `name`, `country`, optional `lei` (check digits verified) and `register` (`source` from `sources/`, `entry`), and `evidence`. Several entries may share a role and a jurisdiction where the terms name joint counterparties; the same entity twice for one role and jurisdiction is refused. Optional `infrastructure_provider` and `custodian`: one party or a list of parties, each a `product` id (an assessed product) or an `entity` (`name`, `country`, optional `lei`, `register`), with `evidence`; the same party twice is refused. Legal persons only. |
| `assessment.yaml` → `basis` | Per criterion, keyed by sub-criterion id (the criterion id for a criterion without sub-criteria): `status` (`found`, `not_found`, `needs_test`, `provider_states_none`, `not_applicable`; `not_applicable` exactly where the sub-score is `na`), `independent_sources` (sources independent of the provider), `checked_on`.                                                                                                                                                                                                                                                                                                                                                                                          |
| `events.yaml`               | See "Events" below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `tests/traffic.yaml`        | `app` (`platform`, `version`), `captured_on`, `phases` (`id`, `name`, optional `analytics`: `on`, `off`, `not-offered`, `evidence`, `hosts`). A host has `host` (a host name, never an IP address), `kind` (`maker`, `address_recipient`, `vendor`, `other`), `requests`, `bytes`, `vendor` (with `vendor` only) and `receives` (`address`, `xpub`; required for `address_recipient`). An empty `hosts` list means no connection was observed. Summaries only, never captures.                                                                                                                                                                                                                                       |

### Events

`events.yaml` holds the dated incidents of one product. Supervisor warnings are not events; they arrive with the
register release stream.

- `coverage` (optional, at least one entry): `{ kinds, from, to }`, the event kinds searched over a period, `from` not
  after `to`, each kind in one entry only. With `coverage`, every event's kind must be covered and the first day of
  its `start`'s period must lie in that kind's period (`from` ≤ first possible day ≤ `to`). The last possible day is
  not tested against `to`: coverage ends on the search date, so `'2026-11'` searched to `2026-11-09` is inside, while
  `'2018'` is before `from: 2019-01-01` and `'2026-12'` is after `to: 2026-11-09`. A kind left out was never searched (shown as unknown); an empty
  `events` list then means "searched, nothing found". Without `coverage` (files written before it existed) any kind is
  allowed and the file makes no claim about what was searched.
- `start` and `end` are dates at the precision the source gives (ISO 8601 reduced precision): `'YYYY'`,
  `'YYYY-MM'` or `'YYYY-MM-DD'`. There is no precision field and no day is ever invented: a source that names only the
  month gives `'2021-05'`. Always quote `start` and `end` in YAML: an unquoted `2021` is a number and an unquoted
  `2021-05-14` is refused as well, both with "must be a quoted date ('2021', '2021-05' or '2021-05-14')". All other
  dates
  (`reported`, `disclosed`, `fixed`, coverage `from` and `to`) are full dates.
- `events`, sorted by `start`, then `id`, by plain string comparison, so a coarser date sorts first:
  `'2021'` < `'2021-05'` < `'2021-05-14'`; ids `evt-<slug>`, unique, never changed once released. Each has `kind`
  (`theft`, which includes loss; `data`, `suspension`, `restriction`, `outage`, `insolvency`, `enforcement`,
  `vulnerability`, `interface-compromise`), `start`, `summary`, `evidence` (at least one), and optionally:
  - `end` or `ongoing: true`, never both; neither means the end is not known. The last possible day of `end` must not
    be before the first possible day of `start` (`start: '2021-05-14'` with `end: '2021-05'` is valid,
    `end: '2021-04'` is not);
  - `amount` (integer ≥ 0, whole units) with `currency` (ISO 4217), always together; `amount_usd` (integer ≥ 0, as
    reported, allowed alone); `amount_basis` (`provider`, `authority`, `court`, `on-chain`, `tracker`, `press`),
    required as soon as either amount is given and only then. A `tracker` amount must cite evidence whose sources
    include a registered source with a stated licence (not a `TODO` marker). Nothing is ever converted;
  - `subject`: `platform`, `users`, `single-account` (never identifying the holder), `group`, `protocol`,
    `interface`, `device`, `app`, `partner` (a named custody, card or payments partner);
  - theft only: `compensation` (`full`, `partial`, `pledged`, `none`, `unknown`);
  - enforcement only: `action` (`conviction`, `guilty-plea`, `fine`, `settlement`, `licence-withdrawal`, `order`,
    `deferred-prosecution`, `prosecution`, `reprimand`) and `authority`, one `{ name, country }` (ISO 3166-1 alpha-2
    or `EU`) or a non-empty list of them, lead authority first; a bundle always carries the list;
  - vulnerability only: `reported` (when the maker learned of it), `disclosed` (the public advisory), `fixed` (not
    before `reported`; it may precede `disclosed`) or `unfixed: true` (never both), `severity` (`critical`, `high`,
    `medium`, `low`, as the advisory states it).
- No natural persons: there is no person field, and the keys `person`, `persons`, `individual`, `individuals` and
  `type: person` are refused by name. Only actions against the legal entity are recorded.

Measurement series live outside the product directories, under `measurements/<protocol>/`: a `protocol.yaml` (`id`,
`version`, `name`, `description`, optional `url`, `published_after_days`: the publication lag) and one
`<category>/<name>.yaml` per product (`product_id`, `protocol`, `protocol_version`, `series` of `metric`, `unit`,
`pair`, optional `order` and closed `periods` with `median`, `p90`, `n` and `not_filled`; `median` and `p90` are
`null` exactly when no snapshot filled). A release refuses a period whose end plus the lag is after its
`generated_at` date: no live value enters a bundle. Raw snapshots never enter the repository.

A bundle carries `access`, `entities` and `basis` inline in `library.products` and `library.assessments`, and the
files as `library.events`, `library.measurement_protocols`, `library.measurements` and `library.traffic`, each only
when the release has some (`docs/releasing.md`).
