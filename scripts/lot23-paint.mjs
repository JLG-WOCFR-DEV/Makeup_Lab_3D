// Dépôt réel au pinceau, profil du repli CPU sur WebGPU. Temps de soumission JS distinct de l'exécution GPU.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadavg } from 'node:os';
import { writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    window.reactCommits = 0;
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      inject: () => 1,
      onCommitFiberRoot: () => window.reactCommits++,
      onCommitFiberUnmount: () => {},
    };
  });
  const url = new URL(process.env.PROOF_URL ?? 'http://127.0.0.1:5483/');
  url.searchParams.set('paint', 'cpu');
  url.searchParams.set('step', 'makeup');
  await page.goto(url.href);
  await page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
    null,
    { timeout: 120000 },
  );
  const welcome = page.getByRole('button', { name: 'Fermer l’accueil' });
  if (await welcome.isVisible()) await welcome.click();
  const instrument = () => {
    const s = window.__makeupLab;
    const values = (window.measures = {});
    const wrap = (o, key, label) => {
      const original = o[key];
      o[key] = function (...args) {
        const start = performance.now();
        try {
          return original.apply(this, args);
        } finally {
          const row = (values[label] ??= { calls: 0, ms: 0 });
          row.calls++;
          row.ms += performance.now() - start;
        }
      };
    };
    const atlas = Object.getPrototypeOf(s.atlas);
    wrap(atlas, 'applyStroke', 'solveur');
    wrap(atlas, 'advanceToTick', 'simulation');
    wrap(s.atlas, 'compose', 'composition');
    wrap(s, 'composePaintDisplay', 'compositionEtCopie');
    if (typeof GPUQueue !== 'undefined') wrap(GPUQueue.prototype, 'writeTexture', 'envoiTextures');
    wrap(s, 'renderHairShadow', 'preparationOmbresEtFibres');
    window.idleStats = { frames: 0, horlogeCheveuxActive: 0 };
    let last = s.hairClock.seconds;
    const frame = s.frame.bind(s);
    s.frame = t => {
      frame(t);
      if (s.hairClock.seconds !== last) window.idleStats.horlogeCheveuxActive++;
      window.idleStats.frames++;
      last = s.hairClock.seconds;
    };
    window.reactCommits = 0;
    return s.screenPoint({ u: 0.74, v: 0.47 }, 'skin');
  };
  const at = await page.evaluate(instrument);
  await page.waitForTimeout(3000);
  const loadAtStart = loadavg()[0];
  const idle = await page.evaluate(() => ({ ...window.idleStats, commitsReact: window.reactCommits }));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) {
    await page.mouse.move(at.x + i / 2, at.y);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
  await page.waitForTimeout(700);
  const report = await page.evaluate(() => ({
    backend: window.__makeupLab.snapshot.paintingBackend,
    renderer: window.__makeupLab.snapshot.backend,
    error: window.__makeupLab.snapshot.error,
    gestes: window.__makeupLab.exportLook().strokes.length,
    échantillons: window.__makeupLab.exportLook().strokes.reduce((sum, stroke) => sum + stroke.samples.length, 0),
    commitsReact: window.reactCommits,
    ...window.measures,
  }));
  assert.equal(report.backend, 'CPU reference');
  assert.equal(report.error, null);
  assert.equal(report.échantillons, 31);
  const simulations = [];
  if (process.env.PAINT_PROFILE_SIMULATION === '1') {
    const wet = new URL(url);
    wet.searchParams.set('example', 'soft-glam');
    for (const flow of [false, true]) {
      // Chaque variante repart du même journal humide au tick zéro.
      await page.goto(wet.href);
      await page.waitForFunction(
        () => {
          const s = window.__makeupLab;
          return s?.canMutate() && s.exportLook().strokes.length > 100 && !s.dirty;
        },
        null,
        { timeout: 180000 },
      );
      await page.evaluate(instrument);
      const scene = await page.evaluate(async enabled => {
        const studio = window.__makeupLab;
        await studio.setSurfaceFlow(enabled);
        const look = studio.exportLook();
        return { strokes: look.strokes.length, materialLayers: studio.atlas.materialFields.size };
      }, flow);
      assert.ok(scene.materialLayers > 1);
      await page.waitForFunction(() => !window.__makeupLab.dirty && window.__makeupLab.canMutate());
      for (let repetition = 0; repetition < 3; repetition++) {
        const before = await page.evaluate(async () => {
          const studio = window.__makeupLab;
          for (const key of Object.keys(window.measures)) delete window.measures[key];
          const tick = studio.atlas.tick;
          await studio.advanceSimulation(1);
          return tick;
        });
        await page.waitForFunction(() => !window.__makeupLab.dirty && window.__makeupLab.canMutate());
        const measures = await page.evaluate(() => ({
          tick: window.__makeupLab.atlas.tick,
          ...window.measures,
        }));
        assert.equal(measures.tick - before, 30);
        assert.equal(measures.simulation.calls, 1);
        assert.ok(measures.composition.calls > 0);
        const { simulation, composition, compositionEtCopie } = measures;
        simulations.push({ flow, repetition, ...scene, simulation, composition, compositionEtCopie });
      }
    }
  }
  const result = { idle, report, simulations, loadAtStart, loadAtEnd: loadavg()[0] };
  await writeFile(process.env.PAINT_OUTPUT ?? 'output/lot23/paint.json', JSON.stringify(result, null, 2));
  console.log(result);
} finally {
  await browser.close();
}
