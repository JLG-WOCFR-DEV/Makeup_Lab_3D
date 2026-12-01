import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/pickup-ui-proof');
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    sourcemap: true,
    lib: {
      entry: resolve('scripts/pickup-ui-bootstrap.ts'),
      formats: ['es'],
      fileName: 'pickup-ui',
      cssFileName: 'pickup-ui',
    },
  },
});
const source = await readFile('scripts/pickup-ui-proof.html', 'utf8');
await writeFile(
  resolve(output, 'index.html'),
  source
    .replace('src="./pickup-ui-bootstrap.ts"', 'src="./pickup-ui.js"')
    .replace('</style>', '</style><link rel="stylesheet" href="./pickup-ui.css">'),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Production UI proof:', output);
