import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const out = resolve('output/collections-harness');
const clock =
  '<script>if(new URLSearchParams(location.search).has("timerFrames")){window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),16);window.cancelAnimationFrame=id=>clearTimeout(id);if(window.scheduler)window.scheduler.yield=()=>new Promise(r=>setTimeout(r,0))}</script>';
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: out,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('scripts/collections-proof.ts'), formats: ['es'], fileName: 'proof' },
  },
});
await symlink(resolve('apps/web-studio/public/assets'), resolve(out, 'assets'), 'dir');
await writeFile(
  resolve(out, 'index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Collections — preuve</title><style>body{font:14px system-ui;background:#e7e7e3}#stage{width:800px;height:800px}figure{display:inline-block;width:360px}img{width:100%}pre{white-space:pre-wrap}</style><h1>Collections, applicateurs et pose libre</h1><p>Étude isolée, aucune écriture IndexedDB.</p><p id="status">Préparation…</p><div id="stage"></div><canvas id="atlas" hidden width="1024" height="1024"></canvas><div id="shots"></div><pre id="report"></pre>${clock}<script type="module">try{const{run}=await import('./proof.js');const r=await run();document.querySelector('#report').textContent=JSON.stringify(r,null,2);document.querySelector('#status').textContent='Contrôles réussis.'}catch(e){document.querySelector('#status').textContent='Échec : '+e.message;document.querySelector('#report').textContent=e.stack}</script></html>`,
);
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: resolve(out, 'ui'),
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: { entry: resolve('apps/web-studio/src/main.tsx'), formats: ['es'], fileName: 'studio', cssFileName: 'studio' },
  },
});
await writeFile(
  resolve(out, 'ui/index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Collections — Studio isolé</title><link rel="stylesheet" href="./studio.css"><div id="root"></div>${clock}<script type="module" src="./studio.js"></script></html>`,
);
