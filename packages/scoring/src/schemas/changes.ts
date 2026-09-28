import { z } from 'zod';
import {
  criterionIdSchema,
  productIdSchema,
  scoreSchema,
  sourceIdSchema,
  textSchema,
  uniqueList,
} from './ids.ts';

/** Why a score changed (architecture §6.2, CI step 5; the platform's rating_changes.event_type). */
export const CHANGE_EVENT_TYPES = [
  'scheduled_review',
  'event_driven',
  'dispute_decision',
  'method_change',
] as const;

/**
 * One changed criterion score. `old` is the score before the change and `new` the score after it;
 * `null` stands for "not rated" (a product or criterion that is added or removed), never for 0.
 */
export const changeEntrySchema = z
  .strictObject({
    product: productIdSchema,
    criterion: criterionIdSchema,
    old: scoreSchema,
    new: scoreSchema,
    reason: textSchema,
    /** The sources behind the new score. Only a method change may cite none. */
    sources: uniqueList(sourceIdSchema),
    event_type: z.enum(CHANGE_EVENT_TYPES),
  })
  .superRefine((entry, ctx) => {
    if (entry.old === entry.new) {
      ctx.addIssue({ code: 'custom', message: 'old and new must differ', path: ['new'] });
    }
    if (entry.sources.length === 0 && entry.event_type !== 'method_change') {
      ctx.addIssue({
        code: 'custom',
        message: 'must cite at least one source (only a method change may cite none)',
        path: ['sources'],
      });
    }
  })
  .meta({ title: 'Change entry', description: 'One changed criterion score with its reason.' });

/**
 * changes/<YYYY-MM-DD>-<slug>.yaml: the changelog entries of one pull request. A release's
 * `changes` are the entries added since the previous release tag.
 */
export const changesFileSchema = z
  .strictObject({
    changes: z.array(changeEntrySchema).min(1),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.changes.forEach((entry, index) => {
      const key = `${entry.product} ${entry.criterion}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate entry for ${entry.product} ${entry.criterion}`,
          path: ['changes', index],
        });
      }
      seen.add(key);
    });
  })
  .meta({ title: 'Changes', description: 'Changelog entries (changes/<date>-<slug>.yaml).' });

/** `changes/<YYYY-MM-DD>-<kebab-slug>.yaml`, relative to the repository root. */
export const CHANGES_FILE = /^changes\/(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*\.yaml$/;

export type ChangeEventType = (typeof CHANGE_EVENT_TYPES)[number];
export type ChangeEntry = z.infer<typeof changeEntrySchema>;
export type ChangesFile = z.infer<typeof changesFileSchema>;
