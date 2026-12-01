import { build } from 'vite';
import { writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const out = resolve('output/mascara-contact-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: out,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/mascara-contact-proof.ts'), formats: ['es'], fileName: 'proof' },
  },
});
await symlink(resolve('apps/web-studio/public/assets'), resolve(out, 'assets'), 'dir');
await writeFile(
  resolve(out, 'index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Mascara — contacts réels</title><style>body{font:14px system-ui}#stage{width:1000px;height:700px}pre{white-space:pre-wrap}</style><p id="status">Préparation…</p><div id="stage"></div><canvas id="atlas" hidden width="1024" height="1024"></canvas><pre id="report"></pre><script type="module">try{const{run}=await import('./proof.js');const r=await run();document.querySelector('#report').textContent=JSON.stringify(r,null,2);document.querySelector('#status').textContent='Terminé'}catch(e){document.querySelector('#report').textContent=e.stack;document.querySelector('#status').textContent='Échec'}</script></html>`,
);
