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
| `offer.yaml`         | Optional: what the product offers in its rated market, fact by fact, each dated and sourced (schema `offer/1`, see "Offer facts" below)                                                                                       |

A criterion that has not been assessed has `score: null` and `confidence: null`: it is shown as "not
rated", never as 0. The history of a product is the Git history of its directory; every changed
score also needs an entry in `changes/`.

No real products yet: the first wallet assessments arrive in P1-M8. The fictional products of the
concept paper's Appendix A live in `fixtures/` and never enter a release.

## Reasons

`reasons` explains a criterion per sub-criterion, keyed like `basis`: the sub-criterion ids, or
the criterion's own id when it has none, one entry for each.

| Field        | Holds                                                                                                                                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `headline`   | Optional: the fact in plain words, one line of at most 60 characters, for the product page's In short (PP-M3 of the platform). It names no assessor and passes the wording lint like `reason`                                                                  |
| `reason`     | Why the product sits at this step, in facts about it (at most 900 characters; `validate` warns above 400). For `null` the read that is missing, for `na` why it does not apply                                                                                 |
| `not_higher` | What the next anchor up needs that the product lacks: only below the top of the scale (at most 600 characters; warning above 90, the length the product page shows whole). Missing below the top is a warning until the desk's backfill is done, then an error |
| `evidence`   | The evidence ids the reason rests on; the criterion's `evidence` lists them too                                                                                                                                                                                |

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

| Where                       | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product.yaml` → `access`   | Per jurisdiction (ISO 3166-1 alpha-2): `status` (`available`, `excluded`, `unknown`), `basis` (`provider-terms`, `provider-help`, `provider-country-list`; there is no store basis), `evidence` (required unless `unknown`), `checked_on`, optional `side` (`buy`, `sell`; only with `available`) and `store_disagrees: true` (only with `excluded`). An absent jurisdiction is unknown. With `access`, `availability` must be exactly its `available` jurisdictions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `product.yaml` → `entities` | `contracting`: entries with `jurisdictions` (`[all]` or codes; a code overrides `all`), `role` (`terms` by default, `fiat-funds`, `app-publisher`, `service-provider`: an affiliate that provides single products under its own licence, with the `services` it provides, required with that role and refused with the others), `name`, `country`, optional `lei` (check digits verified) and `register` (`source` from `sources/`, `entry`), optional `licences` (each `regime` as a kebab id such as `mica`, `type` in words, `supervisor`, optional `services`, `register`, `since` as a partial date and `passported_to` without the entity's own country, and `evidence`; the same `regime`, `type` and `supervisor` twice is refused; PP-M3 of the platform; `regime` and `services` name ids of `licences/`, and an optional `subdivision`, ISO 3166-2 such as `US-TX`, limits a licence to one state of its regime's country; PP-M4), optional `register_checks` (registers searched without an entry for the entity: `register` from `sources/`, `checked_on` the full date of the search, not in the future, `result: no-entry`, optional `query` as text, and `evidence`; one per register, and never a register the entity has an entry in through its own `register` or a licence; the page says "No entry in … on …", never that the entity holds no licence; PP-M4), and `evidence`. Several entries may share a role and a jurisdiction where the terms name joint counterparties; the same entity twice for one role and jurisdiction is refused. Optional `infrastructure_provider` and `custodian`: one party or a list of parties, each a `product` id (an assessed product) or an `entity` (`name`, `country`, optional `lei`, `register`), with `evidence`; the same party twice is refused. Legal persons only. |
| `assessment.yaml` → `basis` | Per criterion, keyed by sub-criterion id (the criterion id for a criterion without sub-criteria): `status` (`found`, `not_found`, `needs_test`, `provider_states_none`, `not_applicable`; `not_applicable` exactly where the sub-score is `na`), `independent_sources` (sources independent of the provider), `checked_on`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `events.yaml`               | See "Events" below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tests/traffic.yaml`        | `app` (`platform`, `version`), `captured_on`, `phases` (`id`, `name`, optional `analytics`: `on`, `off`, `not-offered`, `evidence`, `hosts`). A host has `host` (a host name, never an IP address), `kind` (`maker`, `address_recipient`, `vendor`, `other`), `requests`, `bytes`, `vendor` (with `vendor` only) and `receives` (`address`, `xpub`; required for `address_recipient`). An empty `hosts` list means no connection was observed. Summaries only, never captures.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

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

### Measurements

Measurements live outside the product directories, under `measurements/<protocol>/`: a `protocol.yaml` and one
`<category>/<name>.yaml` per product. No raw capture ever enters the repository.

- **`protocol.yaml`:** `id`, `version`, `name`, `description` (what is measured, how, how often, the lag), optional
  `url`, `published_after_days` (the publication lag), and optionally `kind` (`series`, assumed when absent, or
  `snapshot`), `cadence` (`4h`, `daily`, `weekly`, `monthly`, `on_publication`; one value or a list, a bundle carries
  the list) and `order_sizes` (`[{ amount, currency }]`: every series `order` must be one of them). None of the three
  has a default, so an older protocol file parses unchanged.
- **The file:** `product_id`, `protocol`, `protocol_version`, and `series`, `snapshots` or both. A `snapshot`
  protocol needs `snapshots` (and may keep a summary series, such as `listed_assets`); a `series` protocol refuses
  them.
- **A series:** `metric`, `unit`, optional `pair`, `order`, `asset` (an asset symbol) and `basis` (`report`,
  `on-chain`), and closed `periods`.
  - The sampled metrics `slippage`, `half_spread`, `depth_1pct`, `quote_cost` need a `pair`; their periods are
    `{ start, end, median, p90, n, not_filled }`, with `median` and `p90` `null` exactly when no snapshot filled.
  - The reported metrics `volume_24h` (pair optional: absent is the venue's total), `reserves_value`,
    `liabilities_value`, `reserve_ratio` (unit `percent`) and `listed_assets` (unit `count`) have one reported figure
    per period, `{ start, end, value }`; a daily period has start = end. The three reserve metrics take no pair and
    need a `basis`; no other metric takes one.
  - Units: `bp`, `EUR`, `USD`, `percent`, `BTC`, `count` and `asset` (in units of the series' own `asset`, which is
    then required).
  - A series is identified by metric, pair, order, asset and basis: BTC and ETH reserves are two series.
  - Each new metric belongs to its protocol: `reported-volume` holds `volume_24h`, `reserves` the three reserve
    metrics, `asset-list` only `listed_assets`, and `web-security` no series.
- **Snapshots** (at most 12, the latest, sorted by `observed_on`, each date once): `observed_on` and the payload of
  the protocol. Any other protocol refuses snapshots.
  - `web-security` (`LEGAL_REVIEW(passive-scan)`: what any browser or DNS lookup sees, no probing, no login):
    `domain` (a host name) and `checks`, each optional (absent: unknown): `tls { version: '1.2' | '1.3',
certificate_valid }`, `hsts`, `csp`, `x_frame_options`, `referrer_policy`, `dnssec`, `spf` (`present`, `absent`,
    `unknown`), `dmarc { status, policy? }` (policy `none`, `quarantine`, `reject`, only when present), `cdn_waf {
status, vendor? }` (vendor only when present), `cookie_flags` (`secure`, `httponly`, `samesite`) and `blocklists {
status: listed | not-listed | unknown, lists_checked }`.
  - `asset-list`: `source` (`public-endpoint` or `provider-list`: the provider's own, never a third party's) and
    `assets`, sorted by unique `symbol`: `{ symbol, name?, pairs?, networks?: [{ network, withdrawable?,
withdrawal_fee?, unit? }] }`, a fee as a decimal string and always with its unit.

A release refuses a period whose end, or a snapshot whose `observed_on`, plus the lag is after its `generated_at`
date: no live value enters a bundle.

A bundle carries `access`, `entities` and `basis` inline in `library.products` and `library.assessments`, and the
files as `library.events`, `library.measurement_protocols`, `library.measurements` (series only),
`library.measurement_snapshots`, `library.traffic` and `library.offers`, each only when the release has some
(`docs/releasing.md`).

### Offer facts

`offer.yaml` (schema `offer/1`, PF-M1 of the platform) holds what a product offers in its rated market. It is not a
score input: the scoring core never reads it. Every section and fact is optional, and an absent one reads as unknown,
never as "no". The JSON Schema is `schemas/offer.schema.json`.

- **The file:** `product_id`, `schema: offer/1`, `as_of`, `market` (the assessment's `rated_for`; an offer needs an
  assessment), the sections `profile`, `breadth`, `payment_rails`, `products`, `fees`, `access`, `account_security`,
  `trust`, and `by_market`.
- **Every leaf fact** has `checked_on` and `evidence` (ids from the product's `evidence.yaml`; at least one unless the
  status is `not-found` or `unknown`). A status fact may carry `scope` (`market`, the default, `region` with a `region`
  of `EEA`, `EU` or an ISO code, or `global`) and, only with `unknown` or `not-found`, a `reason`
  (`needs-test-account`, `page-blocked`, `not-searched`, `not-public`).
- **Status words:** availability (`yes`, `no`, `not-found`, `unknown`) for products, account security, apps, the API,
  custodians, certifications, bug bounty, disclosures and pages; publication (`published`, `claimed`, `no`,
  `not-found`, `unknown`) for cold storage, protection fund, listing policy, pen test, financial statements and proof
  of reserves; all six for `insurance` and `account_guarantee`. `claim` (the provider's own words) is required with
  `claimed` and allowed only with `yes`, `published` and `claimed`.
- **Values:** `items`, a token `symbol`, amounts and trading-product counts only with `yes`, `published` or `claimed`;
  `value_pct` only with `published` or `claimed`. Money is `{ amount, currency }` (currency an ISO 4217 code or an
  asset symbol); an `amount` beside a `currency` always goes with it. `max_payout` is at least `min_payout`, in the
  same currency. A count (`spot_assets`, `spot_pairs`) is an integer or `null` with the provider's `claim`, with a
  `method` (`public-endpoint`, `provider-list`, `provider-claim`) and `market_filtered`; a third-party count is
  refused (ADR-199, ADR-200 of the platform). Fees are decimals as quoted strings where the provider gives them so
  (`fee: '0.0001'`).
- **No natural persons:** `firm`, `auditor`, `insurer`, `custodians[].name` and `platform` must not start with a
  personal title. Besides the shared desk-only and person keys, an offer refuses `searched` and `note` (the desk's
  search log and notes) and the keys `founder`, `founders`, `ceo`, `director`, `directors`, `executive`,
  `executives`, `team_members`, `people`, `employee`, `employees`, `contact`, `contacts`, by name.
- **PP-M3 of the platform:** every leaf fact may carry `detail`, a line of at most 80 characters shown under it
  ("30 assets, daily to monthly"; wording-linted); `profile.head_office` is `{ city, country }`; `breadth.test_assets`
  counts the desk's test assets in the market (`withdrawable`, `listed_not_withdrawable`, `not_listed` as symbols; at
  least one in all), a fact because the method carries no test list.
- **`by_market`:** keyed by an ISO code, `EEA` or `EU`, never the file's own market: any section, partially, for a
  market where the offer differs, or `offered` alone (`status: no` when there is no crypto offer there).
