import { defineConfig } from 'vitest/config';

// The matcher decides what the reference CI, the CMS publish gate, the UI lint and the assistant
// filter let through: 95 % on all four coverage measures.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.test-data.ts'],
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
    },
  },
});
