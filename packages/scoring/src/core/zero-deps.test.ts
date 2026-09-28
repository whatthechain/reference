// The main entry has zero runtime dependencies (docs/spec/scoring.md §2): src/index.ts and every
// non-test file under src/core import only relative paths that stay inside src/core. Not even
// `node:` builtins. The computation path also stays free of floating-point and locale APIs.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const coreDir = dirname(fileURLToPath(import.meta.url));
const srcDir = dirname(coreDir);

const isTest = (file: string) => file.endsWith('.test.ts');

function runtimeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return runtimeFiles(path);
    return entry.name.endsWith('.ts') && !isTest(entry.name) ? [path] : [];
  });
}

const files = [join(srcDir, 'index.ts'), ...runtimeFiles(coreDir)];

/** Every module specifier: static and dynamic imports, re-exports, require() and import types. */
function specifiers(file: string): string[] {
  const info = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
  return [...info.importedFiles, ...info.referencedFiles, ...info.typeReferenceDirectives].map(
    (ref) => ref.fileName,
  );
}

/** Every identifier and `import.meta` in the file, from the AST (comments and strings excluded). */
function identifiers(text: string): string[] {
  const source = ts.createSourceFile('file.ts', text, ts.ScriptTarget.Latest, true);
  const names: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) names.push(node.text);
    if (ts.isMetaProperty(node)) names.push('import.meta');
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

const FORBIDDEN_APIS: [RegExp, string][] = [
  [/^Math$/, 'Math (floating point)'],
  [/^(parseFloat|toFixed|toPrecision|toExponential)$/, 'decimal parsing or formatting'],
  [/^(localeCompare|Intl|toLocale\w*)$/, 'locale-dependent API'],
  [/^(import\.meta|require|process|globalThis|Buffer)$/, 'host environment'],
  [/^(Date|performance)$/, 'clock'],
];

describe('zero runtime dependencies', () => {
  it('finds the entry and the core files', () => {
    expect(files.map((file) => relative(srcDir, file)).sort()).toEqual(
      expect.arrayContaining(['index.ts', `core${sep}rank.ts`, `core${sep}score.ts`]),
    );
  });

  it.each(files.map((file) => [relative(srcDir, file), file]))(
    '%s imports only relative paths inside src/core',
    (_name, file) => {
      for (const specifier of specifiers(file)) {
        expect(specifier, `${file}: ${specifier}`).toMatch(/^\.\.?\//);
        const target = resolve(dirname(file), specifier);
        expect(target.startsWith(coreDir + sep), `${file}: ${specifier} leaves src/core`).toBe(
          true,
        );
      }
    },
  );

  it.each(files.map((file) => [relative(srcDir, file), file]))(
    '%s uses no floating-point, locale or host APIs',
    (_name, file) => {
      const names = identifiers(readFileSync(file, 'utf8'));
      for (const [pattern, what] of FORBIDDEN_APIS) {
        expect(
          names.filter((name) => pattern.test(name)),
          `${file} uses ${what}`,
        ).toEqual([]);
      }
    },
  );

  it('sees API use through the AST', () => {
    const names = identifiers(
      "// Math.round\nconst a = 'Date';\nconst b = Math.floor(import.meta.x);",
    );
    expect(names).toContain('Math');
    expect(names).toContain('import.meta');
    expect(names).not.toContain('Date');
    expect(names).not.toContain('round');
  });

  it('catches every kind of specifier', () => {
    const sample = [
      "import a from 'node:fs';",
      "import type { B } from '../schemas/index.ts';",
      "export * from 'zod';",
      "const c = await import('./x.ts');",
      "const d = require('e');",
      "import 'side-effect';",
    ].join('\n');
    const info = ts.preProcessFile(sample, true, true);
    expect(info.importedFiles.map((ref) => ref.fileName)).toEqual([
      'node:fs',
      '../schemas/index.ts',
      'zod',
      './x.ts',
      'e',
      'side-effect',
    ]);
  });
});
