// zone-outlines-v1 : contours pointillés des zones, captures réelles du studio (bundle figé, profil Chrome vierge).
// Jamais d'IndexedDB ni d'onglet de l'utilisateur : la préférence est posée dans le localStorage d'un contexte jetable.
// Usage (via Portly) : URL=http://127.0.0.1:5292/ node scripts/zone-outlines-drive.mjs
//   ENGINES=gpu,cpu (défaut : les deux) ; LAYOUTS=desktop,mobile ; OUT=output/zone-outlines
import { selectEngines } from './proof-engines.mjs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.env.URL ?? 'http://127.0.0.1:5292/',
  out = resolve(process.env.OUT ?? 'output/zone-outlines');
const engines = selectEngines(['gpu', 'cpu'], process.env.ENGINES, e => e),
  layouts = (process.env.LAYOUTS ?? 'desktop,mobile').split(',');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const ENGINE_QUERY = { gpu: '', cpu: '&paint=cpu' };
const LAYOUT = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
// Produit, vue et pinceau de chaque capture ; « all » montre toutes les zones.
const SHOTS = [
  { name: 'fond-de-teint', productId: 'fond-teint-dore-free', view: 'front' },
  { name: 'rouge-a-levres', productId: 'lipstick-carmin-free', view: 'mouth-front' },
  { name: 'fard-a-paupieres', productId: 'fard-chocolat-free', view: 'eyes' },
  { name: 'mascara', productId: 'mascara-noir-free', view: 'eyes', brush: 'spoolie' },
  { name: 'toutes-les-zones', productId: 'fond-teint-dore-free', view: 'front', mode: 'all' },
];
const report = { url: base, cases: {} },
  errors = [];

function instrument() {
  // Compte les modules WGSL créés : un changement de produit ne doit en créer aucun.
  window.__zo = { modules: 0 };
  const D = globalThis.GPUDevice?.prototype;
  if (D) {
    const create = D.createShaderModule;
    D.createShaderModule = function (d) {
      window.__zo.modules++;
      return create.call(this, d);
    };
  }
}

try {
  for (const layout of layouts)
    for (const engine of engines) {
      if (layout === 'mobile' && engine !== 'gpu') continue;
      const name = `${layout}-${engine}`;
      const context = await browser.newContext(LAYOUT[layout]);
      await context.addInitScript(() => {
        localStorage.setItem('makeup-lab.zone-outlines.v1', 'off');
      });
      await context.addInitScript(instrument);
      const page = await context.newPage();
      page.on('pageerror', e => errors.push(`${name}: ${e}`));
      page.on('console', m => {
        if (m.type() === 'error') errors.push(`${name} console: ${m.text().slice(0, 300)}`);
      });
      await page.goto(`${base}?example=soft-glam&step=makeup${ENGINE_QUERY[engine]}`);
      await page.waitForFunction(
        () =>
          window.__makeupLab?.snapshot?.interactive &&
          !window.__makeupLab.arriving &&
          window.__makeupLab.exportLook().strokes.length > 10,
        null,
        { timeout: 300000 },
      );
      const result = await page.evaluate(async shots => {
        const lab = window.__makeupLab,
          wait = ms => new Promise(r => setTimeout(r, ms));
        const settle = async (frames = 12) => {
          for (let i = 0; i < frames; i++) {
            lab.frame(performance.now());
            const q = lab.renderer.backend.device?.queue;
            if (q) await q.onSubmittedWorkDone();
            await wait(35);
          }
        };
        // React peut réappliquer ses options après la nôtre : redemander jusqu'à ce que l'état soit le bon.
        const apply = async patch => {
          for (let i = 0; i < 30; i++) {
            lab.setOptions({
              ...lab.options,
              hairMotion: false,
              jewelryMotion: false,
              hairStyle: 'none',
              graphics: 'high',
              ...patch,
            });
            await wait(400);
            if (
              Object.entries(patch).every(([k, v]) => lab.options[k] === v) &&
              lab.canMutate() &&
              !lab.snapshot.hairLoading
            )
              break;
          }
          // Une première activation compile la peau une fois ; attendre la fin de la préparation.
          for (let i = 0; i < 100 && (lab.needsShaderPreparation || lab.shaderPreparation); i++) {
            lab.frame(performance.now());
            await wait(100);
          }
        };
        await wait(3000);
        await apply({ tool: 'deposit' });
        lab.pinFaceMotion(lab.faceDirector.rest());
        lab.renderer.setAnimationLoop(null);
        await wait(300);
        const shotsOut = {},
          measures = {};
        for (const shot of shots) {
          const brush = shot.brush ?? 'powder';
          lab.view(shot.view);
          await apply({ zoneOutlines: 'off', productId: shot.productId, brush, tool: 'deposit' });
          await settle();
          const before = lab.screenshot();
          const modules = window.__zo.modules,
            start = performance.now();
          await apply({ zoneOutlines: shot.mode ?? 'product' });
          const activation = performance.now() - start;
          await settle();
          shotsOut[shot.name] = { off: before, on: lab.screenshot() };
          measures[shot.name] = {
            activationMs: Math.round(activation),
            modulesOnActivation: window.__zo.modules - modules,
          };
        }
        // Référence : le même changement de produit, contours désactivés (médiane de trois allers-retours).
        const switchOff = [];
        await apply({ zoneOutlines: 'off', productId: 'fond-teint-dore-free', brush: 'powder' });
        await settle();
        for (const productId of ['blush-rose-free', 'fond-teint-dore-free', 'blush-rose-free']) {
          const t = performance.now();
          lab.setOptions({ ...lab.options, productId });
          lab.frame(performance.now());
          switchOff.push(performance.now() - t);
          await settle(4);
        }
        measures.productSwitchOffMs = Math.round(switchOff.sort((a, b) => a - b)[1]);
        // Changement de produit avec l'option active, même pinceau : aucun nouveau module, une image de calcul du champ.
        await apply({ zoneOutlines: 'product', productId: 'fond-teint-dore-free', brush: 'powder' });
        await settle();
        const modules = window.__zo.modules,
          t0 = performance.now();
        lab.setOptions({ ...lab.options, productId: 'blush-rose-free' });
        lab.frame(performance.now());
        const switchFrame = performance.now() - t0;
        await settle();
        lab.setOptions({ ...lab.options, zoneOutlines: 'all' });
        const t1 = performance.now();
        lab.frame(performance.now());
        const allFrame = performance.now() - t1;
        await settle();
        measures.productSwitch = {
          frameMs: Math.round(switchFrame),
          allModeFrameMs: Math.round(allFrame),
          newModules: window.__zo.modules - modules,
        };
        // Retour à « off » : la peau retrouve exactement son matériau.
        lab.view('front');
        await apply({ zoneOutlines: 'off', productId: 'fond-teint-dore-free', brush: 'powder' });
        await settle();
        const offAgain = lab.screenshot();
        return {
          shots: shotsOut,
          measures,
          offAgain,
          backend: lab.snapshot.backend,
          painting: lab.snapshot.paintingBackend,
          dpr: lab.renderer.getPixelRatio(),
        };
      }, SHOTS);
      const diff = (a, b) =>
        page.evaluate(
          async ([a, b]) => {
            const load = async src => {
              const i = new Image();
              i.src = src;
              await i.decode();
              const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
              c.drawImage(i, 0, 0);
              return c.getImageData(0, 0, i.width, i.height).data;
            };
            const x = await load(a),
              y = await load(b);
            let changed = 0,
              max = 0;
            for (let i = 0; i < x.length; i += 4) {
              const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
              if (d > 2) changed++;
              max = Math.max(max, d);
            }
            return { changedPixels: changed, max };
          },
          [a, b],
        );
      const entry = {
        backend: result.backend,
        painting: result.painting,
        dpr: result.dpr,
        measures: result.measures,
        shots: {},
      };
      for (const [shot, { off, on }] of Object.entries(result.shots)) {
        await writeFile(`${out}/${name}-${shot}.png`, Buffer.from(on.split(',')[1], 'base64'));
        if (layout === 'desktop' && engine === 'gpu')
          await writeFile(`${out}/${name}-${shot}-sans.png`, Buffer.from(off.split(',')[1], 'base64'));
        entry.shots[shot] = await diff(off, on);
      }
      // L'image « off » finale doit être celle du tout premier « off » de la même vue (fond de teint, face).
      entry.offRestored = await diff(result.shots['fond-de-teint'].off, result.offAgain);
      report.cases[name] = entry;
      await context.close();
    }
  // Interface : le groupe « Zones » de DialKit à l'étape Teint et le bouton rapide de la barre d'outils pilotent la même préférence.
  const context = await browser.newContext(LAYOUT.desktop);
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(`ui: ${e}`));
  await page.goto(`${base}?example=soft-glam&step=complexion`);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.arriving, null, {
    timeout: 300000,
  });
  await page.waitForTimeout(3000);
  const ui = {};
  ui.dialGroup = await page
    .locator('.render-dials')
    .getByText('Zones', { exact: true })
    .first()
    .isVisible()
    .catch(() => false);
  ui.hint = await page
    .locator('#zone-outlines-hint')
    .textContent()
    .catch(() => null);
  const button = page.locator('.tool-overlay-outlines');
  ui.button = await button.count();
  if (ui.button) {
    await button.click();
    await page.waitForTimeout(800);
    ui.afterClick = {
      pressed: await button.getAttribute('aria-pressed'),
      option: await page.evaluate(() => window.__makeupLab.options.zoneOutlines),
      stored: await page.evaluate(() => localStorage.getItem('makeup-lab.zone-outlines.v1')),
      hint: await page
        .locator('#zone-outlines-hint')
        .textContent()
        .catch(() => null),
    };
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/desktop-ui-etape-teint.png` });
    await button.click();
    await page.waitForTimeout(500);
    ui.afterSecondClick = {
      option: await page.evaluate(() => window.__makeupLab.options.zoneOutlines),
      stored: await page.evaluate(() => localStorage.getItem('makeup-lab.zone-outlines.v1')),
    };
  }
  report.ui = ui;
  await context.close();
} finally {
  report.errors = errors;
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
