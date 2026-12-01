import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/jewelry-roots-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/jewelry-hair-reaction-proof.ts'), formats: ['es'], fileName: 'jewelry-roots-proof' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/jewelry-proof.html', 'utf8'))
    .replaceAll('Bijoux — contrôle isolé', 'Bijoux — dégagement des racines')
    .replace('</title>', '</title><link rel="icon" href="data:,">')
    .replace('./jewelry-proof.ts', './jewelry-roots-proof.js')
    .replace('cb(performance.now()),16', 'cb(performance.now()),50'),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
