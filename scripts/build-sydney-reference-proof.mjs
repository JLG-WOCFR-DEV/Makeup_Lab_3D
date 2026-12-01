import { build } from 'vite';
import { writeFile, symlink, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/sydney-reference-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/sydney-reference-proof.ts'), formats: ['es'], fileName: 'proof' },
  },
});
await symlink(resolve('apps/web-studio/public/assets'), resolve(output, 'assets'), 'dir');
await copyFile(resolve('output/sydney-reference/fit-results.json'), resolve(output, 'fit-results.json'));
await writeFile(
  resolve(output, 'index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Sydney · référence fournie</title><style>body{font:15px system-ui;background:#e7e7e3;color:#292b26;margin:20px}#stage{width:640px;height:800px}figure{display:inline-block;width:300px;margin:12px}img{width:100%}pre{white-space:pre-wrap}</style><h1>Sydney · correction sur référence</h1><p>Étude isolée sans IndexedDB.</p><p id="status">Initialisation…</p><div id="stage"></div><canvas id="atlas" hidden width="1024" height="1024"></canvas><div id="captures"></div><pre id="report"></pre><script>window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),16);window.cancelAnimationFrame=id=>clearTimeout(id)</script><script type="module">try{const {run}=await import('./proof.js');const r=await run();document.querySelector('#report').textContent=JSON.stringify(r,null,2);document.querySelector('#status').textContent='Contrôles réussis.'}catch(e){document.querySelector('#status').textContent='Échec : '+e.message;document.querySelector('#report').textContent=e.stack}</script></html>`,
);
