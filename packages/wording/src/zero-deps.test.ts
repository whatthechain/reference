// @whatthechain/wording has zero runtime dependencies: every non-test file under src imports only
// relative paths inside src (not even `node:` builtins), and nothing depends on the host or the
// runtime's locale data.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const srcDir = dirname(fileURLToPath(import.meta.url));
const isTestOnly = (file: string) => file.endsWith('.test.ts') || file.endsWith('.test-data.ts');

const files = readdirSync(srcDir)
  .filter((file) => file.endsWith('.ts') && !isTestOnly(file))
  .map((file) => join(srcDir, file));

function specifiers(file: string): string[] {
  const info = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
  return [...info.importedFiles, ...info.referencedFiles, ...info.typeReferenceDirectives].map(
    (ref) => ref.fileName,
  );
}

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
  [/^(localeCompare|Intl|toLocale\w*)$/, 'locale-dependent API'],
  [/^(import\.meta|require|process|globalThis|Buffer|fetch)$/, 'host environment'],
  [/^(Date|performance)$/, 'clock'],
];

describe('zero runtime dependencies', () => {
  it('finds the runtime files', () => {
    expect(files.map((file) => relative(srcDir, file)).sort()).toEqual([
      'index.ts',
      'matcher.ts',
      'normalise.ts',
      'pattern.ts',
      'types.ts',
    ]);
  });

  it.each(files.map((file) => [relative(srcDir, file), file]))(
    '%s imports only relative paths inside src',
    (_name, file) => {
      for (const specifier of specifiers(file)) {
        expect(specifier, `${file}: ${specifier}`).toMatch(/^\.\//);
        expect(resolve(dirname(file), specifier).startsWith(srcDir + sep)).toBe(true);
      }
    },
  );

  it.each(files.map((file) => [relative(srcDir, file), file]))(
    '%s uses no locale or host APIs',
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
});
