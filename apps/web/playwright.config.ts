import { defineConfig, devices } from '@playwright/test';

const PORT = 5180;

// End-to-end tests in a real browser (TR-10.3), run with `pnpm test:e2e`.
// - smoke.spec.ts fakes the API: layout and accessibility at desktop and phone sizes.
// - fullstack.spec.ts uses the real API, database and Mailpit. It needs the
//   Docker services running and migrated (`pnpm dev` does both); global setup
//   re-seeds the test users.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: 'smoke.spec.ts' },
  ],
  webServer: [
    {
      // A separate port, so tests can run while `pnpm dev` is running.
      command: `pnpm exec vite --port ${PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // The API, reading the repository's .env. Reused if `pnpm dev` already runs it.
      command: 'pnpm --filter @raceorg/api exec tsx src/server.ts',
      url: 'http://127.0.0.1:3000/api/health',
      reuseExistingServer: true,
      cwd: '../..',
    },
  ],
});
