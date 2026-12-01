import { build } from 'vite';
import { readFile, writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const outDir = resolve('output/eyelash-detail-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/eyelash-detail-proof.ts'), formats: ['es'], fileName: 'eyelash-detail-proof' },
  },
});
await writeFile(
  resolve(outDir, 'index.html'),
  (await readFile('scripts/eyelash-detail-proof.html', 'utf8')).replace(
    "'./eyelash-detail-proof.ts'",
    "'./eyelash-detail-proof.js'",
  ),
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(outDir, 'assets'), 'dir');
