import { build } from 'vite';
import { writeFile } from 'node:fs/promises';
await build({
  configFile: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'output/studio-frame-proof',
    target: 'es2022',
    lib: { entry: 'scripts/studio-frame-proof.ts', formats: ['es'], fileName: 'frame' },
  },
});
await writeFile(
  'output/studio-frame-proof/index.html',
  '<!doctype html><meta charset="utf-8"><p id="status" role="status">Initialisation</p><pre id="report"></pre><script>window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),16);window.cancelAnimationFrame=clearTimeout;</script><script type="module" src="./frame.js"></script>',
);
