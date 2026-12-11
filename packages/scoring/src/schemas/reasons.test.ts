import { describe, expect, it } from 'vitest';
import {
  ASSESSOR_REFERENCE,
  HEADLINE_MAX,
  reasonSchema,
  reasonsIssues,
  type Reason,
} from './reasons.ts';

const security = {
  id: 'security',
  sub_criteria: { scale: 100, items: [{ id: 'audits' }, { id: 'custody' }, { id: 'multisig' }] },
};
const control = { id: 'control' };
const AT = ['criteria', 'security'];

const why = (extra: Partial<Reason> = {}): Reason => ({ reason: 'Fictional.', ...extra });
const of = (issues: ReturnType<typeof reasonsIssues>, level: 'error' | 'warning') =>
  issues.filter((issue) => issue.level === level).map((i) => [i.path.join('.'), i.message]);

describe('reasonsIssues', () => {
  it('has nothing to say without reasons', () => {
    expect(reasonsIssues(security, { score: 50 }, AT)).toEqual([]);
  });

  it('accepts one reason per sub-criterion, not_higher below the top only', () => {
    const issues = reasonsIssues(
      security,
      {
        score: 50,
        evidence: ['ev-a', 'ev-b'],
        sub_scores: { audits: 100, custody: 25, multisig: null },
        reasons: {
          audits: why({ evidence: ['ev-a'] }),
          custody: why({ not_higher: 'No licence.', evidence: ['ev-b'] }),
          multisig: why(),
        },
      },
      AT,
    );
    expect(issues).toEqual([]);
  });

  it('refuses missing and unknown keys', () => {
    const issues = reasonsIssues(
      security,
      { score: 50, sub_scores: { audits: 100 }, reasons: { audits: why(), x: why() } },
      AT,
    );
    expect(of(issues, 'error')).toEqual([
      ['criteria.security.reasons', 'give a reason for every key (missing: custody, multisig)'],
      [
        'criteria.security.reasons.x',
        'not a sub-criterion of security (has: audits, custody, multisig)',
      ],
    ]);
  });

  it('keys a criterion without sub-criteria by its own id and reads its score', () => {
    expect(
      of(reasonsIssues(control, { score: 80, reasons: { audits: why() } }, ['c']), 'error'),
    ).toEqual([
      ['c.reasons', 'give a reason for every key (missing: control)'],
      ['c.reasons.audits', 'must be the criterion id control (it has no sub-criteria)'],
    ]);
    expect(
      of(reasonsIssues(control, { score: 100, reasons: { control: why({ not_higher: 'x' }) } }, ['c']), 'error'),
    ).toEqual([['c.reasons.control.not_higher', 'only below 100: the score is 100']]);
    expect(
      of(reasonsIssues(control, { score: null, reasons: { control: why({ not_higher: 'x' }) } }, ['c']), 'error'),
    ).toEqual([['c.reasons.control.not_higher', 'only below 100: the score is null']]);
    expect(
      of(reasonsIssues(control, { score: 75, reasons: { control: why() } }, ['c']), 'warning'),
    ).toEqual([
      ['c.reasons.control.not_higher', 'missing: say what the next anchor needs (the score is 75)'],
    ]);
  });

  it('refuses not_higher at the top, null and na, and treats missing sub-scores as null', () => {
    const higher = why({ not_higher: 'More.' });
    const issues = reasonsIssues(
      security,
      {
        score: null,
        sub_scores: { audits: 100, custody: 'na' },
        reasons: { audits: higher, custody: higher, multisig: higher },
      },
      AT,
    );
    expect(of(issues, 'error')).toEqual([
      ['criteria.security.reasons.audits.not_higher', 'only below 100: the sub-score is 100'],
      ['criteria.security.reasons.custody.not_higher', 'only below 100: the sub-score is na'],
      ['criteria.security.reasons.multisig.not_higher', 'only below 100: the sub-score is null'],
    ]);
  });

  it('warns where not_higher is missing below the top, and above the soft limits', () => {
    const issues = reasonsIssues(
      security,
      {
        score: 25,
        sub_scores: { audits: 0, custody: 25, multisig: 50 },
        reasons: {
          audits: why({ reason: 'x'.repeat(401), not_higher: 'y'.repeat(91) }),
          custody: why({ reason: 'x'.repeat(400), not_higher: 'y'.repeat(90) }),
          multisig: why(),
        },
      },
      AT,
    );
    expect(of(issues, 'error')).toEqual([]);
    expect(of(issues, 'warning')).toEqual([
      ['criteria.security.reasons.audits.reason', '401 characters (aim for at most 400)'],
      ['criteria.security.reasons.audits.not_higher', '91 characters (aim for at most 90)'],
      [
        'criteria.security.reasons.multisig.not_higher',
        'missing: say what the next anchor needs (the sub-score is 50)',
      ],
    ]);
  });

  it("refuses a reason's evidence that the criterion does not list", () => {
    const issues = reasonsIssues(
      security,
      {
        score: 100,
        evidence: ['ev-a'],
        sub_scores: { audits: 100, custody: 100, multisig: 100 },
        reasons: { audits: why({ evidence: ['ev-a', 'ev-b'] }), custody: why(), multisig: why() },
      },
      AT,
    );
    expect(of(issues, 'error')).toEqual([
      ['criteria.security.reasons.audits.evidence.1', `"ev-b" is not in the criterion's evidence`],
    ]);
  });
});

describe('ASSESSOR_REFERENCE', () => {
  it.each([
    'B applied 25 because the page was read.',
    'A and B agree on the anchor.',
    'B gave 75, but 75 also requires disclosure.',
    'Both assessors note the strict reading.',
    'B read the freezes as tied to listed assets.',
  ])('matches %j', (text) => {
    expect(ASSESSOR_REFERENCE.test(text)).toBe(true);
  });

  it.each([
    'Class A shares are listed.',
    'Tier B customers may withdraw.',
    'Plan B is a fallback.',
    'A bank holds the assets.',
    'A set of three keys is required; a read of the terms confirms it.',
    'An A rated bond.',
  ])('passes %j', (text) => {
    expect(ASSESSOR_REFERENCE.test(text)).toBe(false);
  });
});

describe('reasonSchema headline', () => {
  it('takes one line of at most 60 characters that names no assessor', () => {
    expect(reasonSchema.safeParse({ reason: 'x', headline: 'y'.repeat(HEADLINE_MAX) }).success).toBe(
      true,
    );
    const long = reasonSchema.safeParse({ reason: 'x', headline: 'y'.repeat(HEADLINE_MAX + 1) });
    expect(long.error?.issues[0]?.message).toBe('must be at most 60 characters');
    expect(reasonSchema.safeParse({ reason: 'x', headline: 'A and B agree on 75' }).success).toBe(
      false,
    );
    expect(reasonSchema.safeParse({ reason: 'x' }).success).toBe(true);
  });
});
