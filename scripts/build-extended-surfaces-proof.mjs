import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';

// Bundle figé pour qualifier les surfaces pendant les autres travaux, sans HMR ni IndexedDB.
const output = resolve('output/extended-surfaces-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    sourcemap: true,
    lib: { entry: resolve('scripts/extended-surfaces-proof.ts'), formats: ['es'], fileName: 'extended-surfaces-proof' },
  },
});
const source = await readFile('scripts/extended-surfaces-proof.html', 'utf8');
await writeFile(
  resolve(output, 'index.html'),
  source.replace("'./extended-surfaces-proof.ts'", "'./extended-surfaces-proof.js'"),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve isolée :', output);
