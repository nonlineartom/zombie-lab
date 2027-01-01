import { defineConfig } from 'vite';
// The first person game. Its own page and build: npm run game, npm run game:build.
export default defineConfig({
  root: 'game', base: './',
  optimizeDeps: { exclude: ['@mujoco/mujoco'] },
  worker: { format: 'es' },
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { port: 5180, strictPort: true, fs: { allow: ['..'] } }, preview: { port: 4180, strictPort: true },
});
