import { build } from 'vite';
import { writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/hair-skull-proof/site');
await build({
  configFile: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/hair-skull-proof.ts'), formats: ['es'], fileName: 'proof' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Ajustement des coiffures</title><style>body{margin:0;background:#e7e7e3;font:16px system-ui}#status{position:fixed;top:0;background:#fff;padding:6px;z-index:5}#stage{width:960px;height:800px}#atlas{display:none}</style><div id="status">Initialisation…</div><div id="stage"></div><canvas id="atlas" width="1024" height="1024"></canvas><script type="module" src="./proof.js"></script></html>`,
);
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
