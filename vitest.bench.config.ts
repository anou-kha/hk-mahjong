import { defineConfig } from 'vitest/config';

/** Separate config for slow bot benchmarks (npm run bench:bots). */
export default defineConfig({
  test: {
    include: ['scripts/**/*.test.ts'],
    environment: 'node',
    testTimeout: 3_600_000,
  },
});
