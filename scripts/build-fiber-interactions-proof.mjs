import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';

// Bundle figé pour qualifier le coiffage pendant les autres travaux, sans HMR ni IndexedDB.
const output = resolve('output/fiber-interactions-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    sourcemap: true,
    lib: {
      entry: resolve('scripts/fiber-interactions-proof.ts'),
      formats: ['es'],
      fileName: 'fiber-interactions-proof',
    },
  },
});
const source = await readFile('scripts/fiber-interactions-proof.html', 'utf8');
await writeFile(
  resolve(output, 'index.html'),
  source.replace("'./fiber-interactions-proof.ts'", "'./fiber-interactions-proof.js'"),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve isolée :', output);
