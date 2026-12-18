// glitter-brdf-v4 — banc headless : look « Éclats de verre » (ou EXAMPLE=…), vue de face puis gros plan, pour chaque
// modèle d'éclairage des paillettes (MODELS=glitter-brdf-v3,glitter-brdf-v4). Une image avec la surimpression FX, une
// avec glitter-brdf-v2 (même duochrome et même reflet, paillettes quasi éteintes à distance) : les pixels où le modèle ajoute plus de 24 (francs) ou 8 (légers) de luminance sont comptés.
// Prérequis : serveur Vite de ce worktree via Portly (PROOF_URL). Sorties dans PROOF_OUT (ignoré par Git).
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:3029/';
const out = process.env.PROOF_OUT ?? 'output/glitter-v4';
const example = process.env.EXAMPLE ?? 'eclats-de-verre';
const models = (process.env.MODELS ?? 'glitter-brdf-v3,glitter-brdf-v4').split(',');
const lightings = (process.env.LIGHTINGS ?? 'ringlight').split(',');
// TUNINGS : liste JSON de réglages d'essai de v4 (`setGlitterTuning`), comparés comme des modèles nommés t0, t1…
const tunings = JSON.parse(process.env.TUNINGS ?? '[]');
const mood = process.env.MOOD === undefined ? null : Number(process.env.MOOD);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', error => errors.push(String(error.message).slice(0, 200)));
await page.goto(`${url}?layout=immersive&example=${example}`);
await page.waitForFunction(
  () => {
    const lab = window.__makeupLab;
    return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
  },
  null,
  { timeout: 300_000 },
);
const state = await page.evaluate(() => ({
  error: window.__makeupLab?.snapshot?.error ?? null,
  fx: !!window.__makeupLab?.fxOverlay,
}));
if (state.error || !state.fx) {
  console.log(JSON.stringify({ state, errors }));
}
await page.waitForFunction(() => window.__makeupLab.fxOverlay?.attached, null, { timeout: 120_000 });
await page.waitForTimeout(3000);
await page.keyboard.press('h');
await page.mouse.move(2, 2);
// Visage et cheveux immobiles : deux images ne diffèrent que par le modèle des paillettes.
await page.evaluate(() => {
  const lab = window.__makeupLab;
  lab.setOptions({ ...lab.options, faceMotion: undefined, hairMotion: false, jewelryMotion: false });
});
if (mood !== null)
  await page.evaluate(async t => {
    const lab = window.__makeupLab;
    const moodUrl =
      performance
        .getEntriesByType('resource')
        .map(e => e.name)
        .filter(n => n.includes('/src/fx-mood.ts'))
        .pop() ?? '/src/fx-mood.ts';
    const { applyFxMood } = await import(moodUrl);
    applyFxMood(lab, t);
  }, mood);
const render = () =>
  page.evaluate(async () => {
    const lab = window.__makeupLab;
    lab.renderRequested = true;
    await new Promise(r => setTimeout(r, 1200));
  });
const setOverlay = visible =>
  page.evaluate(v => {
    const mesh = window.__makeupLab.fxOverlay.mesh;
    if (mesh) mesh.visible = v;
  }, visible);
const count = (a, b) => {
  const measure = threshold =>
    Number(
      execFileSync('magick', [
        a,
        b,
        '-compose',
        'minus_src',
        '-composite',
        '-colorspace',
        'gray',
        '-threshold',
        `${((threshold / 255) * 100).toFixed(3)}%`,
        '-format',
        '%[fx:mean*w*h]',
        'info:',
      ]).toString(),
    );
  return { francs: Math.round(measure(24)), legers: Math.round(measure(8)) };
};
const report = { example, mood, tunings, errors, views: {} };
const views = [
  ['face', 0],
  ['gros-plan', 10],
];
for (const [view, zoom] of views) {
  if (zoom) {
    const box = await page.locator('canvas').first().boundingBox();
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.45);
    for (let i = 0; i < zoom; i++) {
      await page.mouse.wheel(0, -250);
      await page.waitForTimeout(80);
    }
    await page.mouse.move(2, 2);
  }
  for (const lighting of lightings) {
    await page.evaluate(p => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, lighting: p, faceMotion: undefined, hairMotion: false, jewelryMotion: false });
    }, lighting);
    if (mood !== null)
      await page.evaluate(async t => {
        const moodUrl =
          performance
            .getEntriesByType('resource')
            .map(e => e.name)
            .filter(n => n.includes('/src/fx-mood.ts'))
            .pop() ?? '/src/fx-mood.ts';
        const { applyFxMood } = await import(moodUrl);
        applyFxMood(window.__makeupLab, t);
      }, mood);
    const shots = {};
    const variants = ['glitter-brdf-v2', ...models, ...tunings.map((_, i) => `t${i}`)];
    for (const model of variants) {
      await page.evaluate(
        ([m, tuning]) => {
          const overlay = window.__makeupLab.fxOverlay;
          overlay.setGlitterModel(tuning ? 'glitter-brdf-v4' : m);
          overlay.setGlitterTuning(tuning);
        },
        [model, model.startsWith('t') ? tunings[Number(model.slice(1))] : null],
      );
      await render();
      shots[model] = `${out}/${view}-${lighting}-${model}.png`;
      await page.screenshot({ path: shots[model] });
    }
    for (const model of variants.slice(1))
      (report.views[`${view}/${lighting}`] ??= {})[model] = count(shots[model], shots['glitter-brdf-v2']);
  }
}
await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
await browser.close();
