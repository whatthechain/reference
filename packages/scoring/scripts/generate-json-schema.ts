/**
 * Writes reference/schemas/<name>.schema.json from the Zod schemas (`pnpm schemas`), or with
 * `--check` fails when a file is stale, missing or no longer generated (`pnpm schemas:check`).
 * Runs on Node 24 with native type stripping.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { renderJsonSchemas } from '../src/schemas/json-schema.ts';

export const SCHEMAS_DIR = fileURLToPath(new URL('../../../schemas/', import.meta.url));

/** Differences between the generated schemas and `dir`: stale, missing and extra files. */
export async function staleSchemas(dir: string = SCHEMAS_DIR): Promise<string[]> {
  const expected = renderJsonSchemas();
  const present = await listSchemaFiles(dir);
  const problems: string[] = [];
  for (const [file, content] of expected) {
    if (!present.includes(file)) problems.push(`missing ${file}`);
    else if ((await readFile(`${dir}${file}`, 'utf8')) !== content) problems.push(`stale ${file}`);
  }
  for (const file of present) {
    if (!expected.has(file)) problems.push(`extra ${file}`);
  }
  return problems;
}

async function listSchemaFiles(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((file) => file.endsWith('.schema.json'));
  } catch {
    return [];
  }
}

export async function writeSchemas(dir: string = SCHEMAS_DIR): Promise<void> {
  const expected = renderJsonSchemas();
  await mkdir(dir, { recursive: true });
  for (const file of await listSchemaFiles(dir)) {
    if (!expected.has(file)) await rm(`${dir}${file}`);
  }
  for (const [file, content] of expected) await writeFile(`${dir}${file}`, content);
}

if (import.meta.main) {
  if (process.argv.includes('--check')) {
    const problems = await staleSchemas();
    if (problems.length > 0) {
      console.error(`schemas/ is out of date (run pnpm schemas):\n  ${problems.join('\n  ')}`);
      process.exitCode = 1;
    } else {
      console.log('schemas/ is up to date');
    }
  } else {
    await writeSchemas();
    console.log(`wrote ${String(renderJsonSchemas().size)} schemas to ${SCHEMAS_DIR}`);
  }
}
