// Coût GPU de chaque réglage de rendu au repos : on retire un réglage à la fois et on mesure le temps moyen par image.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/perf-studio'),
  [width, height] = (process.argv[2] ?? '1920x1080').split('x').map(Number);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    '--enable-features=WebGPU',
    '--disable-gpu-vsync',
    '--disable-frame-rate-limit',
  ],
});
const report = { viewport: `${width}x${height}`, variants: [] };
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(process.env.PERF_URL ?? 'http://127.0.0.1:5194/?step=makeup');
  await page.waitForFunction(() => document.querySelector('.product:not(:disabled)'), null, { timeout: 180000 });
  await page.waitForTimeout(4000);
  report.base = await page.evaluate(() => {
    const o = window.__makeupLab.options;
    return Object.fromEntries(
      Object.entries(o)
        .filter(
          ([k]) => !['productId', 'radius', 'pressure', 'tool', 'brush', 'brushAngle', 'brushLoad', 'flow'].includes(k),
        )
        .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : v]),
    );
  });
  const measure = () =>
    page.evaluate(
      () =>
        new Promise(done => {
          const times = [];
          let last = 0,
            calls = 0;
          const studio = window.__makeupLab;
          const tick = time => {
            if (last) times.push(time - last);
            last = time;
            calls = studio.renderer.info.render.calls;
            if (times.length < 240) requestAnimationFrame(tick);
            else {
              times.sort((a, b) => a - b);
              done({
                meanMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2),
                medianMs: +times[120].toFixed(2),
                p95Ms: +times[228].toFixed(2),
                calls,
                triangles: studio.renderer.info.render.triangles,
              });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
  const variants = [
    ['référence', {}],
    ['sans cheveux', { hairStyle: 'none' }],
    ['cheveux cartes Epic', { hairShading: 'epic-hair-cards-v1' }],
    ['sans fibres', { hairFibres: 0 }],
    ['sans occlusion ambiante', { ambientOcclusion: false }],
    ['visage immobile', { faceMotion: undefined }],
    ['sans peau vivante', { skinShading: undefined }],
    ['sans bijoux', { jewelry: undefined }],
    ['sans cils 3D', { eyelashes: undefined }],
    ['sans sourcils 3D', { brows: undefined }],
    ['sans yeux réfractifs', { eyeShading: undefined }],
  ];
  const base = await page.evaluate(() => structuredClone(window.__makeupLab.options));
  for (const pass of [1, 2])
    for (const [name, patch] of variants) {
      await page.evaluate(([b, p]) => window.__makeupLab.setOptions({ ...b, ...p }), [base, patch]);
      await page.waitForTimeout(2500);
      report.variants.push({ pass, name, ...(await measure()) });
    }
  const all = Object.assign({}, ...variants.slice(1).map(([, p]) => p));
  delete all.hairShading;
  delete all.hairFibres;
  await page.evaluate(([b, p]) => window.__makeupLab.setOptions({ ...b, ...p }), [base, all]);
  await page.waitForTimeout(2500);
  report.variants.push({ pass: 1, name: 'tout retiré', ...(await measure()) });
} finally {
  await writeFile(resolve(out, `features-${width}x${height}.json`), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
