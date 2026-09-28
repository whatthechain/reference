// Reads the scored content of a reference tree (method versions, categories, products) through the
// reference parsers. This is deliberately small: full validation with referential integrity is
// `pnpm validate` (tools/release). Here a tree that cannot be scored is an error, reported with
// its file, and the review tools stop.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { compareProductIds, type ProductInput } from '@whatthechain/scoring';
import {
  compareSemver,
  parseAssessment,
  parseCategory,
  parseChanges,
  parseMethodVersion,
  parseProduct,
  toProductInput,
  type Category,
  type ChangeEntry,
  type MethodVersion,
} from '@whatthechain/scoring/schemas';

export class LoadError extends Error {
  override readonly name = 'LoadError';
}

/** Code-unit order for ids and paths: the same in every runtime and locale. */
export function compareText(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

export function readYamlFile<T>(
  root: string,
  path: string,
  parser: (input: unknown, source?: string) => T,
): T {
  const text = readFileSync(join(root, path), 'utf8');
  let data: unknown;
  try {
    data = parse(text);
  } catch (error) {
    throw new LoadError(`${path}: invalid YAML: ${(error as Error).message.split('\n')[0] ?? ''}`);
  }
  return parser(data, path);
}

/** `.yaml` files directly inside `dir` (relative to `root`), sorted; none when `dir` is absent. */
export function yamlFiles(root: string, dir: string): string[] {
  const full = join(root, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.yaml'))
    .map((entry) => `${dir}/${entry.name}`)
    .sort(compareText);
}

function subdirectories(root: string, dir: string): string[] {
  const full = join(root, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort(compareText);
}

export interface ScoredProduct {
  readonly input: ProductInput;
  readonly category: string;
  /** The method version the assessment names. */
  readonly methodVersion: string;
}

export interface ReferenceTree {
  /** Every method version, by version. */
  readonly methods: ReadonlyMap<string, MethodVersion>;
  /** The highest method version: its catalogues decide rules and default weights. */
  readonly active: MethodVersion | null;
  readonly categories: readonly Category[];
  /** Products with an assessment, by product id order. */
  readonly products: readonly ScoredProduct[];
}

/**
 * Loads method/versions/*.yaml, categories/*.yaml and products/<category>/<name>/{product,
 * assessment}.yaml below `root`. Each product is scored against the method version its assessment
 * names, so every criterion of that catalogue is present (not rated = null, never 0). A product
 * directory without an assessment is not rated yet and is skipped.
 */
export function loadTree(root: string): ReferenceTree {
  const methods = new Map<string, MethodVersion>();
  for (const path of yamlFiles(root, 'method/versions')) {
    const method = readYamlFile(root, path, parseMethodVersion);
    if (`method/versions/${method.version}.yaml` !== path) {
      throw new LoadError(`${path}: holds version ${method.version}`);
    }
    methods.set(method.version, method);
  }
  const active =
    [...methods.values()].sort((a, b) => compareSemver(b.version, a.version))[0] ?? null;

  const categories = yamlFiles(root, 'categories').map((path) =>
    readYamlFile(root, path, parseCategory),
  );

  const products: ScoredProduct[] = [];
  for (const category of subdirectories(root, 'products')) {
    for (const name of subdirectories(root, `products/${category}`)) {
      const dir = `products/${category}/${name}`;
      if (!existsSync(join(root, dir, 'assessment.yaml'))) continue;
      const product = readYamlFile(root, `${dir}/product.yaml`, parseProduct);
      const assessment = readYamlFile(root, `${dir}/assessment.yaml`, parseAssessment);
      if (product.id !== `${category}/${name}`) {
        throw new LoadError(`${dir}/product.yaml: id ${product.id} does not match its directory`);
      }
      const method = methods.get(assessment.method_version);
      if (method === undefined) {
        throw new LoadError(
          `${dir}/assessment.yaml: method version ${assessment.method_version} is not in method/versions`,
        );
      }
      products.push({
        input: toProductInput(product, assessment, method),
        category,
        methodVersion: assessment.method_version,
      });
    }
  }
  products.sort((a, b) => compareProductIds(a.input.id, b.input.id));
  return { methods, active, categories, products };
}

/** The entries of one changes file, by path relative to `root`. */
export function loadChanges(root: string, path: string): readonly ChangeEntry[] {
  return readYamlFile(root, path, parseChanges).changes;
}
