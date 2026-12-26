import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  // Lets several test servers run side by side without reloading each other.
  cacheDir: process.env.VITE_CACHE || 'node_modules/.vite',
  server: { hmr: process.env.NO_HMR ? false : undefined },
});
