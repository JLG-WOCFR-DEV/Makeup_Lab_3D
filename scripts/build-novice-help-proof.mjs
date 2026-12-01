import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/novice-help-proof');
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: output,
    emptyOutDir: true,
    target: 'es2022',
    lib: { entry: resolve('scripts/novice-help-proof.tsx'), formats: ['es'], fileName: 'proof', cssFileName: 'proof' },
  },
});
await writeFile(
  resolve(output, 'index.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><link rel="stylesheet" href="proof.css"><title>Aides et illustrations — preuve isolée</title><style>body{overflow:auto}.proof-layout{display:flex;max-width:1100px;margin:auto;gap:28px}.proof-layout>main{width:360px;max-width:100%;padding:20px 12px}.proof-layout>.step-rail{height:95vh;position:sticky;top:0}.proof-mobile{display:none}#proof-state{display:block;margin-bottom:16px}@media(max-width:600px){.proof-layout>.step-rail,.step-header{display:none}.proof-layout{display:block}.proof-layout>main{width:100%;padding:72px 16px 16px}.proof-mobile{display:block}.mobile-panel-heading{position:fixed;inset:0 0 auto;height:58px;z-index:10}}</style><div id="root"></div><script type="module" src="proof.js"></script></html>`,
);
