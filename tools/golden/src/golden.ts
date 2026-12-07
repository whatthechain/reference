import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  compareProductIds,
  frontier,
  normaliseWeights,
  nullPolicy,
  overall,
  overallConfidence,
  rank,
  type ProductInput,
  type ScoringRules,
  type Weights,
} from '@whatthechain/scoring';
import {
  defaultWeights,
  parseAssessment,
  parseCategory,
  parseMethodVersion,
  parseProduct,
  toProductInput,
  toScoringRules,
} from '@whatthechain/scoring/schemas';

export const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
export const FIXTURES_DIR = join(ROOT, 'fixtures');
export const GOLDEN_DIR = join(ROOT, 'golden');

/** A named weighting. `rules` overrides the method's rules for this case only. */
interface CaseSpec {
  readonly name: string;
  readonly description: string;
  /** `null` means the method version's default weights; `'equal'` weight 1 on every criterion. */
  readonly weights: Weights | null | 'equal';
  readonly rules?: Partial<Pick<ScoringRules, 'nullPolicy'>>;
}

/**
 * The weightings the Appendix A fixture is computed under. Names are stable: py-check and tests
 * use them.
 */
export const CASES: readonly CaseSpec[] = [
  {
    name: 'default',
    description: 'The method version default weights (concept Appendix A: 82/85/79/64).',
    weights: null,
  },
  {
    name: 'control-privacy',
    description: 'Control and privacy at maximum, everything else 0 (concept Appendix A).',
    weights: { control: 100, privacy: 100 },
  },
  {
    name: 'usability-compatibility',
    description: 'Usability and compatibility at maximum, everything else 0 (concept Appendix A).',
    weights: { usability: 100, compatibility: 100 },
  },
  {
    name: 'odd-half-even',
    description:
      'Odd weights summing to 100 that put two products exactly on .5: 84.5 rounds down to 84 and 85.5 up to 86.',
    weights: {
      security: 3,
      control: 23,
      cost: 7,
      regulatory: 15,
      privacy: 19,
      usability: 3,
      recovery: 23,
      compatibility: 7,
    },
  },
  {
    name: 'default-not-fully-rated',
    description:
      'The default weights under the null policy not_fully_rated: a product with a weighted null is listed below the ranking.',
    weights: null,
    rules: { nullPolicy: 'not_fully_rated' },
  },
];

/**
 * The weightings every other fixture is computed under: they name no criterion, so they apply to
 * any catalogue (exchanges, on-ramps, the information-only fixture).
 */
export const GENERIC_CASES: readonly CaseSpec[] = [
  {
    name: 'default',
    description: 'The fixture method version default weights.',
    weights: null,
  },
  {
    name: 'equal',
    description: 'Weight 1 on every criterion of the catalogue.',
    weights: 'equal',
  },
  {
    name: 'default-not-fully-rated',
    description:
      'The default weights under the null policy not_fully_rated: a product with a weighted null is listed below the ranking.',
    weights: null,
    rules: { nullPolicy: 'not_fully_rated' },
  },
];

/** The cases of one fixture: Appendix A keeps its own, every other fixture the generic ones. */
export function casesFor(name: string): readonly CaseSpec[] {
  return name === 'appendix-a' ? CASES : GENERIC_CASES;
}

/** The weights of one case for a fixture. */
export function caseWeights(spec: CaseSpec, fixture: Fixture): Weights {
  if (spec.weights === null) return fixture.defaultWeights;
  if (spec.weights === 'equal') {
    return Object.fromEntries(fixture.rules.criteria.map((criterion) => [criterion, 1]));
  }
  return spec.weights;
}

/** Reads a YAML file (YAML 1.2 core schema) and parses it with a reference schema parser. */
function readYaml<T>(path: string, parser: (input: unknown, source?: string) => T): T {
  return parser(parse(readFileSync(path, 'utf8')), relative(ROOT, path));
}

const yamlIn = (dir: string) =>
  readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .sort()
    .map((file) => join(dir, file));

export interface Fixture {
  readonly name: string;
  readonly methodVersion: string;
  readonly category: string;
  readonly rules: ScoringRules;
  readonly defaultWeights: Weights;
  readonly products: readonly ProductInput[];
}

/**
 * Reads one fixture directory through the reference parsers: `method/*.yaml` (one method version),
 * `categories/*.yaml` (one category) and `products/<category>/<name>/{product,assessment}.yaml`.
 */
export function loadFixture(name: string): Fixture {
  const dir = join(FIXTURES_DIR, name);
  const methods = yamlIn(join(dir, 'method')).map((file) => readYaml(file, parseMethodVersion));
  const categories = yamlIn(join(dir, 'categories')).map((file) => readYaml(file, parseCategory));
  const [method] = methods;
  const [category] = categories;
  if (method === undefined || methods.length !== 1) throw new Error(`${name}: expected one method`);
  if (category === undefined || categories.length !== 1) {
    throw new Error(`${name}: expected one category`);
  }
  const productsDir = join(dir, 'products', category.id);
  const products = readdirSync(productsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const product = readYaml(join(productsDir, entry.name, 'product.yaml'), parseProduct);
      const assessment = readYaml(join(productsDir, entry.name, 'assessment.yaml'), parseAssessment);
      if (product.id !== `${category.id}/${entry.name}`) {
        throw new Error(`${name}: ${product.id} lives in products/${category.id}/${entry.name}`);
      }
      return toProductInput(product, assessment, method);
    })
    .sort((a, b) => compareProductIds(a.id, b.id));
  return {
    name,
    methodVersion: method.version,
    category: category.id,
    rules: toScoringRules(method, category.id),
    defaultWeights: defaultWeights(method, category.id),
    products,
  };
}

const inMethodOrder = <T>(rules: ScoringRules, pick: (criterion: string) => T) =>
  Object.fromEntries(rules.criteria.map((criterion) => [criterion, pick(criterion)]));

const snakeRules = (rules: ScoringRules) => ({
  criteria: [...rules.criteria],
  rounding: rules.rounding,
  tie_break: rules.tieBreak,
  null_policy: rules.nullPolicy,
  overall_confidence: rules.overallConfidence,
  // Method 1.5.0: only where the catalogue sets a threshold, so older golden files stay as they are.
  ...(rules.publication === undefined
    ? {}
    : {
        publication: {
          min_rated_share: rules.publication.minRatedShare,
          required_criteria: [...rules.publication.requiredCriteria],
        },
      }),
});

const byProduct = <T>(products: readonly ProductInput[], pick: (p: ProductInput) => T) =>
  Object.fromEntries(products.map((product) => [product.id, pick(product)]));

/** The golden document for one fixture: inputs, then expected outputs per named weighting. */
export function computeGolden(fixture: Fixture): unknown {
  const { rules, products } = fixture;
  return {
    fixture: fixture.name,
    method_version: fixture.methodVersion,
    category: fixture.category,
    note: 'Generated by `pnpm golden` from fixtures/. Fixtures are never part of a release.',
    rules: snakeRules(rules),
    products: products.map((product) => ({
      id: product.id,
      ...(product.retired === true ? { retired: true } : {}),
      scores: inMethodOrder(rules, (c) => product.scores[c] ?? null),
      confidence: inMethodOrder(rules, (c) => product.confidence[c] ?? null),
      ...(product.notApplicable === undefined
        ? {}
        : {
            not_applicable: rules.criteria.filter((c) => product.notApplicable?.includes(c)),
          }),
    })),
    frontier: frontier(products, rules),
    cases: casesFor(fixture.name).map((spec) => {
      const caseRules: ScoringRules = { ...rules, ...spec.rules };
      const weights = caseWeights(spec, fixture);
      const ranking = rank(products, weights, caseRules);
      return {
        name: spec.name,
        description: spec.description,
        ...(spec.rules?.nullPolicy === undefined
          ? {}
          : { rules: { null_policy: spec.rules.nullPolicy } }),
        weights: inMethodOrder(rules, (c) => weights[c] ?? 0),
        normalised_weights: normaliseWeights(weights, caseRules),
        overall: byProduct(products, (p) => overall(p, weights, caseRules)),
        confidence: byProduct(products, (p) => overallConfidence(p, weights, caseRules)),
        null_policy: byProduct(products, (p) => nullPolicy(p, weights, caseRules)),
        ranking: ranking.ranked.map((entry) => ({
          id: entry.id,
          overall: entry.overall,
          gaps: [...entry.gaps],
        })),
        not_fully_rated: ranking.notFullyRated.map((p) => p.id),
      };
    }),
  };
}

/** Stable formatting: two-space JSON in construction order, one trailing newline. */
export function serialise(document: unknown): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

/**
 * Fixtures with a method that are not scoring fixtures: `research-data` (RD-M1 of the platform)
 * pins the research data blocks, not the scoring, and spans two categories; `product-facts` (PF-M1)
 * pins the offers and the new measurements. Neither has a golden file.
 */
const NOT_SCORING_FIXTURES = new Set(['research-data', 'product-facts']);

/** The scoring fixtures: directories of fixtures/ with a method (fixtures/committee has none). */
export function fixtureNames(): string[] {
  return readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(FIXTURES_DIR, entry.name, 'method')))
    .filter((entry) => !NOT_SCORING_FIXTURES.has(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** Every golden file with its expected content, keyed by path relative to the repository root. */
export function goldenFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (const name of fixtureNames()) {
    const fixture = loadFixture(name);
    const path = join('golden', fixture.methodVersion, `${name}.json`);
    files.set(path, serialise(computeGolden(fixture)));
  }
  return files;
}

/** Every committed golden file, relative to the repository root. */
export function committedGoldenFiles(): string[] {
  let entries: string[];
  try {
    entries = readdirSync(GOLDEN_DIR, { recursive: true, encoding: 'utf8' });
  } catch {
    return [];
  }
  return entries
    .filter((file) => file.endsWith('.json'))
    .map((file) => relative(ROOT, join(GOLDEN_DIR, file)))
    .sort();
}

/** Paths whose committed content differs from the computed one, or that should not exist. */
export function staleGoldenFiles(expected: Map<string, string>): string[] {
  const stale: string[] = [];
  for (const [path, content] of expected) {
    let committed: string | null = null;
    try {
      committed = readFileSync(join(ROOT, path), 'utf8');
    } catch {
      committed = null;
    }
    if (committed !== content) stale.push(path);
  }
  for (const path of committedGoldenFiles()) if (!expected.has(path)) stale.push(path);
  return stale.sort();
}

