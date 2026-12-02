// Même checkpoint, même navigateur et exécutions alternées du solveur de référence et du WASM.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5530/');
url.searchParams.set('example', 'soft-glam');
url.searchParams.set('step', 'makeup');
url.searchParams.set('paint', 'cpu');
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url.href);
  await page.waitForFunction(
    () => window.__makeupLab?.canMutate() && window.__makeupLab.exportLook().strokes.length === 177,
    null,
    { timeout: 180000 },
  );
  const loadAtStart = loadavg()[0];
  const result = await page.evaluate(async () => {
    const studio = window.__makeupLab;
    await studio.renderer.setAnimationLoop(null);
    const atlas = studio.atlas;
    const look = studio.exportLook();
    const checkpoint = atlas.checkpoint(look);
    const rows = [];
    // Le premier pas crée le module et la mémoire de travail, hors des passages à chaud.
    const coldStart = performance.now();
    atlas.advanceToTick(1);
    const coldMs = performance.now() - coldStart;
    const fallbackScratch = atlas.flowScratch?.byteLength ?? 0;
    for (const step of [30, 1]) {
      for (const backend of ['reference', 'auto', 'auto', 'reference']) {
        atlas.restoreCheckpoint(look, checkpoint);
        const start = performance.now();
        for (let tick = step; tick <= 30; tick += step) atlas.advanceToTick(tick, backend);
        const elapsedMs = performance.now() - start;
        const state = atlas.checkpoint({ ...look, simulation: { ...look.simulation, tick: 30 } });
        const digest = async data =>
          data
            ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), value =>
                value.toString(16).padStart(2, '0'),
              ).join('')
            : null;
        rows.push({
          step,
          backend,
          elapsedMs,
          fields: {
            scalar: await digest(state.scalar),
            material: await digest(state.material),
            brush: await digest(state.brush?.values),
          },
        });
      }
    }
    return {
      backend: studio.snapshot.backend,
      coldMs,
      fallbackScratch,
      strokes: look.strokes.length,
      materialLayers: atlas.materialFields.size,
      rows,
    };
  });
  assert.equal(result.fallbackScratch, 0, 'Le premier pas doit employer le WASM, sans scratch TypeScript.');
  for (const row of result.rows) assert.deepEqual(row.fields, result.rows[0].fields);
  const output = { ...result, loadAtStart, loadAtEnd: loadavg()[0] };
  await mkdir('output/lot27', { recursive: true });
  await writeFile('output/lot27/flow-ab.json', JSON.stringify(output, null, 2));
  console.log({ ...output, rows: output.rows.map(({ step, backend, elapsedMs }) => ({ step, backend, elapsedMs })) });
} finally {
  await browser.close();
}
