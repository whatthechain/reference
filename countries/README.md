# Countries

The country comparison (ADR-187 and ADR-193 of the platform): sourced, dated facts per tax jurisdiction.
**Facts only.** No row is scored, ranked or weighted, and no row appears in `products/`. Anchors, weights and
presets are the rating committee's and come with the second release.

| File                 | Holds                                                                                                                                                                                                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalogue.yaml`     | The facts catalogue: criteria and sub-criteria with `name`, `description`, `kind` (`scored-candidate`, `orientation`, `fact-only`), `speed` (`full`, `bulk`), optional `dated`, `scope` (axes in nesting order), `route_keys`, `parts` and `fields`. No anchors, weights or direction. |
| `<cc>/row.yaml`      | `id` (`countries/<ISO 3166-1 alpha-2 in lower case>`), `name`, `retired`                                                                                                                                                                                                               |
| `<cc>/facts.yaml`    | `product_id`, `profile` (official names, ISO code, currency, languages, authorities, sub-national levels, evidence) and `criteria.<criterion>.<sub-criterion>`: one fact, or `parts` with one fact per part                                                                            |
| `<cc>/evidence.yaml` | The row's evidence items; they may carry `article`, `original_title`, `language` and `translation` (`desk`, `official`, `none`)                                                                                                                                                        |
| `<cc>/events.yaml`   | Optional: dated events with the country kinds and the `coverage` searched per kind                                                                                                                                                                                                     |

A fact has `status` (`found`, `none_in_law`, `not_found`, `not_applicable`), `summary`, `value` (plain data, keyed by
its `scope` axes where it has one), `details` (further components not keyed by the scope: fees, processing times, a note on reading the value), dates (`in_force_from` and `applies_from`, each a date, a year or month where the day is not known, or a map per component; `in_force_not_later_than`, a full date; `data_year`, one year or one per component),
`pending` changes with their stage, an optional `subnational` note, `evidence`, `shared_from` (shared-record facts
inlined at export), `independent_sources` and `checked_on`.

A sub-criterion without parts may declare `fields`: typed values the platform decides on without reading prose (the
comparison's filters). Each found or none-in-law fact of it carries them in `details`: `boolean` (true or false) or
`languages` (a non-empty list of `{ code, regional? }`, ISO 639 codes, each once). The six rows of batch 1 declare
`state-society.conscription` `compulsory_service_in_force` (a statute in force calls people up in peacetime; a duty
to register only is false) and `living.languages` `authority_languages` (spoken and written languages a person may use
with authorities; sign languages stay in the value).

Rules (release check, the bundle schema and `tools/py-check/check.py`): every sub-criterion of the catalogue is
recorded, with its declared parts; scope keys belong to their axis; a found fact of a `dated` sub-criterion has an
in-force date, and a found bulk value has `data_year`; `found` and `none_in_law` cite evidence; `not_found` has no value
and counts 0 sources; `independent_sources` is never more than the distinct source entries cited (across the parts for a
fact in parts); every evidence id and source exists; search logs, gaps, tiers and desk markers never enter the tree.
Country event kinds: `rule-change`, `restriction`, `capital-control`, `freeze`, `currency`, `bank-failure`,
`expropriation`, `default`, `listing`, `state-control`, `state-rescue`; subjects `residents`, `depositors`, `holders`,
`providers`, `currency`, `state`.

The rows come from the research desk's export, reviewed under the four-eyes rule like every change here.
Fictional examples: `fixtures/countries/`.
