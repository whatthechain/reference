import type { z } from 'zod';

/** One problem in an input file, with a readable path such as `criteria.recovery.confidence`. */
export interface SchemaIssue {
  readonly path: string;
  readonly message: string;
}

/**
 * Thrown by every parser and adapter in this module. `message` lists one issue per line, prefixed
 * with the source (usually the file name) when one was given.
 */
export class SchemaError extends Error {
  override readonly name = 'SchemaError';
  readonly issues: readonly SchemaIssue[];
  readonly source: string | undefined;

  constructor(issues: readonly SchemaIssue[], source?: string) {
    const prefix = source === undefined ? '' : `${source}: `;
    super(issues.map((issue) => `${prefix}${issue.path}: ${issue.message}`).join('\n'));
    this.issues = issues;
    this.source = source;
  }
}

const PLAIN_KEY = /^[A-Za-z0-9_-]+$/;

/** `['criteria', 'recovery', 'score']` → `criteria.recovery.score`; `(root)` for the document. */
export function formatPath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const segment of path) {
    if (typeof segment === 'number') out += `[${String(segment)}]`;
    else if (typeof segment === 'string' && PLAIN_KEY.test(segment)) {
      out += out === '' ? segment : `.${segment}`;
    } else out += `[${JSON.stringify(String(segment))}]`;
  }
  return out === '' ? '(root)' : out;
}

/** Flattens zod issues into readable ones; a rejected record key reports why it was rejected. */
export function toSchemaIssues(issues: readonly z.core.$ZodIssue[]): SchemaIssue[] {
  return issues.map((issue) => {
    let message = issue.message;
    if (issue.code === 'invalid_key') {
      message = `invalid key: ${issue.issues.map((inner) => inner.message).join('; ')}`;
    } else if (issue.code === 'unrecognized_keys') {
      message = `unknown key${issue.keys.length > 1 ? 's' : ''} ${issue.keys.map((key) => JSON.stringify(key)).join(', ')}`;
    }
    return { path: formatPath(issue.path), message };
  });
}

/** The issues of `input` against `schema`; empty when it is valid. */
export function validate(schema: z.ZodType, input: unknown): SchemaIssue[] {
  const result = schema.safeParse(input);
  return result.success ? [] : toSchemaIssues(result.error.issues);
}

/**
 * Parses `input` (already decoded from YAML or JSON) with `schema`, applying defaults. Throws a
 * SchemaError naming `source` and every offending path.
 */
export function parseWith<S extends z.ZodType>(
  schema: S,
  input: unknown,
  source?: string,
): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new SchemaError(toSchemaIssues(result.error.issues), source);
  return result.data;
}
