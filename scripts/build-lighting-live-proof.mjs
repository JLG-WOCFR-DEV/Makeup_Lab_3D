import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/lighting-live-proof');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/lighting-live-proof.ts'), formats: ['es'], fileName: 'lighting-live-proof' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/lighting-live-proof.html', 'utf8')).replace(
    "'./lighting-live-proof.ts'",
    "'./lighting-live-proof.js'",
  ),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve des aperçus courants :', output);
