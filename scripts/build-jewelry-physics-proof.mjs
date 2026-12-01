import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/jewelry-physics-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/jewelry-physics-proof.ts'), formats: ['es'], fileName: 'jewelry-physics-proof' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/jewelry-proof.html', 'utf8'))
    .replaceAll('Bijoux — contrôle isolé', 'Bijoux Blender — physique et troisième collection')
    .replace('./jewelry-proof.ts', './jewelry-physics-proof.js'),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve figée :', output);
