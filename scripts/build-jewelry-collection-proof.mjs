import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/jewelry-collection-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: {
      entry: resolve('scripts/jewelry-collection-proof.ts'),
      formats: ['es'],
      fileName: 'jewelry-collection-proof',
    },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/jewelry-proof.html', 'utf8'))
    .replaceAll('Bijoux — contrôle isolé', 'Bijoux Blender — deuxième collection')
    .replace('./jewelry-proof.ts', './jewelry-collection-proof.js'),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve figée :', output);
