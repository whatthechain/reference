import { defineConfig } from 'vitest/config';

// The scoring core is the reference implementation of every published number, and the schemas
// decide what enters it: 95 % on all four coverage measures for both.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts', 'src/schemas/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.test-data.ts'],
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
    },
  },
});
