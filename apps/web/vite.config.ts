import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import svgr from 'vite-plugin-svgr';

export default defineConfig({
  plugins: [react(), tailwindcss(), svgr()],
  // The icon SVGs live in Docs/ui-assets/icons/, outside this app; resolve the
  // React imports svgr adds to them from this app's dependencies.
  resolve: { dedupe: ['react', 'react-dom'] },
  // Scan every source file for dependencies at startup. Otherwise Vite finds new
  // ones when a lazily loaded page is first opened, re-bundles and reloads every
  // open page, which made the first browser-test run after a change flaky.
  optimizeDeps: { entries: ['index.html', 'src/**/*.tsx'] },
  // Never inline fonts as data: URLs; the page's CSP allows fonts from this
  // site only (font-src 'self'), and browsers fetch only the subsets they need.
  build: { assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined) },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin API in development, matching production (TR-1.6).
    proxy: {
      // The browser tests point this at their own API server (playwright.config.ts).
      '/api': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000',
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
