# Licences

The display names of licence regimes and of the services a licence covers, in English, German and Spanish. A product file records each licence a contracting entity holds (`entities.contracting[].licences`, `licenceSchema` in `packages/scoring/src/schemas/research.ts`) with a `regime` and its `services` as kebab ids. This catalogue gives those ids the words a reader sees.

| File            | Holds                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `regimes.yaml`  | One entry per regime: `id`, `jurisdiction` (ISO 3166 code, `EU`, or a subdivision such as `US-NY`), `kind`, optional `from` and `until`, `label` and `short_label` per language, `translation` per language, `source`, optional `label_sources`, and `state`. A comment above each entry quotes the regulator's own term. The supervising authority is not part of the catalogue: each licence carries it. |
| `services.yaml` | One entry per regulated activity a licence can cover: `id`, `regime` (`mica` for the ten crypto-asset services of Art. 3(1)(16) MiCA, `other` for the service types of other regimes), the MiCA article, `label` and `short_label` per language, `translation`, the sources, and `state`.                                                                                                                  |

## How the ids map

- `licences[].regime` names an `id` of `regimes.yaml` (for example `mica` for an authorisation under Art. 59 and 63 MiCA, `gb-fca-cryptoasset-registration` for an FCA registration under the Money Laundering Regulations).
- `licences[].services` names `id`s of `services.yaml`. A MiCA licence lists the MiCA services it covers (`custody-and-administration`, `exchange-for-funds`, `transfer-services`, …); a licence under another regime lists the service types of `regime: other` (`custody`, `exchange`, `transfer`, `money-transmission`, …).
- The `services` of a contracting entity with the role `service-provider` name the brand's products the affiliate provides (`lending`, `margin`), not regulated activities, and are not checked against this catalogue.
- The licence's own `type` and `supervisor` stay in the product file, on the licence. A reader sees `label` (or `short_label` where space is short) in their language, and the licence's `type` only where the regime has no approved label.

## Kind and period

The platform defines the schema of these fields in milestone PP-M4; the desk fills them in.

- `kind` says what holding the regime means, so the page can word its chip, tile and table by it. The desk decides it from the law's or the regulator's own term, quoted in the comment above the entry:
  - `authorisation`: a licence or authorisation to provide the regulated activity (MiCA, the EU firm types, BitLicense, a state money transmitter licence, VARA, SFC, MAS, FINMA, KWG crypto custody, …);
  - `registration`: a registration with, or notification to, the authority (FCA registration under the Money Laundering Regulations, AUSTRAC, FinCEN, FINTRAC, KoFIU, FSA Japan, FIU-IND, CIMA registration, PSAN, …). The MiCA Art. 60 route (`mica-art60-notification`) is a `registration`: the entity notifies its authority on the strength of its existing authorisation and gets no MiCA authorisation of its own. Membership of a Swiss self-regulatory organisation (`ch-sro-membership`) is a `registration` too;
  - `register-entry`: an entry or listing that authorises nothing (`pl-virtual-currency-register`, `tr-spk-crypto-asset-service-provider`, `ru-cbr-digital-currency-exchange-register`).
- `from` and `until` give the regime's own period, both days inclusive, as `YYYY-MM-DD` (a year alone where the official source states only the year, as for `sg-mas-dpt-licence`). They are filled only from an official source (the law's in-force date, the regulator's own page, or a source in `sources/` that states it), named in the comment above the entry; without one the field is left out. A regime without `until` has no sourced end; every regime the desk knows to have ended has one. A licence whose `since` falls outside its regime's period is worth a second look, not proof of an error.

## Labels

- MiCA labels are the words of the official English, German and Spanish texts of Regulation (EU) 2023/1114 on EUR-Lex, cited per language (`src-eu-reg-2023-1114`, `src-eu-reg-2023-1114-de`, `src-eu-reg-2023-1114-es`).
- Other regimes' labels are written from the regulator's own term for the licence or registration, quoted in the comment above the entry. `translation: official` marks a label in the regulator's or the law's own words; `translation: desk` a faithful translation by the research desk.
- Short labels are the desk's, for chips and table cells.
- Some regimes record a register entry or a listing, not an authorisation: the Polish Register of Virtual Currency Activities, whose entry authorises no business, the temporary list of operating crypto-asset service providers of Türkiye's SPK, and the Bank of Russia's register of organisations exchanging digital currencies. Their `kind` is `register-entry`, and their labels say "entry" or "listing" and never "licence" or "authorisation".
- A regime that changed its legal basis has one id per version, with its period in `from` and `until`, for example `de-kwg-crypto-custody` (until 29 December 2024) and `de-kwg-qualified-crypto-custody` (since 30 December 2024), `au-austrac-dce-registration` (3 April 2018 to 30 March 2026) and `au-austrac-vasp-registration` (since 31 March 2026), and `ky-cima-vasp-registration` beside `ky-cima-vasp-licence` (since 1 April 2025).
- `us-money-transmitter-licence` is one regime for every state's licence. The state comes from the licence's subdivision field once the schema has it (`US-<state>`, as `US-NY`).
- English labels use British spelling ("licence", "authorisation"); proper names keep the regulator's spelling ("BitLicense", "VASP Licence"). The reference has no en-US labels, and the platform shows these labels unchanged in en-US (decided 16 December 2026 for PP-M4): the MiCA label quotes the regulation's official English text and names like "VASP Licence" are the regulator's own, so respelling them would misquote both. The platform's own words stay in American spelling.
- Every label passes the wording check (`@whatthechain/wording`) like any other public string.

## Review

Each entry has a `state`: `draft` when the desk writes or changes it, `approved` once the founder has reviewed its labels in all three languages. The founder approved every entry on 16 December 2026. The platform shows only approved labels; a changed label goes back to `draft`. Approval covers the labels: adding or filling a data field (`kind`, `from`, `until`) does not reset it, so the entries stayed `approved` when the desk added those fields on 16 December 2026.

## Checks

The schemas are `licences.ts` in `@whatthechain/scoring` (`schemas/licence-regimes.schema.json`, `schemas/licence-services.schema.json`). `validate` refuses:

- a missing language in `label`, `short_label` or `translation`, an unknown `kind`, a duplicate id, `from` after `until`, and a `source` or `label_sources` entry that is not in `sources/`;
- one file of the two without the other;
- a licence whose `regime` or any of whose `services` is not in the catalogue, a MiCA licence (`mica`, `mica-…`) listing a service of `regime: other`, and any other licence listing a MiCA service;
- a `subdivision` on a licence whose regime is not of one country (`EU`, or already a subdivision such as `AE-DU`), or one outside that country.

It warns when a licence's `since` falls outside its regime's `from` and `until`. Every label passes the wording check under its own language's list. A release carries both files in `library.licences`, and `py-check` repeats the error checks on the bundle.
