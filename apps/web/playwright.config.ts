import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

type WebServer = Extract<PlaywrightTestConfig['webServer'], unknown[]>[number];

// The tests' own API, so they don't share the development server's sign-in rate limit.
const API_PORT = 3100;
/**
 * `E2E_TARGET=production`: run the suite against the production build instead
 * (`pnpm build` first): the bundled API serving the built web app, with the
 * production page CSP. `pnpm test:e2e:prod` does both.
 */
const PRODUCTION = process.env.E2E_TARGET === 'production';
const PORT = PRODUCTION ? API_PORT : 5180;
if (PRODUCTION) process.loadEnvFile('../../.env');

// Empty settings count as unset, and .env never overrides what's set here.
const NO_MAP_BUCKET = {
  MAP_TILES_S3_ENDPOINT: '',
  MAP_TILES_S3_BUCKET: '',
  MAP_TILES_S3_ACCESS_KEY_ID: '',
  MAP_TILES_S3_SECRET_ACCESS_KEY: '',
};

const devServers: WebServer[] = [
  {
    // A separate port, so tests can run while `pnpm dev` is running.
    command: `pnpm exec vite --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
  },
  {
    // The API, reading the repository's .env; these variables take precedence.
    command: 'pnpm --filter @hamcomms/api exec tsx src/server.ts',
    url: `http://127.0.0.1:${API_PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    cwd: '../..',
    env: {
      API_PORT: String(API_PORT),
      // The address the browser uses: security keys (WebAuthn) check it, and email links use it.
      APP_URL: `http://localhost:${PORT}`,
      AUTH_RATE_LIMIT_PER_MINUTE: '1000',
      // Tests never call the real place lookup (Nominatim's usage policy, TR-13.6), or callook.info.
      GEOCODER_URL: 'off',
      LICENCE_LOOKUP_URL: 'off',
      // Map data from the local extract, never a real bucket (TR-13.14).
      ...NO_MAP_BUCKET,
    },
  },
];

const productionServer: WebServer = {
  command: 'node --enable-source-maps apps/api/dist/server.js',
  url: `http://127.0.0.1:${API_PORT}/api/health`,
  reuseExistingServer: false,
  cwd: '../..',
  env: {
    NODE_ENV: 'production',
    DEV_ROLE_SWITCHER: 'false',
    API_PORT: String(API_PORT),
    APP_URL: `http://localhost:${API_PORT}`,
    WEB_DIST_PATH: 'apps/web/dist',
    AUTH_RATE_LIMIT_PER_MINUTE: '1000',
    GEOCODER_URL: 'off',
    LICENCE_LOOKUP_URL: 'off',
    // Map data from the local extract, never a real bucket (TR-13.14).
    ...NO_MAP_BUCKET,
  },
};

// End-to-end tests in a real browser (TR-10.3), run with `pnpm test:e2e`.
// - smoke.spec.ts fakes the API: layout and accessibility at desktop and phone sizes.
// - fullstack.spec.ts uses the real API, database and Mailpit. It needs the
//   Docker services running and migrated (`pnpm dev` does both); global setup
//   re-seeds the test users. It starts its own API on port 3100 (with a high
//   sign-in rate limit, since the suite signs in many times a minute) and a
//   Vite server on 5180 that sends /api there, so `pnpm dev` can keep running.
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
  webServer: PRODUCTION ? [productionServer] : devServers,
});
