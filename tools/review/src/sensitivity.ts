// Sensitivity report for method changes (P2-M2): how the default ranking and the frontier of every
// category move from one method version to the next, measured on the fixtures and the rated
// products of the tree, and how far each default weight of the new version has to move before the
// first place of a list changes.
//
// Deterministic: integer weights, the scoring core's own ranking (including its tie-break), and
// every list in code-unit order. Products are scored under each method version's catalogue by
// criterion id; a criterion the catalogue has but the assessment lacks is not rated (null, never
// 0), and assessed criteria the catalogue does not have are ignored.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  frontier,
  normaliseWeights,
  rank,
  type Confidence,
  type CriterionId,
  type ProductInput,
  type Score,
  type ScoringRules,
  type Weights,
} from '@whatthechain/scoring';
import {
  compareSemver,
  defaultWeights,
  parseAssessment,
  parseProduct,
  toScoringRules,
  type MethodVersion,
} from '@whatthechain/scoring/schemas';
import { compareText, LoadError, readYamlFile } from './load.ts';

export const SENSITIVITY_MARKER = '<!-- wtc-sensitivity -->';

/** How far a single weight is searched upwards (the reader's sliders are not capped lower). */
export const MAX_RAISE = 100;

export interface SensitivityProduct {
  readonly id: string;
  readonly category: string;
  /** Where the product comes from: a fixture directory name, or `products` for the tree. */
  readonly origin: string;
  readonly retired: boolean;
  readonly scores: Readonly<Record<CriterionId, Score>>;
  readonly confidence: Readonly<Record<CriterionId, Confidence | null>>;
  /** Criteria the assessment marks `applicable: false` (method 1.5.0, rule 8). */
  readonly notApplicable: readonly CriterionId[];
}

const subdirectories = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort(compareText)
    : [];

/** Rated products below `<base>/products/<category>/<name>/` (relative to root). */
function productsIn(root: string, base: string, origin: string): SensitivityProduct[] {
  const out: SensitivityProduct[] = [];
  const productsDir = base === '' ? 'products' : `${base}/products`;
  for (const category of subdirectories(join(root, productsDir))) {
    for (const name of subdirectories(join(root, productsDir, category))) {
      const dir = `${productsDir}/${category}/${name}`;
      if (!existsSync(join(root, dir, 'assessment.yaml'))) continue;
      const product = readYamlFile(root, `${dir}/product.yaml`, parseProduct);
      const assessment = readYamlFile(root, `${dir}/assessment.yaml`, parseAssessment);
      if (product.id !== `${category}/${name}` || assessment.product_id !== product.id) {
        throw new LoadError(`${dir}: product and assessment ids must be ${category}/${name}`);
      }
      const scores: Record<CriterionId, Score> = {};
      const confidence: Record<CriterionId, Confidence | null> = {};
      const notApplicable: CriterionId[] = [];
      for (const [criterion, entry] of Object.entries(assessment.criteria)) {
        scores[criterion] = entry.score;
        confidence[criterion] = entry.confidence;
        if (entry.confidence === null && entry.applicable === false) notApplicable.push(criterion);
      }
      out.push({
        id: product.id,
        category,
        origin,
        retired: product.retired,
        scores,
        confidence,
        notApplicable,
      });
    }
  }
  return out;
}

/**
 * Every rated product of the tree at `root`: each fixture directory's products (fictional test
 * data) and the reference products. Product ids must be unique across them.
 */
export function loadSensitivityProducts(root: string): SensitivityProduct[] {
  const products = [
    ...subdirectories(join(root, 'fixtures')).flatMap((name) =>
      productsIn(root, `fixtures/${name}`, name),
    ),
    ...productsIn(root, '', 'products'),
  ];
  const seen = new Map<string, string>();
  for (const product of products) {
    const other = seen.get(product.id);
    if (other !== undefined) {
      throw new LoadError(`product ${product.id} is in both ${other} and ${product.origin}`);
    }
    seen.set(product.id, product.origin);
  }
  return products.sort((a, b) => compareText(a.id, b.id));
}

/** The scoring input of a product under one catalogue: its criteria only, missing ones null. */
function inputFor(product: SensitivityProduct, rules: ScoringRules): ProductInput {
  const scores: Record<CriterionId, Score> = {};
  const confidence: Record<CriterionId, Confidence | null> = {};
  for (const criterion of rules.criteria) {
    scores[criterion] = Object.hasOwn(product.scores, criterion)
      ? (product.scores[criterion] ?? null)
      : null;
    confidence[criterion] = Object.hasOwn(product.confidence, criterion)
      ? (product.confidence[criterion] ?? null)
      : null;
  }
  const notApplicable = rules.criteria.filter((criterion) =>
    product.notApplicable.includes(criterion),
  );
  return {
    id: product.id,
    scores,
    confidence,
    retired: product.retired,
    ...(notApplicable.length > 0 ? { notApplicable } : {}),
  };
}

export interface RankRow {
  readonly id: string;
  readonly overall: number;
  readonly gaps: readonly CriterionId[];
}

/** One category under one method version. */
export interface CategoryView {
  readonly rules: ScoringRules;
  readonly weights: Weights;
  readonly ranking: readonly RankRow[];
  readonly notFullyRated: readonly string[];
  readonly frontier: Readonly<Record<CriterionId, number | null>>;
}

/** Moving one weight until the first place changes; null when it never does in the range. */
export interface Margin {
  readonly delta: number;
  readonly leader: string;
}

export interface WeightMargin {
  readonly criterion: CriterionId;
  readonly weight: number;
  readonly raise: Margin | null;
  readonly lower: Margin | null;
}

export type CategoryStatus = 'new' | 'removed' | 'changed' | 'unchanged';

export interface CategorySensitivity {
  readonly id: string;
  readonly status: CategoryStatus;
  readonly before: CategoryView | null;
  readonly after: CategoryView | null;
  /** Products of the category, in id order, and where they come from. */
  readonly products: readonly { id: string; origin: string; retired: boolean }[];
  /** Under the new version; empty when fewer than two products are ranked. */
  readonly margins: readonly WeightMargin[];
}

export interface SensitivityReport {
  readonly from: string | null;
  readonly to: string;
  readonly categories: readonly CategorySensitivity[];
  /** Categories with products but no catalogue in either version (such as fixture-only ones). */
  readonly uncatalogued: readonly string[];
}

/** The first place under a raw weighting, scaled to 100 as the reader's list does. */
function leaderOf(inputs: readonly ProductInput[], weights: Weights, rules: ScoringRules) {
  let sum = 0;
  for (const criterion of rules.criteria) sum += weights[criterion] ?? 0;
  if (sum === 0) return null;
  return rank(inputs, normaliseWeights(weights, rules), rules).ranked[0]?.id ?? null;
}

function view(method: MethodVersion, category: string, products: readonly SensitivityProduct[]) {
  const rules = toScoringRules(method, category);
  const weights = defaultWeights(method, category);
  const inputs = products.map((product) => inputFor(product, rules));
  const ranking = rank(inputs, weights, rules);
  return {
    inputs,
    view: {
      rules,
      weights,
      ranking: ranking.ranked.map((entry) => ({ ...entry, gaps: [...entry.gaps] })),
      notFullyRated: ranking.notFullyRated.map((product) => product.id),
      frontier: frontier(inputs, rules),
    } satisfies CategoryView,
  };
}

/**
 * For every criterion: the smallest whole-number increase and decrease of its default weight, all
 * other weights held, that changes the first place of the default ranking.
 */
export function weightMargins(
  inputs: readonly ProductInput[],
  weights: Weights,
  rules: ScoringRules,
): WeightMargin[] {
  const leader = leaderOf(inputs, weights, rules);
  const search = (criterion: CriterionId, steps: number, sign: 1 | -1): Margin | null => {
    const base = weights[criterion] ?? 0;
    for (let delta = 1; delta <= steps; delta += 1) {
      const moved = { ...weights, [criterion]: base + sign * delta };
      const next = leaderOf(inputs, moved, rules);
      if (next !== null && next !== leader) return { delta, leader: next };
    }
    return null;
  };
  return rules.criteria.map((criterion) => {
    const weight = weights[criterion] ?? 0;
    return {
      criterion,
      weight,
      raise: search(criterion, MAX_RAISE, 1),
      lower: search(criterion, weight, -1),
    };
  });
}

const sameCatalogue = (a: CategoryView, b: CategoryView) =>
  a.rules.criteria.join(',') === b.rules.criteria.join(',') &&
  a.rules.criteria.every((criterion) => a.weights[criterion] === b.weights[criterion]) &&
  a.rules.nullPolicy === b.rules.nullPolicy;

/** Compares two method versions (`from` may be null: nothing before) on the given products. */
export function sensitivity(
  from: MethodVersion | null,
  to: MethodVersion,
  products: readonly SensitivityProduct[],
): SensitivityReport {
  const ids = new Set([
    ...Object.keys(to.catalogues),
    ...(from === null ? [] : Object.keys(from.catalogues)),
  ]);
  const categories: CategorySensitivity[] = [];
  for (const id of [...ids].sort(compareText)) {
    const members = products.filter((product) => product.category === id);
    const before =
      from !== null && Object.hasOwn(from.catalogues, id) ? view(from, id, members) : null;
    const after = Object.hasOwn(to.catalogues, id) ? view(to, id, members) : null;
    let status: CategoryStatus;
    if (before === null) status = 'new';
    else if (after === null) status = 'removed';
    else status = sameCatalogue(before.view, after.view) ? 'unchanged' : 'changed';
    const margins =
      after !== null && after.view.ranking.length >= 2
        ? weightMargins(after.inputs, after.view.weights, after.view.rules)
        : [];
    categories.push({
      id,
      status,
      before: before?.view ?? null,
      after: after?.view ?? null,
      products: members.map((product) => ({
        id: product.id,
        origin: product.origin,
        retired: product.retired,
      })),
      margins,
    });
  }
  const uncatalogued = [...new Set(products.map((product) => product.category))]
    .filter((id) => !ids.has(id))
    .sort(compareText);
  return { from: from?.version ?? null, to: to.version, categories, uncatalogued };
}

/**
 * The two method versions to compare in one tree: `to` (default the highest) and `from` (default
 * the highest version below `to`, or none).
 */
export function pickVersions(
  methods: ReadonlyMap<string, MethodVersion>,
  from: string | undefined,
  to: string | undefined,
): { from: MethodVersion | null; to: MethodVersion } {
  const versions = [...methods.keys()].sort(compareSemver);
  const get = (version: string) => {
    const method = methods.get(version);
    if (method === undefined) {
      throw new LoadError(
        `method version ${version} is not in method/versions (${versions.join(', ')})`,
      );
    }
    return method;
  };
  const target = to ?? versions.at(-1);
  if (target === undefined) throw new LoadError('no method version in method/versions');
  const after = get(target);
  const earlier = versions.filter((version) => compareSemver(version, target) < 0).at(-1);
  const source = from ?? earlier;
  return { from: source === undefined ? null : get(source), to: after };
}

// Markdown ------------------------------------------------------------------------------------

const cell = (text: string) => text.replaceAll('|', '\\|');
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [
    `| ${head.join(' | ')} |`,
    `| ${head.map((_, i) => (i === 0 ? '---' : '---:')).join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
  ].join('\n');

const short = (id: string) => id.slice(id.indexOf('/') + 1);

function position(viewOf: CategoryView | null, id: string) {
  if (viewOf === null) return { rank: '–', overall: '–' };
  const index = viewOf.ranking.findIndex((row) => row.id === id);
  if (index === -1) {
    return viewOf.notFullyRated.includes(id)
      ? { rank: 'not ranked', overall: 'not fully rated' }
      : { rank: '–', overall: '–' };
  }
  const row = viewOf.ranking[index] as RankRow;
  const gaps = row.gaps.length === 0 ? '' : ` (not rated: ${row.gaps.join(', ')})`;
  return { rank: String(index + 1), overall: `${String(row.overall)}${gaps}` };
}

function move(before: CategoryView | null, after: CategoryView | null, id: string): string {
  if (before === null || after === null) return '–';
  const a = before.ranking.findIndex((row) => row.id === id);
  const b = after.ranking.findIndex((row) => row.id === id);
  if (a === -1 || b === -1) return a === b ? '–' : 'in or out';
  if (a === b) return '=';
  return a > b ? `up ${String(a - b)}` : `down ${String(b - a)}`;
}

const margin = (value: Margin | null, sign: string, limit: string) =>
  value === null ? `no change ${limit}` : `${sign}${String(value.delta)} → ${short(value.leader)}`;

const STATUS: Record<CategoryStatus, (from: string, to: string) => string> = {
  new: (_, to) => `new in ${to}`,
  removed: (_, to) => `removed in ${to}`,
  changed: () => 'catalogue changed',
  unchanged: () => 'catalogue unchanged',
};

function renderCategory(entry: CategorySensitivity, from: string, to: string): string[] {
  const lines = [`### \`${entry.id}\` (${STATUS[entry.status](from, to)})`, ''];
  const weightsText = (v: CategoryView) =>
    v.rules.criteria
      .map((criterion) => `${criterion} ${String(v.weights[criterion] ?? 0)}`)
      .join(', ');
  if (entry.before !== null && entry.status !== 'unchanged') {
    lines.push(`Default weights ${from}: ${weightsText(entry.before)}.`, '');
  }
  if (entry.after !== null) lines.push(`Default weights ${to}: ${weightsText(entry.after)}.`, '');
  if (entry.products.length === 0) {
    lines.push('No rated products or fixtures in this category.', '');
    return lines;
  }
  const origins = [...new Set(entry.products.map((product) => product.origin))].sort(compareText);
  lines.push(`Products: ${String(entry.products.length)} (from ${origins.join(', ')}).`, '');

  const order = [
    ...(entry.after ?? entry.before)!.ranking.map((row) => row.id),
    ...entry.products.map((product) => product.id),
  ].filter((id, index, all) => all.indexOf(id) === index);
  lines.push(
    table(
      ['Product', `Rank ${from}`, `Overall ${from}`, `Rank ${to}`, `Overall ${to}`, 'Move'],
      order.map((id) => {
        const a = position(entry.before, id);
        const b = position(entry.after, id);
        if (entry.products.some((product) => product.id === id && product.retired)) {
          return [short(id), 'retired', '–', 'retired', '–', '–'];
        }
        return [
          short(id),
          a.rank,
          a.overall,
          b.rank,
          b.overall,
          move(entry.before, entry.after, id),
        ];
      }),
    ),
    '',
  );

  const criteria = [
    ...(entry.after?.rules.criteria ?? []),
    ...(entry.before?.rules.criteria ?? []),
  ].filter((criterion, index, all) => all.indexOf(criterion) === index);
  const front = (v: CategoryView | null, criterion: string) =>
    v === null || !v.rules.criteria.includes(criterion)
      ? '–'
      : String(v.frontier[criterion] ?? 'not rated');
  const frontierChanged = criteria.some(
    (criterion) => front(entry.before, criterion) !== front(entry.after, criterion),
  );
  if (entry.status === 'unchanged' || !frontierChanged) {
    const v = (entry.after ?? entry.before) as CategoryView;
    lines.push(
      `Frontier${entry.before !== null && entry.after !== null ? ' (unchanged)' : ''}: ${criteria
        .map((criterion) => `${criterion} ${front(v, criterion)}`)
        .join(', ')}.`,
      '',
    );
  } else {
    lines.push(
      table(
        ['Frontier', from, to],
        criteria.map((criterion) => [
          criterion,
          front(entry.before, criterion),
          front(entry.after, criterion),
        ]),
      ),
      '',
    );
  }

  if (entry.after !== null) {
    const leader = entry.after.ranking[0];
    if (entry.margins.length === 0 || leader === undefined) {
      lines.push('Weight margins: fewer than two ranked products.', '');
    } else {
      lines.push(
        `Weight margins under ${to}: how far one default weight must move, all others held and the weighting scaled to 100 as the reader's list does, before \`${short(leader.id)}\` loses first place.`,
        '',
        table(
          ['Criterion', 'Default weight', 'Raise by', 'Lower by'],
          entry.margins.map((m) => [
            m.criterion,
            String(m.weight),
            margin(m.raise, '+', `up to +${String(MAX_RAISE)}`),
            m.weight === 0 ? 'already 0' : margin(m.lower, '−', 'down to 0'),
          ]),
        ),
        '',
      );
    }
  }
  return lines;
}

/** The report as Markdown, starting with the marker line CI uses to find its comment. */
export function renderSensitivity(
  report: SensitivityReport,
  refs?: { base: string; head: string },
): string {
  const from = report.from ?? 'none';
  const lines = [
    SENSITIVITY_MARKER,
    `## Method sensitivity: ${from} → ${report.to}`,
    '',
    ...(refs === undefined ? [] : [`Base \`${refs.base}\`, head \`${refs.head}\`.`, '']),
    'Default rankings and frontiers per category under both method versions, on the fixtures (fictional test data) and the rated products of the tree. Each product is scored by criterion id under each catalogue; a criterion it has no score for is not rated, never 0.',
    '',
  ];
  const changed = report.categories.filter((entry) => entry.status !== 'unchanged');
  lines.push(
    changed.length === 0
      ? 'No catalogue changed.'
      : `Changed: ${changed.map((entry) => `\`${entry.id}\` (${STATUS[entry.status](from, report.to)})`).join(', ')}.`,
    '',
  );
  for (const entry of report.categories) lines.push(...renderCategory(entry, from, report.to));
  if (report.uncatalogued.length > 0) {
    lines.push(
      `Not compared (no catalogue in either version): ${report.uncatalogued.map((id) => `\`${id}\``).join(', ')}.`,
      '',
    );
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
