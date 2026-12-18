import { defineConfig } from 'vitest/config';

/** The NFR-3.2 load check (`pnpm test:load`): generated data, timed requests. */
export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    include: ['test/load/**/*.check.ts'],
    fileParallelism: false,
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
});
