<!-- LEGAL_REVIEW(method-v1): draft entries, pending committee approval. -->

# Method changelog

Every method version, with the reasoning behind it. Published version files in `versions/` are
never edited; a change is a new version.

## 1.0.0 (draft, pending committee approval)

First method version. Categories: `hardware-wallets` and `mobile-wallets`.

**Criteria.** Eight criteria from the wallet column of the concept paper's criteria catalogue
(§8.1): security, control, cost, regulatory, privacy, usability, recovery and compatibility. The six
common criteria keep the same ids in every future catalogue, so a reader who has learned one
category can read the next; recovery and compatibility are the wallet-specific criteria. Hardware
and mobile wallets share the criterion ids and differ in the description of evidence (for example,
a secure element on a device against the phone's hardware-backed keystore, and the custody model of
mobile apps under control). Sub-criteria record the components the concept paper names; they are
documentation for assessors and are not read by the scoring.

**Default weights.** Security 25, control 20, cost 10, regulatory 10, privacy 15, usability 10,
recovery 5, compatibility 5, the example in the architecture document. Security and control carry
the largest share because loss of keys and loss of control over the assets are the failures with
the largest and least reversible consequences for a wallet user; privacy follows as the property
readers can least verify themselves. Recovery and compatibility are partly covered by usability
and control, so they carry the smallest share. The committee must confirm these weights before
release. The concept paper's illustrative scorecard (Appendix A) was computed with a different
weighting; it lives in `fixtures/` with the weights of ADR-038 and is not a release.

**Rules.**

- `half_even`: round half to even, so .5 results do not drift upwards across many products.
- `product_id_ascii`: equal overall scores are ordered by product id, the same in every language.
- `ranked_with_gap`: a product with a weighted criterion that is not rated stays ranked with a
  visible gap marker, rather than disappearing from the list; missing values are never counted
  as 0.
- `lowest_weighted`: the overall confidence is the lowest label among weighted, rated criteria, so
  the overall value never claims more certainty than its weakest weighted input.
