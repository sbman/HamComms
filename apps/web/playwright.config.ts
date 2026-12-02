import { defineConfig, devices } from '@playwright/test';

const PORT = 5180;

// End-to-end tests in a real browser at desktop and phone sizes (TR-10.3).
// Run with `pnpm test:e2e`. The API is mocked per test until Phase 3 adds
// full-stack journeys.
export default defineConfig({
  testDir: 'e2e',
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
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // A separate port, so tests can run while `pnpm dev` is running.
    command: `pnpm exec vite --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
