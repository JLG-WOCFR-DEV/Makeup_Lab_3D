import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/lighting-guide-proof');
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    target: 'es2022',
    lib: {
      entry: resolve('scripts/lighting-guide-proof.tsx'),
      formats: ['es'],
      fileName: 'lighting-guide-proof',
      cssFileName: 'lighting-guide-proof',
    },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Guide des éclairages — vérification</title><link rel="stylesheet" href="./lighting-guide-proof.css"><div id="root"></div><script type="module" src="./lighting-guide-proof.js"></script></html>',
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Guide isolé :', output);
