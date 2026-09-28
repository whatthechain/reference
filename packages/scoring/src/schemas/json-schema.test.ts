import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { staleSchemas, writeSchemas } from '../../scripts/generate-json-schema.ts';
import { FILE_SCHEMAS, renderJsonSchemas, toJsonSchema } from './index.ts';

const temporary: string[] = [];
async function tempDir(): Promise<string> {
  const dir = `${await mkdtemp(join(tmpdir(), 'wtc-schemas-'))}/`;
  temporary.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('JSON Schema output', () => {
  it('reference/schemas is up to date (run pnpm schemas)', async () => {
    expect(await staleSchemas()).toEqual([]);
  });

  it('emits draft 2020-12 with a title for every file format', () => {
    for (const name of Object.keys(FILE_SCHEMAS) as (keyof typeof FILE_SCHEMAS)[]) {
      const schema = toJsonSchema(name);
      expect(Object.keys(schema).slice(0, 3)).toEqual(['$schema', 'title', 'description']);
      expect(schema['$schema']).toBe('https://json-schema.org/draft/2020-12/schema');
    }
  });

  it('carries score null ⇔ confidence null into the assessment schema', () => {
    const text = JSON.stringify(toJsonSchema('assessment'));
    expect(text).toContain('"oneOf"');
    expect(text).toContain('"maximum":100');
  });

  it('renders deterministically with a trailing newline', () => {
    const first = renderJsonSchemas();
    const second = renderJsonSchemas();
    expect([...first.keys()]).toEqual([...second.keys()]);
    for (const [file, content] of first) {
      expect(content).toBe(second.get(file));
      expect(content.endsWith('}\n')).toBe(true);
    }
  });

  it('writes, then reports stale, missing and extra files', async () => {
    const dir = await tempDir();
    expect((await staleSchemas(dir)).length).toBe(Object.keys(FILE_SCHEMAS).length);
    await writeFile(`${dir}old.schema.json`, '{}\n');
    await writeSchemas(dir);
    expect(await staleSchemas(dir)).toEqual([]);
    expect(await readdir(dir)).not.toContain('old.schema.json');

    await writeFile(`${dir}bundle.schema.json`, '{}\n');
    await rm(`${dir}product.schema.json`);
    await writeFile(`${dir}extra.schema.json`, '{}\n');
    expect(await staleSchemas(dir)).toEqual([
      'stale bundle.schema.json',
      'missing product.schema.json',
      'extra extra.schema.json',
    ]);
    expect(await readFile(`${dir}assessment.schema.json`, 'utf8')).toBe(
      renderJsonSchemas().get('assessment.schema.json'),
    );
  });

  it('treats a missing directory as empty', async () => {
    const dir = await tempDir();
    expect((await staleSchemas(`${dir}nope/`)).every((line) => line.startsWith('missing '))).toBe(
      true,
    );
  });
});
