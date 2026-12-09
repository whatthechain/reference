import { z } from 'zod';

/**
 * Identifier conventions (architecture, Appendix B). Every id is ASCII, lowercase unless ISO says
 * otherwise, and never renamed once published. The regexes are exported so that tools (referential
 * integrity, the platform's URL codec) share exactly one definition.
 */

const KEBAB = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*';
const SEGMENT = '[a-z0-9]+';

export const KEBAB_CASE = new RegExp(`^${KEBAB}$`);
/** `<category>/<kebab-name>`, e.g. `hardware-wallets/example-a`. */
export const PRODUCT_ID = new RegExp(`^(${KEBAB})/(${KEBAB})$`);
/** `src-<publisher>-<slug>`, e.g. `src-esma-mica-register`. */
export const SOURCE_ID = new RegExp(`^src-${SEGMENT}(?:-${SEGMENT})+$`);
/** `inc-<year>-<country>-<slug>`, e.g. `inc-2013-cy-bail-in`; `xx` for no single country. */
export const INCIDENT_ID = new RegExp(`^inc-(\\d{4})-([a-z]{2})-${SEGMENT}(?:-${SEGMENT})*$`);
/**
 * A dispute's public id, assigned by the platform: `D-<year>-<6 Crockford base32 digits>` (upper
 * case, without I, L, O and U), e.g. `D-2026-7K3QX9`.
 */
export const DISPUTE_ID = /^D-\d{4}-[0-9A-HJKMNP-TV-Z]{6}$/;
/** Evidence items are numbered per product: `ev-001`, `ev-fee-schedule`. */
export const EVIDENCE_ID = new RegExp(`^ev-${SEGMENT}(?:-${SEGMENT})*$`);
/** Events are named per product: `evt-2024-hot-wallet`. */
export const EVENT_ID = new RegExp(`^evt-${SEGMENT}(?:-${SEGMENT})*$`);
/** `<publisher>-<dataset>-<variant>`, e.g. `ecb-hicp-ea-yoy`. */
export const SERIES_ID = new RegExp(`^${SEGMENT}-${SEGMENT}-${SEGMENT}(?:-${SEGMENT})*$`);
/** `<kind>/<kebab-name>`, e.g. `explainer/seed-phrase`; kinds may use `_` (`learning_path`). */
export const CONTENT_ID = new RegExp(`^[a-z]+(?:_[a-z]+)*/${KEBAB}$`);
/** ISO 3166-1 alpha-2, upper case. */
export const JURISDICTION = /^[A-Z]{2}$/;
/** An institution, law or standard in the institutions register (`inst-bafin`, `law-mica`, `std-bips`). */
export const INSTITUTION_ID = new RegExp(`^(?:inst|law|std)-${SEGMENT}(?:-${SEGMENT})*$`);
/** Where an institution or law applies: an ISO code, `EU`, `EA` (euro area), or `INT`. */
export const REGION = /^(?:[A-Z]{2}|INT)$/;
/** Semantic Versioning 2.0.0 (the regex from semver.org). */
export const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
/** `<kind>-<YYYY-MM-DD>` (`ratings-2026-10-15`) or `method-v<semver>` (`method-v1.1.0`). */
export const RELEASE_TAG = new RegExp(
  `^(?:${KEBAB}-\\d{4}-\\d{2}-\\d{2}|method-v${SEMVER.source.slice(1, -1)})$`,
);
/** `sha256:` followed by 64 lowercase hex digits. */
export const SHA256_CHECKSUM = /^sha256:[0-9a-f]{64}$/;

const id = (pattern: RegExp, description: string) =>
  z.string().regex(pattern, { error: `must be ${description}` });

export const kebabIdSchema = id(KEBAB_CASE, 'kebab-case (a-z, 0-9 and single hyphens)');
export const criterionIdSchema = kebabIdSchema.meta({ description: 'Criterion id, kebab-case.' });
export const categoryIdSchema = kebabIdSchema.meta({
  description: 'Category id, kebab-case and plural.',
});
export const termIdSchema = kebabIdSchema.meta({
  description: 'Glossary term id, kebab-case English, never renamed.',
});
export const productIdSchema = id(PRODUCT_ID, '<category>/<kebab-name>');
export const sourceIdSchema = id(SOURCE_ID, 'src-<publisher>-<slug>');
export const incidentIdSchema = id(INCIDENT_ID, 'inc-<year>-<country>-<slug>');
export const disputeIdSchema = id(DISPUTE_ID, 'D-<year>-<6 Crockford base32 digits>');
export const evidenceIdSchema = id(EVIDENCE_ID, 'ev-<slug>');
export const seriesIdSchema = id(SERIES_ID, '<publisher>-<dataset>-<variant>');
export const contentIdSchema = id(CONTENT_ID, '<kind>/<kebab-name>');
export const jurisdictionSchema = id(JURISDICTION, 'an ISO 3166-1 alpha-2 code in upper case');
export const institutionIdSchema = id(INSTITUTION_ID, 'inst-, law- or std-<slug>');
export const regionSchema = id(REGION, 'an ISO 3166-1 alpha-2 code, EU, EA or INT');
export const semverSchema = id(SEMVER, 'a semantic version (1.0.0)');
export const releaseTagSchema = id(RELEASE_TAG, '<kind>-<YYYY-MM-DD> or method-v<semver>');
export const checksumSchema = id(SHA256_CHECKSUM, 'sha256:<64 lowercase hex digits>');

/** A calendar date, `YYYY-MM-DD`. Quote-free in YAML: the YAML 1.2 core schema keeps it a string. */
export const dateSchema = z.iso.date({ error: 'must be a date (YYYY-MM-DD)' });
/** A UTC timestamp, `YYYY-MM-DDTHH:MM:SSZ`. */
export const timestampSchema = z.iso.datetime({ error: 'must be a UTC timestamp (…T…Z)' });
export const httpUrlSchema = z.httpUrl({ error: 'must be an http(s) URL' });
/** Human-readable text: non-empty after trimming. */
export const textSchema = z.string().trim().min(1, { error: 'must not be empty' });

export const CONFIDENCE_LABELS = ['high', 'medium', 'low', 'estimate'] as const;
export const confidenceSchema = z.enum(CONFIDENCE_LABELS);
/** A criterion score: an integer 0..100. Missing is `null`, never 0. */
export const scoreValueSchema = z
  .int({ error: 'must be an integer' })
  .min(0, { error: 'must be at least 0' })
  .max(100, { error: 'must be at most 100' });
export const scoreSchema = scoreValueSchema.nullable();
/** A weight: a non-negative integer. */
export const weightSchema = z
  .int({ error: 'must be an integer' })
  .min(0, { error: 'must not be negative' });

/** A list whose entries must be distinct (`uniqueItems` in JSON Schema). */
export function uniqueList<T extends z.ZodType<string>>(item: T) {
  const refine = (values: readonly string[], ctx: z.core.$RefinementCtx) => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      if (seen.has(value)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate ${JSON.stringify(value)}`,
          path: [index],
        });
      }
      seen.add(value);
    });
  };
  return z.array(item).meta({ uniqueItems: true }).superRefine(refine);
}

/** Reports every entry whose `id` repeats an earlier one. */
export function checkUniqueIds(
  items: readonly { id: string }[],
  ctx: z.core.$RefinementCtx,
  path: readonly PropertyKey[],
): void {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `duplicate id ${JSON.stringify(item.id)}`,
        path: [...path, index, 'id'],
      });
    }
    seen.add(item.id);
  });
}

/**
 * An asset symbol as an exchange lists it, upper case: 1 to 15 of A-Z and 0-9, with a dot inside
 * but not at either end (OKX's `A`, `BRK.B`, long memecoin tickers). The one pattern for assets,
 * pairs, reserves and amounts.
 */
export const ASSET_SYMBOL = /^[A-Z0-9](?:[A-Z0-9.]{0,13}[A-Z0-9])?$/;
/** The same, as the source of a pattern to compose (`PAIR`). */
export const ASSET_SYMBOL_SOURCE = '[A-Z0-9](?:[A-Z0-9.]{0,13}[A-Z0-9])?';
/** What an error says the symbol must be. */
export const ASSET_SYMBOL_RULE = 'must be an asset symbol (1 to 15 of A-Z, 0-9, a dot inside)';
