// Compare la réduction et les champs complets sur les mêmes pixels GPU (profil isolé).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const base = process.env.PROOF_URL ?? 'http://127.0.0.1:5280/';
const closeEnough = (value, expected) => Math.abs(value - expected) <= 1e-10 + Math.abs(expected) * 5e-7;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(base + '?step=makeup');
  await page.waitForFunction(() => window.__makeupLab?.canMutate());
  assert.deepEqual(await page.evaluate(() => window.__makeupLab.gpu.readReducedTotals()), {
    scalar: 0,
    material: { pigment: 0, binder: 0, vehicle: 0, released: 0 },
  });
  const firstLayer = await page.evaluate(async () => {
    const studio = window.__makeupLab;
    const before = await studio.captureProject();
    const product = studio.getProducts().find(entry => entry.allowedRegions.includes('rightCheek'));
    await studio.extendStudy(product, ['rightCheek']);
    const after = await studio.captureProject();
    return {
      emptyTiles: before.checkpoint.layout.tiles.length,
      tiles: after.checkpoint.layout.tiles.length,
      reserves: after.checkpoint.brush.values.length,
      products: after.look.products.length,
    };
  });
  assert.deepEqual(firstLayer, {
    emptyTiles: 0,
    tiles: 1,
    reserves: firstLayer.products * 8,
    products: firstLayer.products,
  });
  await page.goto(base + '?example=soft-glam&step=makeup');
  await page.waitForFunction(
    () => {
      const studio = window.__makeupLab;
      return studio?.snapshot.error || (studio?.canMutate() && studio.exportLook().strokes.length > 10);
    },
    null,
    { timeout: 120_000 },
  );
  await page.waitForFunction(
    () => window.__makeupLab.snapshot.error || !window.__makeupLab.diagnostics().gpuInspectionPending,
    null,
    { timeout: 60_000 },
  );
  const run = () =>
    page.evaluate(async () => {
      const studio = window.__makeupLab,
        gpu = studio.gpu;
      if (studio.snapshot.error) throw new Error(studio.snapshot.error);
      const measure = async work => {
        const start = performance.now();
        return { data: await work(), ms: performance.now() - start };
      };
      const rounds = [];
      for (let index = 0; index < 5; index++) {
        await studio.renderer.backend.device.queue.onSubmittedWorkDone();
        const reduced = await measure(() => gpu.readReducedTotals());
        const full = await measure(() =>
          gpu.readTotals(
            () => true,
            async () => {},
            gpu.layout.count,
          ),
        );
        rounds.push({ reduced: reduced.ms, full: full.ms });
        if (index === 4)
          return {
            gpu: reduced.data,
            cpu: full.data,
            rounds,
            cells: gpu.layout.count,
            readBytes: gpu.totalsReadbackBytes,
            resolutions: [...new Set(gpu.layout.tiles.map(tile => tile.resolution ?? gpu.layout.size))],
            tick: studio.diagnostics().simulationTick,
          };
      }
    });
  const fresh = await run();
  assert.ok(fresh.cpu.material.pigment > 0);
  await page.evaluate(() => window.__makeupLab.advanceSimulation(9));
  const dried = await run();
  assert.ok(dried.cpu.material.released > fresh.cpu.material.released);
  await page.evaluate(async () => {
    const studio = window.__makeupLab,
      look = studio.exportLook();
    const historical = look.strokes.find(stroke => stroke.mode === 'deposit');
    delete historical.material;
    look.strokes = [historical];
    if (look.toolCleanEvents) look.toolCleanEvents = [];
    await studio.load(look);
  });
  const scalar = await run();
  assert.ok(scalar.cpu.scalar > 0);
  for (const [scenario, data] of Object.entries({ fresh, dried, scalar })) {
    const { gpu, cpu, ...metrics } = data;
    assert.ok(metrics.readBytes < (metrics.cells * 20) / 100, JSON.stringify(metrics));
    assert.ok(closeEnough(gpu.scalar, cpu.scalar));
    for (const key of Object.keys(cpu.material))
      assert.ok(
        closeEnough(gpu.material[key], cpu.material[key]),
        `${key}: ${gpu.material[key]} / ${cpu.material[key]}`,
      );
    console.log(JSON.stringify({ scenario, gpu, cpu, ...metrics }));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
