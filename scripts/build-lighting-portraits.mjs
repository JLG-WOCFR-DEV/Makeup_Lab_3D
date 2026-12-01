import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/lighting-portraits-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/lighting-portraits.ts'), formats: ['es'], fileName: 'lighting-portraits' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/lighting-portraits.html', 'utf8')).replace(
    "'./lighting-portraits.ts'",
    "'./lighting-portraits.js'",
  ),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Générateur isolé :', output);
