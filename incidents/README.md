# Sovereignty incidents

Sourced, dated events in which money was frozen, devalued, restricted, abolished or lost (concept
paper §11), one file per incident: `incidents/<id>.yaml`.

- **Id:** `inc-<year>-<country>-<slug>`, for example `inc-2013-cy-bail-in`. The year is the year of
  `date`; the country is one of the `jurisdictions` in lower case, or `xx` when there is none or
  several. Ids are never renamed.
- **Fields:** `title`, `date`, `end_date` (null while ongoing), `jurisdictions`, `kinds` (freeze,
  devaluation, restriction, abolition, loss), `summary` (what happened), `affected` (who was
  affected), `money_affected` and `money_not_affected` (forms of money, using the ids of the "Money
  in everyday life" matrix, for example `cash` and `bank-deposits`), and `sources` (at least one id
  from `sources/`).

Each entry states facts with sources, including which forms of money were not affected. No entries
yet: the database is seeded in a later milestone.
