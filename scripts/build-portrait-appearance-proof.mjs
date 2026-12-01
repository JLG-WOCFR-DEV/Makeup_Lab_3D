import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const bases = process.argv.includes('--bases');
const output = resolve(bases ? 'output/portrait-bases-harness' : 'output/portrait-appearance-harness');
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: true,
    assetsDir: 'chunks',
    target: 'es2022',
    lib: {
      entry: resolve(bases ? 'scripts/portrait-bases-proof.ts' : 'scripts/portrait-appearance-proof.ts'),
      formats: ['es'],
      fileName: 'proof',
    },
  },
});
const clock =
  '<script>window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),16);window.cancelAnimationFrame=id=>clearTimeout(id)</script>';
await writeFile(
  resolve(output, 'index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Apparence des portraits — preuve</title><style>body{font:15px system-ui;background:#e7e7e3;color:#292b26;margin:20px}#stage{width:640px;height:800px}figure{display:inline-block;width:300px;margin:12px}img{width:100%}pre{white-space:pre-wrap}</style><h1>Apparence des portraits</h1><p>Étude synthétique isolée sans IndexedDB.</p><p id="status">Initialisation…</p><div id="stage"></div><canvas id="atlas" hidden width="1024" height="1024"></canvas><div id="captures"></div><pre id="report"></pre>${clock}<script type="module">try{const {run}=await import('./proof.js');const r=await run();document.querySelector('#report').textContent=JSON.stringify(r,null,2);document.querySelector('#status').textContent='Contrôles réussis.'}catch(e){document.querySelector('#status').textContent='Échec : '+e.message;document.querySelector('#report').textContent=e.stack}</script></html>`,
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
    lib: { entry: resolve('scripts/portrait-appearance-ui.tsx'), formats: ['es'], fileName: 'ui', cssFileName: 'ui' },
  },
});
await writeFile(
  resolve(output, 'ui/index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Les quatre portraits — apparence</title><link rel="stylesheet" href="./ui.css"><style>.portrait-proof{padding:24px;max-width:1280px;margin:auto}.portrait-proof-grid{display:grid;grid-template-columns:300px minmax(0,1fr);gap:24px;margin-top:24px}.portrait-stage{height:700px;position:sticky;top:16px}.portrait-proof aside{min-width:0}.portrait-proof pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}@media(max-width:650px){.portrait-proof-grid{grid-template-columns:minmax(0,1fr)}.portrait-stage{height:480px;position:relative}}</style><div id="root"></div>${clock}<script type="module" src="./ui.js"></script></html>`,
);
