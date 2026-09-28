# Rating changelog

Every changed criterion score needs an entry here, in a file added or changed by the same pull
request: `changes/<YYYY-MM-DD>-<slug>.yaml`. CI fails when a score changes without a matching
entry (same product, criterion, old and new value).

```yaml
changes:
  - product: hardware-wallets/example-a
    criterion: privacy
    old: 74 # null when the criterion was not rated before
    new: 78
    reason: Telemetry can be disabled since firmware 2.3.
    sources: [src-example-release-notes]
    event_type: scheduled_review # or event_driven, dispute_decision, method_change
```

Only a `method_change` may cite no sources. A release's changelog is the set of entries added since
the previous release tag. No entries yet: there are no rated products before P1-M8.
