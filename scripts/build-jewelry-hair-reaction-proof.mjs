import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/jewelry-hair-reaction-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: {
      entry: resolve('scripts/jewelry-hair-reaction-proof.ts'),
      formats: ['es'],
      fileName: 'jewelry-hair-reaction-proof',
    },
  },
});
// Borner la cadence de la preuve pour ne pas saturer la file GPU du Mac partagé.
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/jewelry-proof.html', 'utf8'))
    .replaceAll('Bijoux — contrôle isolé', 'Bijoux — réaction des mèches')
    .replace('./jewelry-proof.ts', './jewelry-hair-reaction-proof.js')
    .replace('cb(performance.now()),16', 'cb(performance.now()),50'),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve figée :', output);
