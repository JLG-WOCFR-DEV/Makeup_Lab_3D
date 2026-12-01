import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const out = resolve(process.env.PROOF_BUILD_OUT ?? 'output/look-templates-harness');
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.DEV': 'true' },
  build: {
    outDir: out,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    sourcemap: true,
    lib: {
      entry: resolve('scripts/look-templates-bootstrap.ts'),
      formats: ['es'],
      fileName: 'studio',
      cssFileName: 'studio',
    },
  },
});
await symlink(resolve('apps/web-studio/public/assets'), resolve(out, 'assets'), 'dir');
await writeFile(
  resolve(out, 'index.html'),
  '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Styles — preuve isolée</title><link rel="stylesheet" href="./studio.css"><div id="root"></div><script type="module" src="./studio.js"></script></html>',
);
