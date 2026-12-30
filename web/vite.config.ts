import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

/** Minute of the build and a hash of the source it was made from, so a recording can be traced to its page. */
function buildId(): string {
  const h = createHash('sha256'), here = (f: string) => new URL(f, import.meta.url);
  for (const f of ['./index.html', './horde.html', './master.html', './contact.html', ...readdirSync(here('./src')).sort().map((n) => `./src/${n}`)]) h.update(readFileSync(here(f)));
  return `${new Date().toISOString().slice(0, 16)}Z ${h.digest('hex').slice(0, 8)}`;
}

export default defineConfig({
  publicDir: process.env.LAB_PUBLIC ?? 'public', // see scripts/sync-assets.mjs
  define: { __BUILD_ID__: JSON.stringify(buildId()) },
  optimizeDeps: { exclude: ['@mujoco/mujoco'] },
  worker: { format: 'es' },
  build: { rollupOptions: { input: ['index.html', 'horde.html', 'master.html', 'contact.html'] }, target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5173, strictPort: true },
});
