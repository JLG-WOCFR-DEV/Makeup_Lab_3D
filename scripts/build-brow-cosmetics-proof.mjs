import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';

// Bundle figé pour qualifier les sourcils pendant les autres travaux, sans HMR ni IndexedDB.
const output = resolve('output/brow-cosmetics-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    sourcemap: true,
    lib: { entry: resolve('scripts/brow-cosmetics-proof.ts'), formats: ['es'], fileName: 'brow-cosmetics-proof' },
  },
});
const source = await readFile('scripts/brow-cosmetics-proof.html', 'utf8');
await writeFile(
  resolve(output, 'index.html'),
  source.replace("'./brow-cosmetics-proof.ts'", "'./brow-cosmetics-proof.js'"),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve isolée :', output);
