export const SCORING_ERROR_CODES = [
  'zero_weights',
  'unknown_criterion',
  'invalid_weight',
  'invalid_score',
  'invalid_confidence',
  'duplicate_product',
  'invalid_rules',
] as const;

export type ScoringErrorCode = (typeof SCORING_ERROR_CODES)[number];

/** Every rejected input throws this, with a stable `code` and, where it applies, the offending id. */
export class ScoringError extends Error {
  override readonly name = 'ScoringError';
  readonly code: ScoringErrorCode;
  /** The criterion or product the error is about, when there is one. */
  readonly subject: string | undefined;

  constructor(code: ScoringErrorCode, message: string, subject?: string) {
    super(message);
    this.code = code;
    this.subject = subject;
  }
}
