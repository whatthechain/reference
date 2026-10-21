import { z } from 'zod';
import { dateSchema, textSchema } from './ids.ts';

/**
 * registers/conflicts/<id>.yaml: one entry of the public conflict-of-interest register (concept
 * §17, arch §8.4): a commercial relationship of WhatTheChain, from when and until when, and
 * whether the other party is rated. The platform publishes it on /transparency/conflicts and
 * lets a partner link go live only while its entry is in the current release and in force
 * (ADR-150 of the platform). Entries are never deleted: an ended relationship gets `until`.
 */

/** `coi-<slug>`, e.g. `coi-maker-a-affiliate`. */
export const CONFLICT_ID = /^coi-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const CONFLICT_RELATIONSHIPS = [
  'affiliate',
  'sponsorship',
  'customer',
  'grant',
  'staff_holding',
] as const;

export const conflictEntrySchema = z
  .strictObject({
    id: z.string().regex(CONFLICT_ID, { error: 'must be coi-<slug>' }),
    /** The other party, as it names itself. */
    party: textSchema,
    relationship_type: z.enum(CONFLICT_RELATIONSHIPS),
    since: dateSchema,
    /** Absent while the relationship lasts. */
    until: dateSchema.optional(),
    /** The programme's or contract's tier, where it has one. */
    tier: textSchema.optional(),
    /** Whether the party makes or runs a product WhatTheChain rates. */
    is_rated_party: z.boolean(),
  })
  .superRefine((entry, ctx) => {
    if (entry.until !== undefined && entry.until < entry.since) {
      ctx.addIssue({ code: 'custom', message: 'must not be before since', path: ['until'] });
    }
  })
  .meta({
    title: 'Conflict register entry',
    description: 'A commercial relationship of WhatTheChain (conflict-of-interest register).',
  });

export type ConflictEntry = z.infer<typeof conflictEntrySchema>;
