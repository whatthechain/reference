// `node src/cli.ts write` regenerates golden/ from the fixtures; `check` fails when it is stale.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, committedGoldenFiles, goldenFiles, staleGoldenFiles } from './golden.ts';

function main(mode: string | undefined): number {
  const expected = goldenFiles();
  if (mode === 'write') {
    for (const path of committedGoldenFiles()) {
      if (!expected.has(path)) rmSync(join(ROOT, path));
    }
    for (const [path, content] of expected) {
      mkdirSync(dirname(join(ROOT, path)), { recursive: true });
      writeFileSync(join(ROOT, path), content);
      console.log(`wrote ${path}`);
    }
    return 0;
  }
  if (mode === 'check') {
    const stale = staleGoldenFiles(expected);
    if (stale.length === 0) {
      console.log(`golden files up to date (${expected.size})`);
      return 0;
    }
    console.error(`golden files are stale, run \`pnpm golden\`:\n${stale.map((p) => `  ${p}`).join('\n')}`);
    return 1;
  }
  console.error('usage: cli.ts write|check');
  return 2;
}

process.exitCode = main(process.argv[2]);
