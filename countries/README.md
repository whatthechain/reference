# Countries

The country comparison (ADR-187 and ADR-193 of the platform): sourced, dated facts per tax jurisdiction.
**Facts only.** No row is scored, ranked or weighted, and no row appears in `products/`. Anchors, weights and
presets are the rating committee's and come with the second release.

| File                 | Holds                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalogue.yaml`     | The facts catalogue: criteria and sub-criteria with `name`, `description`, `kind` (`scored-candidate`, `orientation`, `fact-only`), `speed` (`full`, `bulk`), optional `dated`, `scope` (axes in nesting order), `route_keys`, `parts`, `researched_rows` and `fields`; `shared_records` declares the shared records' facts. No anchors, weights or direction. |
| `<cc>/row.yaml`      | `id` (`countries/<ISO 3166-1 alpha-2 in lower case>`), `name`, `retired`, `depth` (`researched`, the default, or `bulk`)                                                                                                                                                                                                                                       |
| `<cc>/facts.yaml`    | `product_id`, `profile` (official names, ISO code, currency, languages, authorities, sub-national levels, evidence) and `criteria.<criterion>.<sub-criterion>`: one fact, or `parts` with one fact per part                                                                                                                                                    |
| `<cc>/evidence.yaml` | The row's evidence items; they may carry `article`, `original_title`, `language` and `translation` (`desk`, `official`, `none`)                                                                                                                                                                                                                                |
| `<cc>/events.yaml`   | Optional: dated events with the country kinds and the `coverage` searched per kind                                                                                                                                                                                                                                                                             |

A fact has `status` (`found`, `none_in_law`, `not_found`, `not_applicable`, `not_read`), `summary`, `reason` (with
`not_applicable`, why it does not apply; with `not_read`, what was not read and why), `value` (plain data, keyed by
its `scope` axes where it has one), `details` (further components not keyed by the scope: fees, processing times, a note on reading the value), dates (`in_force_from` and `applies_from`, each a date, a year or month where the day is not known, or a map per component; `in_force_not_later_than`, a full date; `data_year`, one year or one per component),
`pending` changes with their stage, an optional `subnational` note, `evidence`, `shared_from` (shared-record facts
inlined at export), `independent_sources` and `checked_on`.

A sub-criterion without parts may declare `fields`: typed values the platform decides on without reading prose (the
comparison's filters). Each found or none-in-law fact of it carries them in `details`: `boolean` (true or false) or
`languages` (a non-empty list of `{ code, regional? }`, ISO 639 codes, each once). The six rows of batch 1 declare
`state-society.conscription` `compulsory_service_in_force` (a statute in force calls people up in peacetime; a duty
to register only is false) and `living.languages` `authority_languages` (spoken and written languages a person may use
with authorities; sign languages stay in the value).

**Charts.** A sub-criterion may declare `chart`: the form its chart takes (`strip`, `count`, `history`, `recorded`,
`rule`, `stage`, `tally` or `none`), the `field` it draws first, its `question` (the chart's title, in plain words),
further fields (`more`) and, for a sub-criterion in parts, the `part` whose fields it shows. Chart fields are typed:

- `number`: `{ value, period, coverage }`, where `coverage` is `national`, `federal-only` or `range` (`low` and `high`,
  no `value`). It declares a `unit` token and `unit_words`, the unit as a reader says it.
- `category`: one code of the declared ordered `answers`. `none_in_law` names the code a none-in-law fact takes.
- `amount`: `{ amount, currency, per }`, in the source's currency, never converted.
- A `number` or `amount` field may declare `ends: [{ code, label, end: low | high }]`; its value may then be
  `{ end: <declared code>, period, coverage }` instead of a value (an answer of "none" drawn at the scale's end).
- `series`: `{ series: { year: number } }`, at most ten years.
- `steps`: rising `{ from, rate | rate_from/rate_to | label }`, in `months`, `years`, a `currency` or a `date`.

**Comparability** (data model of 2026-12-09, rules R1 to R7). A chart other than `none` may state its `basis` (one
sentence printed under it: whose case, which date, what it covers); it is required with `order`, `per`, `universe` or
`part: current`. `order: scale` orders the drawn category's answers as one scale: an answer may carry `end: low` or
`end: high`, at most one of each, the low end first and the high end last. `part: current` (on a sub-criterion without
fixed parts) compares the part whose window holds today, the rows naming their parts `acquired-before-<date>` and
`acquired-from-<date>`. `per: population` (strips and tallies of a `count` or `entries` number) compares per million
people; `universe` (`eu-register`, `national`) names the register kind a count comes from. Typed values that are maps
may carry `definition` (the code of an alternative definition) and `register` (the register counted). Units include
`lcu-per-usd`. A `bulk`-depth row records the bulk sub-criteria only, all of them, and has no events file. A
sub-criterion with `researched_rows` (row ids) is recorded by the rows it lists and by no other row, while it is
researched row by row; the other rows read "not yet researched" for it, and the key goes once every row records it.

**Shared records.** `shared/<record>/facts.yaml` (`eu`) holds `record`, `facts` by id and the `evidence` they cite;
rows cite a fact as `eu/<id>` in `shared_from`. The catalogue's `shared_records` declares each fact's fields, which may
also be `table` (`columns`; value `{ rows, period }`, every column in each row, `null` where the source holds nothing)
and `list` (`items`; value `{ items, period }`); these two types are allowed in shared records only.

A fact carries its chart values in `fields`, never required: a value its summary does not state stays untyped. A
pending item may carry proposed values in `fields`, a bare number for a proposed number. A boolean filter field can
also draw a count row, with `labels` for its two values.

A criterion with `values: platform` holds figures the platform fetches itself. They never travel in a release, and
rows record no fact for it (the criterion `economy`).

Evidence items may name the dataset `series` a value was read from, for the chart's source line.

Rules (release check, the bundle schema and `tools/py-check/check.py`): every sub-criterion of the catalogue is
recorded, with its declared parts; scope keys belong to their axis; a found fact of a `dated` sub-criterion has an
in-force date, and a found bulk value has `data_year`; `found` and `none_in_law` cite evidence; `not_found` has no value
and counts 0 sources; `not_read` (the source that states the fact could not be read, and the release carries the row
rather than holding it back) needs a `reason`, may keep what was read in `value`, `details` and `evidence`, and never
has typed `fields`; it says nothing about whether the rule or figure exists; `independent_sources` is never more than the distinct source entries cited (across the parts for a
fact in parts); every evidence id and source exists; search logs, gaps, tiers and desk markers never enter the tree.
Country event kinds: `rule-change`, `restriction`, `capital-control`, `freeze`, `currency`, `bank-failure`,
`expropriation`, `default`, `listing`, `state-control`, `state-rescue`; subjects `residents`, `depositors`, `holders`,
`providers`, `currency`, `state`.

The rows come from the research desk's export, reviewed under the four-eyes rule like every change here.
Fictional examples: `fixtures/countries/`.
