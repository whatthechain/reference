# Releasing

A release is a signed, reproducible bundle of the reference data. Publication is a tag created by a committee member, never a merge to `main` (architecture §6.2). The public key is in `keys/minisign.pub` and on the platform's `/transparency` page (ADR-018).

## What a tag does

A `ratings-<YYYY-MM-DD>` or `method-v<semver>` tag starts `.github/workflows/release.yml`. It:

1. runs `pnpm check`, which includes the real-minisign interop test (required in the release job);
2. runs `pnpm validate`, `pnpm score --out dist/scores.json` and `pnpm bundle --out dist`;
3. recomputes the bundle in Python (`tools/py-check/check.py --root . dist/bundle.json`);
4. signs `dist/bundle.json` and `dist/SHA256SUMS` with the `MINISIGN_SECRET_KEY` secret;
5. verifies both signatures with our verifier and with the real `minisign` in a container, against `keys/minisign.pub` at the tag;
6. creates the GitHub release with `bundle.json`, `SHA256SUMS`, both `.minisig` files and `scores.json`;
7. POSTs the webhook to `WTC_WEBHOOK_URL` (skipped with a notice while it is unset).

A `method-v<semver>` tag must match the highest version in `method/versions/`.

## Formats

### `bundle.json`

Architecture Appendix A, validated against `schemas/bundle.schema.json` before it is written:

| Field             | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tag`             | the release tag                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `method_version`  | the active (highest) method version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `scoring_version` | the version of `@whatthechain/scoring` that computed the numbers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `generated_at`    | the commit time of the tagged commit, UTC (`SOURCE_DATE_EPOCH` overrides it)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `licence`         | `CC-BY-4.0` (SPDX; https://creativecommons.org/licenses/by/4.0/), the data licence of every release                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `rules`           | the method version's scoring rules, so the numbers can be recomputed from the bundle alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `categories`      | per category of the active method: `default_weights`, `frontier`, and per assessed product its `scores`, `overall_default`, `confidence`, `overall_confidence`, `retired` and, from method 1.5.0, `not_applicable` (the criteria the assessment marks `applicable: false`, in method order; absent when none). A not-applicable criterion has a `null` score and is left out of the overall score like any `null`, but it is not a gap (methodology rule 8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `changes`         | the entries of every `changes/*.yaml` file added since the previous release tag, with `event_type`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `library`         | the parsed files behind the numbers, each list sorted by id: `method` (the active method version), `categories`, `products` and `assessments` (assessed products only, with rationale, confidence and evidence ids), `evidence`, `sources`, `conflicts`, `committee` and, when the tree has any, `method_translations`: one entry per translated criterion field (`language`, `category`, `criterion`, `field`, `text`, `state`, and `source_text`, the English of that field in the method version the text was translated from; for a `short_name`, the criterion's English name; for `high_means`, its English description). Fields are `name`, `description`, `short_name`, the one word that titles a criterion where space is short, and `high_means`, what a high value means for the reader (the platform shows it after "Higher:"); `en` entries are short names and `high_means` only (ADR-169 of the platform), sorted by language, category, criterion and field, for criteria of the active method only. Bundles built before ADR-162 of the platform (2026-10-28) also carry `glossary`, `matrices`, `incidents`, `institutions` and `market_symbols`; the schema accepts and ignores them, and new bundles never carry them. The schema checks that it agrees with `categories` |
| `checksums`       | `sha256:<hex>` of every input file: everything under `categories/ changes/ committee/ method/ products/ registers/ sources/ translations/ wording/` except `README.md` files. `fixtures/` is never read.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

Keys are in a fixed order, JSON is two-space indented with one trailing newline, and nothing depends on the clock or the locale. Two runs on the same commit give byte-identical files; anyone can rebuild a release at its tag and compare the hash.

### `SHA256SUMS`

`sha256sum` format: `<hex>  bundle.json`. Check with `sha256sum --check SHA256SUMS`.

### Signatures (`*.minisig`)

Standard minisign files, made with `node:crypto` only (`tools/release/src/minisign.ts`):

```
untrusted comment: signature from minisign secret key
base64("ED" ‖ key id (8 bytes) ‖ Ed25519(BLAKE2b-512(file)))
trusted comment: tag:ratings-2026-10-15	file:bundle.json	hashed
base64(Ed25519(signature ‖ trusted comment))
```

The trusted comment names the tag and is covered by the global signature. Only prehashed (`ED`) signatures are made and accepted. Signing is deterministic: the same key, file and comment give the same signature.

### Key files

- **Public key** (`keys/minisign.pub`): an untrusted comment with the key id, then `base64("Ed" ‖ key id ‖ Ed25519 public key)`. The key id is printed as minisign prints it (16 hex digits, little-endian).
- **Secret key**: minisign's format, `base64("Ed" ‖ kdf ‖ "B2" ‖ salt ‖ opslimit ‖ memlimit ‖ key id ‖ secret key ‖ BLAKE2b-256 checksum)`. Encrypted keys use scrypt (`kdf` = `Sc`, libsodium's parameter choice from opslimit and memlimit; `keygen` uses minisign's defaults, N = 2^20, about 1 GiB and one to two seconds) and XOR the last 104 bytes. Unencrypted keys (`kdf` = `\0\0`) use minisign 0.12's `-W` layout. Keys made by `minisign -G` work with our tools and the other way round.

### Webhook

```
POST <WTC_WEBHOOK_URL>
Content-Type: application/json
X-WTC-Timestamp: <unix seconds>
X-WTC-Signature: sha256=<hex HMAC-SHA256(WTC_WEBHOOK_SECRET, "<timestamp>.<raw body>")>

{"tag":"ratings-2026-10-15","bundle_url":"https://github.com/type10/whatthechain-reference/releases/download/ratings-2026-10-15/bundle.json","sha256":"<hex of bundle.json>"}
```

The timestamp is inside the MAC, so a captured request cannot be replayed with a fresh timestamp. The receiver (platform, P1-M3) compares in constant time and rejects timestamps more than 300 seconds away from its clock. Network errors, 429 and 5xx are retried twice, each attempt re-signed. The webhook only announces a release: the platform still downloads the bundle and verifies signature, checksums and every score itself.

## Verifying a release

```sh
minisign -V -p minisign.pub -m bundle.json          # or: pnpm verify --public-key keys/minisign.pub bundle.json
minisign -V -p minisign.pub -m SHA256SUMS
sha256sum --check SHA256SUMS
git checkout <tag> && python3 tools/py-check/check.py --root . bundle.json   # numbers and input checksums
```

## Key ceremony

Do this once, on an offline machine if possible, with two committee members present.

1. **Generate** an encrypted key pair outside the repository (the tool refuses key paths inside it):

   ```sh
   MINISIGN_PASSWORD='<long passphrase>' node tools/release/src/cli.ts keygen \
     --secret-key ~/wtc-release/minisign.key --public-key ~/wtc-release/minisign.pub
   ```

   `minisign -G -p minisign.pub -s minisign.key` gives an equivalent pair.

2. **Store the secret key** offline: two encrypted copies in separate places (for example a hardware-encrypted USB stick in the office safe and one with the chair). The passphrase goes into the password manager of two committee members, never next to the key.
3. **Give CI the key**: in the reference repository, create the GitHub environment `release` with required reviewers from `rating-committee`, and add the environment secrets `MINISIGN_SECRET_KEY` (the whole content of `minisign.key`) and `MINISIGN_PASSWORD`. Add `WTC_WEBHOOK_SECRET` (a random 32-byte hex string, shared with the platform) and the variable `WTC_WEBHOOK_URL`. Delete any other copy of the key on the ceremony machine.
4. **Publish the public key**: commit `minisign.pub` as `keys/minisign.pub` through a reviewed pull request, and publish the key and its id on `/transparency` with the date it became valid.
5. **Protect the tags**: a repository ruleset allows only `rating-committee` to create `ratings-*` and `method-v*` tags and forbids updating or deleting them.
6. **Dry run**: tag a throwaway commit on a fork or a local clone, or run the steps locally with a throwaway key (below).

## Rotation

- **Planned** (for example every two years, or when a key holder leaves): generate a new pair as above, move the old public key to `keys/retired/<KEYID>.pub`, commit the new `keys/minisign.pub`, replace the `release` environment secrets, and update `/transparency` with both key ids and their validity periods. Releases signed with the old key stay verifiable with the retired key. There is no transparency log (ADR-018), so announce the rotation on `/transparency` and in the release notes of the first release with the new key.
- **Compromise**: remove the secrets at once, rotate as above, mark the key as compromised on `/transparency` with the time it may have leaked, and have the platform drop its key id from the trusted list. Re-release the current data under the new key with a new tag; releases the platform already imported keep their stored verification record.

## Local dry run

```sh
git tag ratings-2026-10-15                       # a local tag at HEAD
pnpm validate && pnpm score && pnpm py-check
pnpm bundle                                      # dist/bundle.json, dist/SHA256SUMS
node tools/release/src/cli.ts keygen --secret-key /tmp/test.key --public-key /tmp/test.pub --unencrypted
pnpm sign --secret-key /tmp/test.key --tag ratings-2026-10-15 dist/bundle.json dist/SHA256SUMS
pnpm verify --public-key /tmp/test.pub dist/bundle.json dist/SHA256SUMS
python3 tools/py-check/check.py --root . dist/bundle.json
git tag -d ratings-2026-10-15
```

`pnpm bundle` takes `--tag`, `--generated-at`, `--since <ref>` (the previous release) and `--root <dir>` (for example `fixtures/appendix-a`) when needed.
