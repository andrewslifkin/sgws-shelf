import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The UI is built into ./dist and served by the Shelf server.
// `npm run dev:ui` runs Vite on :5173 and proxies /api to a running server.
export default defineConfig({
  root: 'ui',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:4100', changeOrigin: true } },
  },
});
