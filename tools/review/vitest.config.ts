import { defineConfig } from 'vitest/config';

// The tests build temporary git repositories from the fixture tree, so they are slower than unit
// tests: a generous timeout, and coverage over the tool sources.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.test-data.ts'],
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
    },
  },
});
