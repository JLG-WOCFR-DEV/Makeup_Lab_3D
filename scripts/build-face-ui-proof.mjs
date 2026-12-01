import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/face-ui-proof');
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
      entry: resolve('scripts/face-ui-bootstrap.ts'),
      formats: ['es'],
      fileName: 'face-ui',
      cssFileName: 'face-ui',
    },
  },
});
const source = await readFile('scripts/face-ui-proof.html', 'utf8');
await writeFile(
  resolve(output, 'index.html'),
  source
    .replace('src="./face-ui-bootstrap.ts"', 'src="./face-ui.js"')
    .replace('</style>', '</style><link rel="stylesheet" href="./face-ui.css">'),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log('Production face proof:', output);
