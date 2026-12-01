import { build } from 'vite';
import { mkdir, writeFile, symlink, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const base = resolve('output/hair-plugin-comparison'),
  output = resolve(base, 'site');
await mkdir(base, { recursive: true });
const files = [
  'apps/web-studio/src/hair-shading.ts',
  'apps/web-studio/src/avatar-hair.ts',
  'apps/web-studio/src/hair-locks.ts',
  'apps/web-studio/src/studio-lighting.ts',
  'output/hair-plugin-comparison/vendor/hair-shader.js',
];
const hashes = {};
for (const file of files)
  hashes[file] = createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
await writeFile(
  resolve(base, 'source-hashes.json'),
  JSON.stringify(
    { date: new Date().toISOString(), commit: 'f0d6cf0d4d309c55b9c5d11370e0a04d04ad05d3', hashes },
    null,
    2,
  ),
);
await build({
  configFile: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/hair-plugin-comparison.ts'), formats: ['es'], fileName: 'comparison' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Comparaison cheveux — Makeup Lab</title><style>body{margin:0;background:#e7e7e3;font:16px system-ui}#status{position:fixed;top:0;background:#fff;padding:6px;z-index:5}#stage{width:960px;height:800px}#atlas{display:none}</style><div id="status">Initialisation…</div><div id="stage"></div><canvas id="atlas" width="1024" height="1024"></canvas><script type="module" src="./comparison.js"></script></html>`,
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
console.log(output);
