/** Shared test inputs. Fictional values only (architecture, Appendix A). */

export const CRITERIA = [
  'security',
  'control',
  'cost',
  'regulatory',
  'privacy',
  'usability',
  'recovery',
  'compatibility',
] as const;

export function methodSample() {
  return {
    version: '1.0.0',
    rules: {
      rounding: 'half_even',
      tie_break: 'product_id_ascii',
      null_policy: 'ranked_with_gap',
      overall_confidence: 'lowest_weighted',
    },
    catalogues: {
      'hardware-wallets': {
        criteria: CRITERIA.map((id) => ({
          id,
          name: id[0]?.toUpperCase() + id.slice(1),
          description: `What ${id} measures.`,
          ...(id === 'security'
            ? {
                sub_criteria: {
                  scale: 1000,
                  items: [
                    { id: 'secure-element', name: 'Secure element', description: 'Hardware.' },
                    { id: 'audits', name: 'Audits', description: 'Independent audits.' },
                  ],
                },
              }
            : {}),
        })),
        default_weights: {
          security: 20,
          control: 15,
          cost: 10,
          regulatory: 10,
          privacy: 15,
          usability: 10,
          recovery: 5,
          compatibility: 15,
        },
      },
    },
  };
}

/** The assessment example of architecture Appendix A, verbatim. */
export const APPENDIX_A_ASSESSMENT = `product_id: hardware-wallets/example-a
method_version: 1.0.0
criteria:
  security:
    score: 94
    confidence: high
    rationale: Secure element, open-source firmware, two independent audits, no known key-extraction incident.
    evidence: [ev-001, ev-002, ev-007]
  privacy:
    score: 78
    confidence: medium
    rationale: Companion app sends telemetry by default; can be disabled; no address reuse warnings.
    evidence: [ev-011]
  recovery:
    score: null            # not tested yet: shown as "not tested", never as 0
    confidence: null
`;

export const PRODUCT_A = {
  id: 'hardware-wallets/example-a',
  category: 'hardware-wallets',
  name: 'Hardware A',
  availability: ['DE', 'AT'],
};

/** The bundle example of architecture Appendix A, with a real checksum in place of "sha256:…". */
export const APPENDIX_A_BUNDLE = `{
  "tag": "ratings-2026-10-15",
  "method_version": "1.0.0",
  "scoring_version": "1.0.3",
  "generated_at": "2026-10-15T09:00:00Z",
  "licence": "TODO",
  "categories": {
    "hardware-wallets": {
      "default_weights": { "security": 25, "control": 20, "cost": 10, "regulatory": 10, "privacy": 15, "usability": 10, "recovery": 5, "compatibility": 5 },
      "frontier": { "security": 94, "privacy": 91 },
      "products": {
        "hardware-wallets/example-a": { "scores": { "security": 94, "privacy": 78, "recovery": null }, "overall_default": 82 }
      }
    }
  },
  "changes": [ { "product": "hardware-wallets/example-a", "criterion": "privacy", "old": 74, "new": 78, "reason": "Telemetry opt-out added in firmware 2.3", "sources": ["src-vendor-release-notes-2-3"] } ],
  "checksums": { "products/hardware-wallets/example-a/assessment.yaml": "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08" }
}`;
