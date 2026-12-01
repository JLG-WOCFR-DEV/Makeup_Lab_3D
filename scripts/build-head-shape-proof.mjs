import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/head-shape-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/head-shape-proof.ts'), formats: ['es'], fileName: 'head-shape-proof' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  (await readFile('scripts/head-shape-proof.html', 'utf8')).replace(
    "'./head-shape-proof.ts'",
    "'./head-shape-proof.js'",
  ),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: resolve(output, 'ui'),
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: {
      entry: resolve('scripts/face-ui-bootstrap.ts'),
      formats: ['es'],
      fileName: 'face-ui',
      cssFileName: 'face-ui',
    },
  },
});
await writeFile(
  resolve(output, 'ui/index.html'),
  (await readFile('scripts/face-ui-proof.html', 'utf8'))
    .replace('position:static', 'position:relative')
    .replace(
      '</style>',
      '.face-proof-captures{min-width:0}.face-proof-captures figure{min-width:0}.face-ui-proof pre{overflow-wrap:anywhere}</style>',
    )
    .replace('src="./face-ui-bootstrap.ts"', 'src="./face-ui.js"')
    .replace(
      '</style>',
      '</style><link rel="stylesheet" href="./face-ui.css"><script>window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),16);window.cancelAnimationFrame=id=>clearTimeout(id)</script>',
    ),
);
