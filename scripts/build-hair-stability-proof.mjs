import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/hair-stability-proof');
await build({
  configFile: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/hair-stability-proof.ts'), formats: ['es'], fileName: 'hair-stability' },
  },
});
const html = await readFile('scripts/hair-stability-proof.html', 'utf8');
await writeFile(resolve(output, 'index.html'), html.replace('./hair-stability-proof.ts', './hair-stability.js'));
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log(output);
