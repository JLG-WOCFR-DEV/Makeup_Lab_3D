// Visionneuses 3D des pinceaux et des collections sur WebGPU (OP-03, 12 décembre 2026) : elles partagent le moteur
// `three/webgpu` du studio au lieu de `WebGLRenderer`. Contrôle numérique, sans capture : images présentées par canevas
// (appels à `getCurrentTexture`), couverture et teinte moyenne lues par `toDataURL`, erreurs de page, message d'échec.
// Usage : PROOF_URL=http://localhost:5194/ node scripts/viewers-webgpu-drive.mjs (serveur du studio via Portly).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://localhost:5194/';
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});

/** Compte les images de chaque canevas WebGPU et note les contextes WebGL créés. */
function instrument() {
  const original = HTMLCanvasElement.prototype.getContext;
  window.__webgl = 0;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const context = original.call(this, type, ...rest);
    if (type === 'webgl' || type === 'webgl2') window.__webgl++;
    if (type === 'webgpu' && context && !context.__counted) {
      context.__counted = true;
      const canvas = this,
        acquire = context.getCurrentTexture.bind(context);
      canvas.__frames = 0;
      context.getCurrentTexture = () => {
        canvas.__frames++;
        return acquire();
      };
    }
    return context;
  };
}

async function measure(page, selector) {
  return page.evaluate(async selector => {
    const canvas = document.querySelector(selector);
    if (!canvas) return null;
    const image = new Image();
    image.src = canvas.toDataURL();
    await image.decode();
    const probe = document.createElement('canvas');
    probe.width = image.width;
    probe.height = image.height;
    const context = probe.getContext('2d');
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, probe.width, probe.height).data;
    let covered = 0,
      r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i + 3] > 8) {
        covered++;
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
      }
    const n = Math.max(1, covered);
    return {
      size: [canvas.width, canvas.height],
      frames: canvas.__frames ?? 0,
      covered: +(covered / (data.length / 4)).toFixed(4),
      mean: [r / n, g / n, b / n].map(v => Math.round(v)),
    };
  }, selector);
}

const report = {};
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(instrument);
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(`${url}?step=makeup&layout=classic`);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.arriving, null, {
    timeout: 120_000,
  });

  await page.waitForSelector('.collection-canvas canvas', { timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector('.collection-canvas canvas')?.__frames > 0, null, {
    timeout: 30_000,
  });
  const collectionBefore = await measure(page, '.collection-canvas canvas');
  await page.click('[aria-label="Tourner la collection"]');
  await page.waitForTimeout(300);
  report.collection = {
    before: collectionBefore,
    afterRotate: await measure(page, '.collection-canvas canvas'),
    error: await page.locator('.collection-error').count(),
  };

  // La palette vit dans le panneau des produits, replié en plein écran à îlots : on l'affiche pour ce contrôle,
  // qui porte sur la visionneuse et non sur la mise en page.
  await page.addStyleTag({ content: '.products-panel { display: block !important; }' });
  await page.evaluate(() => document.querySelector('.brush-palette-launch').click());
  await page.waitForSelector('.brush-model-host canvas', { timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector('.brush-model-host canvas')?.__frames > 0, null, {
    timeout: 30_000,
  });
  const brushBefore = await measure(page, '.brush-model-host canvas');
  await page.click('[aria-label="Agrandir le pinceau"]');
  await page.waitForTimeout(300);
  report.brush = {
    before: brushBefore,
    afterZoom: await measure(page, '.brush-model-host canvas'),
    error: await page.locator('.brush-preview-error').count(),
  };
  await page.click('[aria-label="Fermer la palette de pinceaux"]');
  await page.waitForTimeout(300);
  report.brushClosed = await page.locator('.brush-model-host canvas').count();
  report.webglContexts = await page.evaluate(() => window.__webgl);
  report.errors = errors;
  await context.close();
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
for (const [name, viewer] of [
  ['collection', report.collection],
  ['brush', report.brush],
]) {
  const [first, second] = Object.values(viewer);
  assert.equal(viewer.error, 0, `${name} : message d'échec affiché`);
  assert.ok(first.frames > 0 && second.frames > first.frames, `${name} : aucune nouvelle image après l'action`);
  assert.ok(first.covered > 0.02 && second.covered > 0.02, `${name} : canevas vide`);
}
assert.equal(report.brushClosed, 0, 'palette fermée : canevas encore présent');
assert.equal(report.errors.length, 0, `erreurs : ${report.errors.join(' | ')}`);
console.log('visionneuses WebGPU : OK');
