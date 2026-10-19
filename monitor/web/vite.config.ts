import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * The dashboard of the scrapme monitor (Svelte 5). Built into web/dist and served by MonitorServer.
 *   npm run dev:web     dev server with hot reload; /api goes to a running monitor (MONITOR_URL, default :3100)
 *   npm run build:web   web/dist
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
