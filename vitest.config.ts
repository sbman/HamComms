import { defineConfig } from 'vitest/config';

// Lets editors (and `pnpm vitest` at the root) see every package's tests.
// Each package keeps its own settings, e.g. the API's database test setup.
export default defineConfig({
  test: {
    projects: ['apps/*', 'packages/*'],
  },
});
