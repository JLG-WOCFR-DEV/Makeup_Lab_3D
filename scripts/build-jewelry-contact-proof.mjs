import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/jewelry-contact-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/jewelry-contact-proof.ts'), formats: ['es'], fileName: 'jewelry-contact-proof' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/jewelry-proof.html', 'utf8'))
    .replaceAll('Bijoux — contrôle isolé', 'Pendantes — contacts et modèle CC0')
    .replace('./jewelry-proof.ts', './jewelry-contact-proof.js')
    .replace('img{width:100%}', 'img,video{width:100%;max-width:800px}'),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve figée :', output);
