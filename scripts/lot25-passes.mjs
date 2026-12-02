// Borne supérieure du gain de pré-passe sur caméra figée et réallocations pendant un changement de DPR.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { loadavg } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5525/?example=soft-glam&step=makeup');
  await page.waitForFunction(
    () => window.__makeupLab?.canMutate() && window.__makeupLab.exportLook().strokes.length > 10,
    null,
    { timeout: 150000 },
  );
  const loadAtStart = loadavg()[0];
  const result = await page.evaluate(async () => {
    const s = window.__makeupLab;
    await s.renderer.setAnimationLoop(null);
    const queue = s.renderer.backend.device.queue,
      pre = s.lighting.basePasses[0],
      draw = pre.updateBefore;
    let calls = 0,
      reuse = false;
    pre.updateBefore = function (frame) {
      calls++;
      if (!reuse) return draw.call(this, frame);
    };
    const blocks = [];
    for (const skip of [false, true, true, false, true, false, false, true]) {
      reuse = skip;
      const times = [];
      for (let i = 0; i < 36; i++) {
        const t = performance.now();
        s.lighting.render();
        await queue.onSubmittedWorkDone();
        if (i >= 6) times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      blocks.push({ reuse, medianMs: times[15], p90Ms: times[27] });
    }
    pre.updateBefore = draw;
    const skin = s.mesh;
    const original = skin.material;
    // Le matériau physique vierge conserve les normales de la peau et les morphs du maillage.
    const minimal = new original.constructor();
    minimal.normalNode = original.normalNode;
    minimal.normalMap = original.normalMap;
    minimal.normalScale.copy(original.normalScale);
    minimal.side = original.side;
    let simple = false;
    pre.updateBefore = function (frame) {
      if (simple) skin.material = minimal;
      try {
        return draw.call(this, frame);
      } finally {
        skin.material = original;
      }
    };
    const pixels = async () => {
      const i = new Image();
      i.src = s.screenshot();
      await i.decode();
      const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
      c.drawImage(i, 0, 0);
      return c.getImageData(0, 0, i.width, i.height).data;
    };
    const skinBlocks = [];
    let reference;
    for (const candidate of [false, true, true, false]) {
      simple = candidate;
      const times = [];
      for (let i = 0; i < 32; i++) {
        const start = performance.now();
        s.lighting.render();
        await queue.onSubmittedWorkDone();
        if (i >= 8) times.push(performance.now() - start);
      }
      const rgba = await pixels();
      reference ??= rgba;
      let max = 0,
        changed = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        const d = Math.max(...[0, 1, 2].map(c => Math.abs(reference[i + c] - rgba[i + c])));
        max = Math.max(d, max);
        if (d) changed++;
      }
      skinBlocks.push({ simple, medianMs: times.sort((a, b) => a - b)[12], max, changed });
    }
    pre.updateBefore = draw;
    minimal.dispose();
    const resets = [];
    let targets = new Set();
    for (const pass of [...s.lighting.basePasses, ...s.lighting.hairPasses])
      pass.renderTarget.addEventListener('dispose', () => targets.add(pass.renderTarget));
    const dpr = s.renderer.getPixelRatio();
    for (const scale of [0.75, 1, 0.75, 1]) {
      targets = new Set();
      s.renderer.setPixelRatio(dpr * scale);
      s.lighting.render();
      await queue.onSubmittedWorkDone();
      resets.push({ scale, targets: targets.size });
    }
    return {
      blocks,
      skinBlocks,
      resets,
      calls,
      resolution: s.snapshot.resolution,
      backend: s.snapshot.backend,
      error: s.snapshot.error,
    };
  });
  assert.equal(result.error, null);
  assert.ok(result.calls >= 288);
  await mkdir('output/lot25', { recursive: true });
  await writeFile(
    'output/lot25/passes.json',
    JSON.stringify({ ...result, loadAtStart, loadAtEnd: loadavg()[0] }, null, 2),
  );
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
