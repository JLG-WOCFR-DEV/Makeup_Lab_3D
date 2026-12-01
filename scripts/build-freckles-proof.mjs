import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/freckles-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/freckles-proof.ts'), formats: ['es'], fileName: 'freckles-proof' },
  },
});
const source = await readFile('scripts/freckles-proof.html', 'utf8');
await writeFile(resolve(output, 'index.html'), source.replace("'./freckles-proof.ts'", "'./freckles-proof.js'"));
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve isolée :', output);
