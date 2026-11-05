# Governance of the reference repository

How a change to a published rating, the method or the committee record gets into `main`, and who
may approve it. Sources: architecture §6.2 (pipeline and four-eyes rule) and §13, concept paper
§16–17.

> Status: this repository is `type10/whatthechain-reference` and stays in the `type10` organisation
> for now (decided 2026-10-07; a separate organisation would need its own paid plan). The
> organisation name `whatthechain` and the npm scope `@whatthechain` are secured. In `type10` the
> teams carry the prefix `wtc-` (`wtc-rating-committee`, `wtc-committee-chair`, `wtc-editors`,
> `wtc-maintainers`); the text below uses the role names without it. Every team currently has one
> member, `@kwizzn`, who also chairs the rating committee (decided 2026-10-03). The teams and
> labels are created with the `gh` recipe at the end. With one member, the four-eyes rule (two
> approvals, no self-approval) cannot be met yet: a ruleset that requires it would block every
> merge. The ruleset for `main` is therefore applied once a second member joins; the release-tag
> ruleset applies now. The rules themselves stay as written; until then the four-eyes rule is a
> commitment, not an enforced setting.

## Principles

- **Merging does not publish.** A rating reaches readers only through a signed release tag
  (`ratings-YYYY-MM-DD`, `method-v<semver>`) created by a committee member (docs/releasing.md).
- **Four eyes on every number.** Changes to `products/**` and `method/**` need two approvals from
  the rating committee. Nobody approves their own change: GitHub does not count an author's review.
- **The chair signs the record.** Changes to `committee/**` (minutes, dispute decisions) need the
  chair's approval.
- **Commerce has no vote.** Partnerships staff are not members of any team with write access
  (below).
- **Every changed score is explained.** CI fails a pull request whose changed criterion scores lack
  a changelog entry (`changes/<YYYY-MM-DD>-<slug>.yaml`) with the same old and new score.

## Teams

| Team                           | Repository role | Members                        | Owns (`.github/CODEOWNERS`)                                     |
| ------------------------------ | --------------- | ------------------------------ | --------------------------------------------------------------- |
| `@type10/wtc-rating-committee` | Write           | Rating committee members       | `method/`, `products/`, `categories/`, `changes/`, `registers/` |
| `@type10/wtc-committee-chair`  | Write           | The chair and the deputy chair | `committee/`, `.github/`, `docs/governance.md`                  |
| `@type10/wtc-editors`          | Write           | Editorial staff                | `sources/`, `wording/` (with the committee), `translations/`    |
| `@type10/wtc-maintainers`      | Maintain        | Engineers                      | everything else: `packages/`, `tools/`, `schemas/`, CI          |

**Criterion translations** (`translations/<language>.yaml`, ADR-167 of the platform) change no rating: they need no `method-change` label and no committee approval. The language's reviewer among the editors (the founder for German, the Spanish reviewer for Spanish) sets `state: approved` and approves the pull request. The same holds for **short names** (`short_name`, ADR-169 of the platform), the one word that titles a criterion where space is short, and for **`high_means`**, the sentence that says what a high value means for the reader (every criterion runs from 0 to 100, higher is better), in English too (`translations/en.yaml`, the founder approves). `high_means` follows the anchors: a sentence that no longer matches them is a review finding, as a wrong translation is. `LEGAL_REVIEW(method-v1)` covers the translated descriptions as it covers the English.

- The chair team has two members so that the deputy can approve the chair's own minutes (once a
  second member joins; see the status note above).
- Nobody has the Admin role on the repository day to day. Organisation owners change settings only
  through a pull request to this document followed by the recipe below.

Current members (2026-10-03):

| Team               | Members   |
| ------------------ | --------- |
| `rating-committee` | `@kwizzn` |
| `committee-chair`  | `@kwizzn` |
| `editors`          | `@kwizzn` |
| `maintainers`      | `@kwizzn` |

The chair of the rating committee is `@kwizzn`.

## Roles

### `data-desk`

The `owner` of every source register entry (`sources/*.yaml`). Held by `@kwizzn`. The data desk:

- re-checks each source on its `cadence`;
- notices changes to a source's URL or data format and updates the entry (and the adapter);
- confirms the `licence`, the `attribution` and whether the series is `redistributable`;
- signs off the next review of the entry (the "Checked" date in its header comment).

## Branch protection on `main`

Applied as a repository ruleset (recipe below):

| Setting                                                              | Value                                              |
| -------------------------------------------------------------------- | -------------------------------------------------- |
| Changes only through pull requests                                   | yes, no direct pushes                              |
| Required approvals                                                   | 2                                                  |
| Review from code owners                                              | required                                           |
| Two approvals from `rating-committee` for `products/**`, `method/**` | required (required-reviewers rule, see below)      |
| Approval from `committee-chair` for `committee/**`                   | required (code owner, and required-reviewers rule) |
| Dismiss stale approvals when new commits are pushed                  | yes                                                |
| Approval of the most recent push by someone other than its author    | yes                                                |
| Conversations resolved before merging                                | yes                                                |
| Required status checks, up to date with `main`                       | `check`, `review` (`.github/workflows/ci.yml`)     |
| Force pushes and deletion of `main`                                  | blocked                                            |
| Bypass                                                               | nobody, including administrators                   |

**Two approvals from the committee team.** Classic branch protection counts approvals from anyone
with write access and needs only one of them to be a code owner. The ruleset's required-reviewers
rule (a team, a minimum number of approvals and file patterns) closes that gap: two approvals from
`rating-committee` on `products/**` and `method/**`, one from `committee-chair` on `committee/**`.
Until that rule is available to the organisation, the committee applies it by hand: editors and
maintainers do not approve pull requests that touch `products/**` or `method/**`, and the chair
does not merge such a pull request without two committee approvals.

## Checks on every pull request

`.github/workflows/ci.yml`, job `check` (also on `main`) and job `review` (pull requests only):

| Check                     | Command                                                               | Fails when                                                                                                                                                                                                                                                                  |
| ------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests and generated files | `pnpm typecheck`, `test`, `schemas:check`, `golden:check`, `py-check` | anything is red or stale                                                                                                                                                                                                                                                    |
| Validation                | `pnpm validate`                                                       | a file breaks its schema or a reference does not resolve                                                                                                                                                                                                                    |
| Wording                   | `pnpm wording`                                                        | a human-readable field holds a prohibited term (file, line, rule and permitted alternatives)                                                                                                                                                                                |
| Rating diff               | `pnpm diff --base origin/main`                                        | never; posts or updates one PR comment with changed scores, overall scores, frontiers and ranking                                                                                                                                                                           |
| Changelog                 | `pnpm changelog --base origin/main`                                   | a changed criterion score has no entry with the same old and new score, or an entry has no change                                                                                                                                                                           |
| Method change             | `pnpm method-check --base origin/main --labels …`                     | `method/` changes without the label or a new, higher `method/versions/<semver>.yaml`; an existing version file is changed or deleted                                                                                                                                        |
| Method sensitivity        | `pnpm sensitivity --base origin/main`                                 | never; on `method-change` pull requests only, posts or updates one PR comment with default rankings and frontiers per category under the old and new method version (fixtures and rated products), and how far each default weight must move before the first place changes |

All checks measure from the merge base with `main`. They run locally the same way.

## Labels

| Label           | Meaning                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `method-change` | The pull request changes the method. Required whenever anything under `method/` changes; set by a committee member. The pull request must add a new `method/versions/<semver>.yaml` above every existing version (published versions are immutable) and explain it in `method/CHANGELOG.md`. Scores it changes are entered with `event_type: method_change`. Released with a `method-v<semver>` tag. |

A label never replaces an approval, and no label switches a check off.

## Changelog entries

`changes/<YYYY-MM-DD>-<slug>.yaml` (schema `schemas/changes.schema.json`):

```yaml
changes:
  - product: hardware-wallets/example-a
    criterion: privacy
    old: 74 # null when the criterion was not rated (or the product is new)
    new: 78 # null when it is no longer rated (or the product is removed)
    reason: Telemetry opt-out added in firmware 2.3.
    sources: [src-vendor-release-notes-2-3] # at least one, except for a method change
    event_type: event_driven # scheduled_review | event_driven | dispute_decision | method_change
```

One entry per changed (product, criterion). A release's changes are the entries added since the
previous release tag. Correcting the reason of an earlier entry is allowed and does not count as a
new change.

## Committee documents

Minutes go in `committee/minutes/<YYYY-MM-DD>.md` (the session date; add `-<slug>` for a second
session on the same day). The decision on a dispute goes in `committee/disputes/<dispute id>.md`,
named after the id the platform gave the dispute (`D-2026-7K3QX9`). Both start with front matter
(schema `schemas/committee-front-matter.schema.json`); the Markdown below it is the published text:

```markdown
---
kind: dispute_decision # or minutes
date: 2026-10-20 # the session or decision date; for minutes the date in the file name
title: Decision on dispute D-2026-7K3QX9
refs: [D-2026-7K3QX9, hardware-wallets/example-a, changes/2026-10-20-example-a-privacy.yaml]
---
```

`refs` lists dispute ids, product ids, incident ids, release tags or change files; a decision must
list its own dispute id. Every release carries all committee documents with their sha256, and the
wording lint checks them. When a release with a dispute's decision becomes current, the platform
publishes the decision on the dispute's status page. A decision says what changed and why; it never
recommends a product.

## What partnerships staff cannot do

People who work on partnerships, affiliate relationships or sponsorship (concept §17–18):

- are not members of `rating-committee`, `committee-chair`, `editors` or `maintainers`, and have no
  write access to this repository;
- cannot approve (their reviews do not count), merge, push, label, or create release tags;
- have no access to the release environment and its signing key;
- may, like any reader, open issues and pull requests from a fork and file disputes. A pull request
  from them follows the same checks and approvals, and the conflict register records the
  relationship.

A committee member with a conflict of interest on a product does not approve pull requests for that
product (committee rules of procedure, `committee/`).

## Release tags

Only `rating-committee` may create, move or delete tags matching `ratings-*` and `method-v*` (tag
ruleset below). The release workflow signs with a key held in the `release` environment; see
docs/releasing.md.

## Applying the settings with `gh`

Run as an organisation owner of `type10`.

```sh
ORG=type10 REPO=whatthechain-reference

# Teams and their repository roles.
for team in wtc-rating-committee wtc-committee-chair wtc-editors wtc-maintainers; do
  gh api --method POST "orgs/$ORG/teams" -f name="$team" -f privacy=closed
done
for team in wtc-rating-committee wtc-committee-chair wtc-editors; do
  gh api --method PUT "orgs/$ORG/teams/$team/repos/$ORG/$REPO" -f permission=push
done
gh api --method PUT "orgs/$ORG/teams/wtc-maintainers/repos/$ORG/$REPO" -f permission=maintain
# Members (docs/governance.md, Teams): currently @kwizzn in every team.
for team in wtc-rating-committee wtc-committee-chair wtc-editors wtc-maintainers; do
  gh api --method PUT "orgs/$ORG/teams/$team/memberships/kwizzn" -f role=member
done

# Labels.
gh label create method-change --repo "$ORG/$REPO" --color B60205 \
  --description "Changes the method: needs a new method/versions/<semver>.yaml"

# Team ids for the rulesets.
COMMITTEE=$(gh api "orgs/$ORG/teams/wtc-rating-committee" --jq .id)
CHAIR=$(gh api "orgs/$ORG/teams/wtc-committee-chair" --jq .id)

# Ruleset for main: it enforces the four-eyes rule. Apply it once a second member has joined; with a
# single member no pull request could collect two approvals from someone other than its author.
# The required_reviewers parameter is GitHub's required-reviewers rule; check the
# current REST documentation for its availability and shape when applying, and fall back to the
# manual rule above if the organisation's plan lacks it.
gh api --method POST "repos/$ORG/$REPO/rulesets" --input - <<JSON
{
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 2,
        "require_code_owner_review": true,
        "dismiss_stale_reviews_on_push": true,
        "require_last_push_approval": true,
        "required_review_thread_resolution": true,
        "required_reviewers": [
          {
            "reviewer": { "id": $COMMITTEE, "type": "Team" },
            "file_patterns": ["products/**", "method/**"],
            "minimum_approvals": 2
          },
          {
            "reviewer": { "id": $CHAIR, "type": "Team" },
            "file_patterns": ["committee/**"],
            "minimum_approvals": 1
          }
        ]
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "required_status_checks": [{ "context": "check" }, { "context": "review" }]
      }
    }
  ]
}
JSON

# Ruleset for release tags: only the rating committee creates, moves or deletes them.
gh api --method POST "repos/$ORG/$REPO/rulesets" --input - <<JSON
{
  "name": "release tags",
  "target": "tag",
  "enforcement": "active",
  "conditions": {
    "ref_name": { "include": ["refs/tags/ratings-*", "refs/tags/method-v*"], "exclude": [] }
  },
  "bypass_actors": [{ "actor_id": $COMMITTEE, "actor_type": "Team", "bypass_mode": "always" }],
  "rules": [{ "type": "creation" }, { "type": "update" }, { "type": "deletion" }]
}
JSON

# Check the result.
gh api "repos/$ORG/$REPO/rulesets" --jq '.[] | [.id, .name, .enforcement] | @tsv'
```
