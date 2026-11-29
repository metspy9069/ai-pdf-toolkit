import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  base: '/',
  build: { rollupOptions: { input: { home: resolve(import.meta.dirname, 'index.html'), app: resolve(import.meta.dirname, 'app.html'), privacy: resolve(import.meta.dirname, 'privacy.html') } } }
});
