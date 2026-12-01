// Bundle de production figé pour la qualification de performance (lot P0).
// Seule différence avec `npm run build` : `window.__makeupLab` reste exposé pour l'instrumentation du pilote.
// Usage : PERF_OUT=output/perf-qualification/dist-<id> npx vite build --config scripts/perf-qualification.vite.config.mjs
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// PERF_ROOT permet de figer une autre branche (worktree) avec ce même pilote : <worktree>/apps/web-studio.
const root = resolve(process.env.PERF_ROOT ?? resolve(import.meta.dirname, '../apps/web-studio'));
const outDir = resolve(process.env.PERF_OUT ?? resolve(import.meta.dirname, '../output/perf-qualification/dist'));
const handle = 'if (import.meta.env.DEV) window.__makeupLab = instance;';

export default defineConfig({
  root,
  plugins: [
    {
      name: 'perf-qualification-handle',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0] !== resolve(root, 'src/App.tsx')) return null;
        if (!code.includes(handle))
          throw new Error('App.tsx : exposition de window.__makeupLab introuvable, pilote à adapter.');
        return code.replace(handle, 'window.__makeupLab = instance;');
      },
    },
    react(),
  ],
  optimizeDeps: { include: ['dialkit'] },
  // PERF_MINIFY=0 garde les noms de fonctions pour lire un profil CPU ; les temps mesurés ne valent alors pas qualification.
  build: { target: 'es2022', outDir, emptyOutDir: true, copyPublicDir: false, minify: process.env.PERF_MINIFY !== '0' },
});
