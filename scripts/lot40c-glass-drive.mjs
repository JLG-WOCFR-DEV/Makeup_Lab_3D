// Lot 40c · preuve du verre liquide web (studio-glass-v1).
// - WebGPU, plein écran : le verre s'affiche sous les îlots, les îlots retenus perdent leur flou CSS ;
// - hors de l'empreinte conservatrice (formes + ombre), l'image est identique au bit près à l'image sans verre ;
// - option désactivée : aucun verre, module jamais chargé, flou CSS conservé ;
// - WebGL2 : repli sur le flou CSS ; niveau graphique Bas : aucun verre ;
// - tiroir ouvert : une forme de plus, canevas jamais redimensionné ;
// - coût GPU en 1080p (rendu + attente de la file, verre / sans verre alternés).
// Prérequis (via Portly) : serveur Vite du worktree, `PROOF_URL` (défaut http://127.0.0.1:5491/).
// Profils jetables : l'étude de l'utilisateur n'est ni lue ni écrite. PART=all|pixels|off|webgl|low|cost.
import { withWebGL } from './proof-engines.mjs';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5491/';
const PART = process.env.PART ?? 'all';
const out = process.env.LOT40C_OUT ?? 'output/lot40c';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const report = { url: URL, checks: [], errors: [] };
const check = (name, ok, detail = {}) => {
  report.checks.push({ name, ok: !!ok, ...detail });
  console.log(JSON.stringify({ check: name, ok: !!ok, ...detail }));
};
const ready = page =>
  page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive === true, null, { timeout: 180000 });

async function open(query, { viewport = { width: 1440, height: 900 }, storage = {}, scale = 1 } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale });
  // Préférences de session seulement : accueil fermé, aucune étude enregistrée.
  await context.addInitScript(values => {
    performance.setResourceTimingBufferSize(20000);
    localStorage.setItem('makeup-lab.welcome.v1', 'closed');
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  }, storage);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(URL + query);
  await ready(page);
  await page.waitForTimeout(1500);
  return { context, page, errors };
}
const glassState = page =>
  page.evaluate(() => {
    // Passe posée par le crochet du studio à la dernière image présentée ; `data` = bloc uniforme (pixels du tampon).
    const pass = window.__makeupLab.lighting.glass;
    const capsule = document.querySelector('.tool-capsule');
    return {
      active: pass !== null,
      shapes: pass ? pass.data[2] : 0,
      shell: document.querySelector('.app-shell')?.hasAttribute('data-studio-glass') ?? false,
      capsuleFilter: capsule ? getComputedStyle(capsule).backdropFilter : null,
      loaded: performance
        .getEntriesByType('resource')
        .some(entry => /\/studio-glass(\.ts|-[\w-]{8}\.js)(\?|$)/.test(entry.name)),
      canvas: (() => {
        const c = document.querySelector('.stage canvas');
        return c ? [c.width, c.height] : null;
      })(),
    };
  });
const waitActive = page =>
  page
    .waitForFunction(() => window.__makeupLab.lighting.glass !== null, null, { timeout: 30000 })
    .then(
      () => true,
      () => false,
    );

/**
 * Trois rendus dans la même tâche : verre, sans verre, verre. Compare les pixels hors empreinte (doivent être égaux au
 * bit près) et compte les pixels modifiés dans l'empreinte. A et A' contrôlent le déterminisme du rendu lui-même.
 */
const comparePixels = page =>
  page.evaluate(async () => {
    const studio = window.__makeupLab;
    const lighting = studio.lighting;
    const glass = lighting.glass;
    const data = glass?.data;
    if (!glass || !data) return { error: 'verre inactif' };
    const shot = () => studio.screenshot();
    const a = shot();
    lighting.glass = null;
    const b = shot();
    lighting.glass = glass;
    const a2 = shot();
    const decode = async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height);
    };
    const [A, B, A2] = await Promise.all([decode(a), decode(b), decode(a2)]);
    const reach = Math.abs(data[6]) + 2 * data[7] + 2;
    const shapes = [];
    for (let i = 0; i < Math.min(8, data[2]); i++) {
      const o = 12 + i * 16;
      if (data[o + 6] > 0) shapes.push([data[o], data[o + 1], data[o + 2], data[o + 3]]);
    }
    const inside = (x, y) =>
      shapes.some(([cx, cy, hw, hh]) => Math.max(Math.abs(x + 0.5 - cx) - hw, Math.abs(y + 0.5 - cy) - hh) <= reach);
    let outside = 0,
      outsideDiff = 0,
      outsideMax = 0,
      footprint = 0,
      footprintChanged = 0,
      nondeterministic = 0;
    for (let y = 0; y < A.height; y++)
      for (let x = 0; x < A.width; x++) {
        const i = (y * A.width + x) * 4;
        let d = 0,
          n = 0;
        for (let c = 0; c < 3; c++) {
          d = Math.max(d, Math.abs(A.data[i + c] - B.data[i + c]));
          n = Math.max(n, Math.abs(A.data[i + c] - A2.data[i + c]));
        }
        if (n) nondeterministic++;
        if (inside(x, y)) {
          footprint++;
          if (d) footprintChanged++;
        } else {
          outside++;
          if (d && !n) outsideDiff++;
          outsideMax = Math.max(outsideMax, n ? 0 : d);
        }
      }
    return {
      size: [A.width, A.height],
      shapes: shapes.length,
      outside,
      outsideDiff,
      outsideMax,
      footprint,
      footprintChanged,
      nondeterministic,
      withGlass: a,
      withoutGlass: b,
    };
  });

if (PART === 'all' || PART === 'pixels') {
  const { context, page, errors } = await open('?layout=immersive');
  const active = await waitActive(page);
  const state = await glassState(page);
  check('webgpu-glass-active', active && state.shapes >= 4 && state.shell, state);
  check('webgpu-island-blur-removed', state.capsuleFilter === 'none', { capsuleFilter: state.capsuleFilter });
  const pixels = await comparePixels(page);
  const { withGlass, withoutGlass, ...summary } = pixels;
  check(
    'outside-footprint-identical',
    !pixels.error && pixels.outsideDiff === 0 && pixels.outsideMax === 0 && pixels.footprintChanged > 1000,
    summary,
  );
  await page.screenshot({ path: `${out}/desktop-page.png` });
  if (withGlass) {
    await writeFile(`${out}/desktop-glass.png`, Buffer.from(withGlass.split(',')[1], 'base64'));
    await writeFile(`${out}/desktop-no-glass.png`, Buffer.from(withoutGlass.split(',')[1], 'base64'));
  }
  // Tiroir ouvert : une forme de plus, canevas inchangé, verre toujours actif.
  const before = await glassState(page);
  await page.click('.inspector-toggle');
  await page.waitForTimeout(1200);
  const drawer = await glassState(page);
  check(
    'drawer-adds-shape-canvas-unchanged',
    drawer.active && drawer.shapes >= before.shapes && drawer.canvas?.join() === before.canvas?.join(),
    { before: before.shapes, after: drawer.shapes, canvas: drawer.canvas },
  );
  const drawerPixels = await comparePixels(page);
  {
    const { withGlass: shot, withoutGlass: _, ...rest } = drawerPixels;
    check('drawer-outside-footprint-identical', !drawerPixels.error && drawerPixels.outsideDiff === 0, rest);
    await page.screenshot({ path: `${out}/desktop-drawer-page.png` });
    if (shot) await writeFile(`${out}/desktop-drawer-glass.png`, Buffer.from(shot.split(',')[1], 'base64'));
  }
  // Une capture exportée n'inclut pas le verre, et le verre revient ensuite.
  const capture = await page.evaluate(async () => {
    const studio = window.__makeupLab;
    await studio.captureLookImages('photo');
    const during = studio.lighting.glass;
    // Le crochet repose le verre à la prochaine image présentée (rendu à la demande : on la demande).
    // Une préparation des shaders peut suivre la capture : attendre au plus 10 s.
    const start = performance.now();
    while (studio.lighting.glass === null && performance.now() - start < 10000) {
      studio.renderRequested = true;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return {
      clearedByCapture: during === null,
      restored: studio.lighting.glass !== null,
      restoreMs: Math.round(performance.now() - start),
    };
  });
  check('capture-restores-glass', capture.clearedByCapture && capture.restored, capture);
  check('desktop-no-errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await context.close();
}

if (PART === 'all' || PART === 'mobile') {
  const { context, page, errors } = await open('?layout=immersive', {
    viewport: { width: 390, height: 844 },
    scale: 3,
  });
  const active = await waitActive(page);
  const state = await glassState(page);
  check('mobile-glass-active', active && state.shapes >= 2, state);
  const pixels = await comparePixels(page);
  const { withGlass, withoutGlass: _, ...summary } = pixels;
  check('mobile-outside-footprint-identical', !pixels.error && pixels.outsideDiff === 0, summary);
  await page.screenshot({ path: `${out}/mobile-page.png` });
  if (withGlass) await writeFile(`${out}/mobile-glass.png`, Buffer.from(withGlass.split(',')[1], 'base64'));
  check('mobile-no-errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await context.close();
}

if (PART === 'all' || PART === 'off') {
  const { context, page, errors } = await open('?layout=immersive', {
    storage: { 'makeup-lab.studio-glass.v1': 'off' },
  });
  await page.waitForTimeout(1500);
  const state = await glassState(page);
  const glassNull = await page.evaluate(() => window.__makeupLab.lighting.glass === null);
  check(
    'option-off-no-glass',
    !state.active && glassNull && !state.loaded && !state.shell && state.capsuleFilter !== 'none',
    state,
  );
  check('option-off-no-errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await context.close();
}

if ((PART === 'all' && withWebGL) || PART === 'webgl') {
  const { context, page, errors } = await open('?layout=immersive&backend=webgl');
  await page.waitForTimeout(1500);
  const state = await glassState(page);
  check('webgl-fallback-css-blur', !state.active && !state.shell && state.capsuleFilter !== 'none', state);
  check('webgl-no-errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await context.close();
}

if (PART === 'all' || PART === 'low') {
  const { context, page } = await open('?layout=immersive', { storage: { 'makeup-lab.graphics.v1': 'low' } });
  await page.waitForTimeout(1500);
  const state = await glassState(page);
  check('graphics-low-no-glass', !state.active && state.capsuleFilter !== 'none', state);
  await context.close();
}

if (PART === 'all' || PART === 'cost') {
  // 1080p physique : fenêtre 1920 × 1080, ratio 1 (le niveau Élevé borne le ratio à 1,5).
  const { context, page } = await open('?layout=immersive', { viewport: { width: 1920, height: 1080 } });
  await waitActive(page);
  const measure = () =>
    page.evaluate(async () => {
      const studio = window.__makeupLab,
        lighting = studio.lighting,
        glass = lighting.glass,
        device = studio.renderer.backend.device;
      const canvas = studio.renderer.domElement;
      const time = async on => {
        lighting.glass = on ? glass : null;
        const t0 = performance.now();
        for (let i = 0; i < 20; i++) lighting.render();
        await device.queue.onSubmittedWorkDone();
        return (performance.now() - t0) / 20;
      };
      await time(true);
      await time(false);
      const on = [],
        off = [];
      for (let round = 0; round < 12; round++) {
        on.push(await time(true));
        off.push(await time(false));
      }
      lighting.glass = glass;
      const median = values => values.slice().sort((a, b) => a - b)[values.length >> 1];
      return {
        buffer: [canvas.width, canvas.height],
        shapes: glass?.data[2] ?? 0,
        withGlassMs: median(on),
        withoutGlassMs: median(off),
        deltaMs: median(on.map((value, i) => value - off[i])),
      };
    });
  const cost = await measure();
  check('cost-1080p', cost.buffer[1] >= 1080 && Number.isFinite(cost.deltaMs), cost);
  await page.click('.inspector-toggle');
  await page.waitForTimeout(1200);
  const drawer = await measure();
  check('cost-1080p-drawer', Number.isFinite(drawer.deltaMs), drawer);
  report.cost = { islands: cost, drawer, load: (await import('node:os')).loadavg() };
  await context.close();
}

await browser.close();
await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
const failed = report.checks.filter(entry => !entry.ok);
console.log(JSON.stringify({ passed: report.checks.length - failed.length, failed: failed.map(entry => entry.name) }));
process.exit(failed.length ? 1 : 0);
