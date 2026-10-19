import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * The monitoring dashboard of scrapme (Svelte 5). Built into dashboard/dist and served by MonitorServer.
 *   npm run dashboard:dev     dev server with hot reload; /api goes to a running monitor (MONITOR_URL)
 *   npm run build:dashboard   dashboard/dist
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [svelte()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '/api': process.env.MONITOR_URL ?? 'http://127.0.0.1:3100' },
  },
});
