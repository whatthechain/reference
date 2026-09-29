import { z } from 'zod';
import {
  checksumSchema,
  dateSchema,
  DISPUTE_ID,
  INCIDENT_ID,
  PRODUCT_ID,
  RELEASE_TAG,
  textSchema,
  uniqueList,
} from './ids.ts';
import { CHANGES_FILE } from './changes.ts';

/** Kinds of committee document (architecture §6.2 `committee/`, §16 `committee_documents`). */
export const COMMITTEE_DOCUMENT_KINDS = ['minutes', 'dispute_decision'] as const;

/** `committee/minutes/<YYYY-MM-DD>[-<slug>].md`: the minutes of the session on that date. */
export const MINUTES_FILE =
  /^committee\/minutes\/(\d{4}-\d{2}-\d{2})(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?\.md$/;
/** `committee/disputes/<dispute id>.md`: the published decision on one dispute. */
export const DISPUTE_DECISION_FILE = new RegExp(
  `^committee/disputes/(${DISPUTE_ID.source.slice(1, -1)})\\.md$`,
);

/**
 * What a committee document refers to: a dispute id, a product id, an incident id, a release tag or
 * a change file (`changes/<date>-<slug>.yaml`).
 */
export const committeeRefSchema = z
  .string()
  .refine(
    (ref) =>
      DISPUTE_ID.test(ref) ||
      PRODUCT_ID.test(ref) ||
      INCIDENT_ID.test(ref) ||
      RELEASE_TAG.test(ref) ||
      CHANGES_FILE.test(ref),
    {
      error:
        'must be a dispute id, product id, incident id, release tag or changes/<date>-<slug>.yaml',
    },
  );

/**
 * The YAML front matter of a committee document (between `---` lines at the top of the file). The
 * Markdown below it is the document's text.
 */
export const committeeFrontMatterSchema = z
  .strictObject({
    kind: z.enum(COMMITTEE_DOCUMENT_KINDS),
    /** The session date (minutes) or the decision date (dispute decision). */
    date: dateSchema,
    title: textSchema,
    refs: uniqueList(committeeRefSchema).default([]),
  })
  .meta({
    title: 'Committee document front matter',
    description: 'Front matter of committee/minutes/*.md and committee/disputes/*.md.',
  });

/**
 * A committee document as the release bundle carries it: the front matter, the Markdown text and
 * the sha256 of the whole file (the same value as the bundle's checksum for `path`).
 */
export const committeeDocumentSchema = z
  .strictObject({
    path: z.string(),
    kind: z.enum(COMMITTEE_DOCUMENT_KINDS),
    date: dateSchema,
    title: textSchema,
    refs: uniqueList(committeeRefSchema),
    /** The Markdown after the front matter. */
    body: textSchema,
    sha256: checksumSchema,
  })
  .superRefine((doc, ctx) => {
    const minutes = MINUTES_FILE.exec(doc.path);
    const decision = DISPUTE_DECISION_FILE.exec(doc.path);
    if (!minutes && !decision) {
      ctx.addIssue({
        code: 'custom',
        message:
          'must be committee/minutes/<date>[-<slug>].md or committee/disputes/<dispute id>.md',
        path: ['path'],
      });
      return;
    }
    const kind = minutes ? 'minutes' : 'dispute_decision';
    if (doc.kind !== kind) {
      ctx.addIssue({ code: 'custom', message: `must be ${kind} for ${doc.path}`, path: ['kind'] });
    }
    if (minutes && minutes[1] !== doc.date) {
      ctx.addIssue({
        code: 'custom',
        message: `must match the date in the file name (${String(minutes[1])})`,
        path: ['date'],
      });
    }
    if (decision && !doc.refs.includes(String(decision[1]))) {
      ctx.addIssue({
        code: 'custom',
        message: `must include the dispute id ${String(decision[1])}`,
        path: ['refs'],
      });
    }
  })
  .meta({
    title: 'Committee document',
    description: 'Minutes or a dispute decision, as carried in the release bundle.',
  });

export type CommitteeDocumentKind = (typeof COMMITTEE_DOCUMENT_KINDS)[number];
export type CommitteeFrontMatter = z.infer<typeof committeeFrontMatterSchema>;
export type CommitteeDocument = z.infer<typeof committeeDocumentSchema>;
