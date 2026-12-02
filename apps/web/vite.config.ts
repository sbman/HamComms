import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin API in development, matching production (TR-1.6).
    proxy: {
      '/api': 'http://127.0.0.1:3000',
    },
  },
});
