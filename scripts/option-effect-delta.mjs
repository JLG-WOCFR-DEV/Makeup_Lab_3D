// Effet d'une option par moteur (on − off) et écart de cet effet entre moteurs.
// Usage : DIR=<sortie> node scripts/option-effect-delta.mjs <option> ; DIR contient off/ et <option>/ produits par perf-made-up-pixels.mjs (gpu, cpu, et webgl s'il a été rendu).
import { existsSync } from 'node:fs';
import { readPNG } from './makeup-edges.mjs';
const opt = process.argv[2],
  dir = process.env.DIR ?? 'output/lot5-qualif';
for (const view of ['front', 'eyes']) {
  const img = (o, b) => readPNG(`${dir}/${o}/${b}-${view}.png`).data;
  const d = {};
  const engines = ['gpu', 'cpu', 'webgl'].filter(b => existsSync(`${dir}/${opt}/${b}-${view}.png`));
  for (const b of engines) {
    const on = img(opt, b),
      off = img('off', b);
    d[b] = Int16Array.from(on, (x, i) => x - off[i]);
  }
  const stats = b => {
    let n = 0,
      max = 0,
      sum = 0;
    for (let i = 0; i < d[b].length; i += 4) {
      const m = Math.max(Math.abs(d[b][i]), Math.abs(d[b][i + 1]), Math.abs(d[b][i + 2]));
      if (m) n++;
      max = Math.max(max, m);
      sum += m;
    }
    return { changed: n, max, sum };
  };
  const cross = (a, b) => {
    let n = 0,
      max = 0;
    for (let i = 0; i < d[a].length; i += 4) {
      const m = Math.max(...[0, 1, 2].map(c => Math.abs(d[a][i + c] - d[b][i + c])));
      if (m >= 8) n++;
      max = Math.max(max, m);
    }
    return { max, '>=8': n };
  };
  console.log(
    opt,
    view,
    JSON.stringify({
      gpu: stats('gpu'),
      cpu: stats('cpu'),
      'cpu-gpu': cross('cpu', 'gpu'),
      ...(d.webgl ? { webgl: stats('webgl'), 'webgl-gpu': cross('webgl', 'gpu') } : {}),
    }),
  );
}
