import { z } from 'zod';
import { evidenceIdSchema, kebabIdSchema, textSchema, uniqueList } from './ids.ts';

// ---------------------------------------------------------------------------------------------
// assessment.yaml → criteria.<id>.reasons (platform proposal of 2026-11-10, agreed with the desk)

/** Hard limits; the release check warns from the soft limits on (`reasonsIssues`). */
export const REASON_MAX = 900;
export const REASON_SOFT_MAX = 400;
export const NOT_HIGHER_MAX = 600;
/** The opened Rating rows of the product page show it whole (PP-M3 of the platform). */
export const NOT_HIGHER_SOFT_MAX = 90;
/** One line on the product page's In short (decision 7 of 2026-12-10). */
export const HEADLINE_MAX = 60;

/**
 * A reference to one of the desk's assessors by letter ("B applied 25", "A and B agree") or to
 * the assessors as such. Reasons come from the reconciled decision only. Narrow on purpose:
 * "class A shares", "Tier B" or "A set of keys" pass.
 */
export const ASSESSOR_REFERENCE =
  /\b[AB](?: and [AB])? (?:applied|scored|gave|chose|proposed|accepted|agreed?|agrees)\b|\b[AB] read the\b|\b[Aa]ssessors?\b/;

/** The preamble `rated_for` replaces ("Rated for DE (rule 5)."). */
export const RATED_FOR_PREAMBLE = /^\s*Rated for\b/;

/** The preamble `rated_offer` replaces ("Rated offer: own checkout …"). */
export const RATED_OFFER_PREAMBLE = /^\s*Rated offer\b/;
export const RATED_OFFER_MAX = 400;

const assessorFree = () =>
  textSchema.refine((text) => !ASSESSOR_REFERENCE.test(text), {
    error: 'must not refer to an assessor (it states the reconciled decision)',
  });

/** Why one sub-criterion (or a criterion without sub-criteria) sits at its step, for this product. */
export const reasonSchema = z.strictObject({
  /** The fact in plain words, one line: what the product page's In short shows (PP-M3). */
  headline: assessorFree()
    .max(HEADLINE_MAX, { error: `must be at most ${String(HEADLINE_MAX)} characters` })
    .optional(),
  reason: assessorFree().max(REASON_MAX, {
    error: `must be at most ${String(REASON_MAX)} characters`,
  }),
  /** What the next anchor up needs that the product lacks; only below the top anchor. */
  not_higher: assessorFree()
    .max(NOT_HIGHER_MAX, { error: `must be at most ${String(NOT_HIGHER_MAX)} characters` })
    .optional(),
  /** The evidence this reason rests on; the criterion's `evidence` lists them too. */
  evidence: uniqueList(evidenceIdSchema).optional(),
});

/** Keyed like `basis`: sub-criterion ids, or the criterion id for a criterion without them. */
export const reasonsSchema = z.record(kebabIdSchema, reasonSchema);

export type Reason = z.infer<typeof reasonSchema>;

export interface ReasonIssue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
  /** A warning never fails the release check. */
  readonly level: 'error' | 'warning';
}

/**
 * The method-dependent checks on a criterion's `reasons`: exactly one per sub-criterion (or the
 * criterion's own id when it has none), `not_higher` only below the top of the scale (and a
 * warning where it is missing; it becomes required once the desk's backfill is done), each
 * reason's evidence listed in the criterion's `evidence`, and warnings above the soft limits.
 */
export function reasonsIssues(
  criterion: {
    readonly id: string;
    readonly sub_criteria?:
      | { readonly scale: number; readonly items: readonly { readonly id: string }[] }
      | undefined;
  },
  entry: {
    readonly score: number | null;
    readonly evidence?: readonly string[] | undefined;
    readonly sub_scores?: Readonly<Record<string, number | string | null>> | undefined;
    readonly reasons?: Readonly<Record<string, Reason>> | undefined;
  },
  path: readonly PropertyKey[],
): ReasonIssue[] {
  if (entry.reasons === undefined) return [];
  const sub = criterion.sub_criteria;
  const allowed = sub?.items.map((item) => item.id) ?? [criterion.id];
  const top = sub?.scale ?? 100;
  const listed = new Set(entry.evidence ?? []);
  const issues: ReasonIssue[] = [];
  const error = (at: readonly PropertyKey[], message: string) =>
    issues.push({ path: at, message, level: 'error' });
  const warning = (at: readonly PropertyKey[], message: string) =>
    issues.push({ path: at, message, level: 'warning' });

  const missing = allowed.filter((key) => !Object.hasOwn(entry.reasons ?? {}, key));
  if (missing.length > 0) {
    error([...path, 'reasons'], `give a reason for every key (missing: ${missing.join(', ')})`);
  }
  for (const [key, reason] of Object.entries(entry.reasons)) {
    const at = [...path, 'reasons', key];
    if (!allowed.includes(key)) {
      error(
        at,
        sub === undefined
          ? `must be the criterion id ${criterion.id} (it has no sub-criteria)`
          : `not a sub-criterion of ${criterion.id} (has: ${allowed.join(', ')})`,
      );
      continue;
    }
    const value = sub === undefined ? entry.score : (entry.sub_scores?.[key] ?? null);
    const below = typeof value === 'number' && value < top;
    if (reason.not_higher !== undefined && !below) {
      error(
        [...at, 'not_higher'],
        `only below ${String(top)}: the ${sub === undefined ? 'score' : 'sub-score'} is ${value === null ? 'null' : String(value)}`,
      );
    }
    if (reason.not_higher === undefined && below) {
      warning(
        [...at, 'not_higher'],
        `missing: say what the next anchor needs (the ${sub === undefined ? 'score' : 'sub-score'} is ${String(value)})`,
      );
    }
    (reason.evidence ?? []).forEach((id, i) => {
      if (!listed.has(id)) {
        error([...at, 'evidence', i], `${JSON.stringify(id)} is not in the criterion's evidence`);
      }
    });
    if (reason.reason.length > REASON_SOFT_MAX) {
      warning(
        [...at, 'reason'],
        `${String(reason.reason.length)} characters (aim for at most ${String(REASON_SOFT_MAX)})`,
      );
    }
    if (reason.not_higher !== undefined && reason.not_higher.length > NOT_HIGHER_SOFT_MAX) {
      warning(
        [...at, 'not_higher'],
        `${String(reason.not_higher.length)} characters (aim for at most ${String(NOT_HIGHER_SOFT_MAX)})`,
      );
    }
  }
  return issues;
}
