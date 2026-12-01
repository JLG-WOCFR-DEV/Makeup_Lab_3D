import { build } from 'vite';
import { copyFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/face-motion-harness');
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    minify: false,
    lib: { entry: resolve('scripts/face-motion-proof.ts'), formats: ['es'], fileName: 'face-motion-proof' },
  },
});
await copyFile('scripts/face-motion-proof.html', resolve(output, 'index.html'));
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Preuve figée :', output);
