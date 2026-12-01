// Bundle de production figé pour la preuve de l'essayage caméra (lot 6, camera-tryon-v1).
// Comme scripts/perf-qualification.vite.config.mjs (window.__makeupLab exposé, dossier public non copié), avec en plus la
// politique de connexion de production (`studio-local-connections` de apps/web-studio/vite.config.ts) : la télémétrie de
// MediaPipe doit y être bloquée comme sur le Site.
// Usage : CAMERA_OUT=output/lot6-camera/dist npx vite build --config scripts/camera-tryon.vite.config.mjs
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import app from '../apps/web-studio/vite.config.ts';

const root = resolve(import.meta.dirname, '../apps/web-studio');
const outDir = resolve(process.env.CAMERA_OUT ?? resolve(import.meta.dirname, '../output/lot6-camera/dist'));
const handle = 'if (import.meta.env.DEV) window.__makeupLab = instance;';
const plugins = app.plugins.flat(Infinity);
if (!plugins.some(plugin => plugin?.name === 'studio-local-connections'))
  throw new Error('Politique de connexion de production introuvable.');

export default defineConfig({
  root,
  plugins: [
    {
      name: 'camera-proof-handle',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0] !== resolve(root, 'src/App.tsx')) return null;
        if (!code.includes(handle))
          throw new Error('App.tsx : exposition de window.__makeupLab introuvable, pilote à adapter.');
        return code.replace(handle, 'window.__makeupLab = instance;');
      },
    },
    ...plugins,
  ],
  optimizeDeps: { include: ['dialkit'] },
  build: { target: 'es2022', outDir, emptyOutDir: true, copyPublicDir: false },
});
