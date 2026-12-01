import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const outDir = resolve('output/eyelash-styles-harness');
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: {
      entry: resolve('scripts/eyelash-styles-proof.tsx'),
      formats: ['es'],
      fileName: 'eyelash-styles-proof',
      cssFileName: 'eyelash-styles-proof',
    },
  },
});
await writeFile(
  resolve(outDir, 'index.html'),
  (await readFile('scripts/eyelash-styles-proof.html', 'utf8')).replace(
    "'./eyelash-styles-proof.tsx'",
    "'./eyelash-styles-proof.js'",
  ),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(outDir, 'assets'), 'dir');
