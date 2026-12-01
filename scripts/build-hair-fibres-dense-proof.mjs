import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/hair-fibres-dense-proof');
await build({
  configFile: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/hair-fibres-dense-proof.ts'), formats: ['es'], fileName: 'hair-fibres' },
  },
});
const html = await readFile('scripts/hair-fibres-dense-proof.html', 'utf8');
await writeFile(resolve(output, 'index.html'), html.replace('./hair-fibres-dense-proof.ts', './hair-fibres.js'));
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log(output);
