import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const outDir = resolve('output/eyelash-curl-harness');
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
      entry: resolve('scripts/eyelash-curl-proof.tsx'),
      formats: ['es'],
      fileName: 'eyelash-curl-proof',
      cssFileName: 'eyelash-curl-proof',
    },
  },
});
await writeFile(
  resolve(outDir, 'index.html'),
  (await readFile('scripts/eyelash-curl-proof.html', 'utf8')).replace(
    "'./eyelash-curl-proof.tsx'",
    "'./eyelash-curl-proof.js'",
  ),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(outDir, 'assets'), 'dir');
