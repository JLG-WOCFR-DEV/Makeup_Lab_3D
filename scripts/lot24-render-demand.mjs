// Exécuter sur un bundle de qualification, dans un contexte vierge sans étude enregistrée.
import { selectEngines } from './proof-engines.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { loadavg } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const [mode, url] = process.argv.slice(2);
assert.ok(['reference', 'demande'].includes(mode) && url, 'Usage : <reference|demande> <url>');
const report = [];
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  for (const [backend, query] of selectEngines(
    [
      ['WebGPU', ''],
      ['WebGL2', '&backend=webgl'],
    ],
    '',
    ([name]) => name,
  )) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url + '/?step=makeup' + query, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 120000 });
    const actual = await page.evaluate(() => {
      const s = window.__makeupLab;
      window.renderProbe = { count: 0, last: performance.now() };
      const render = s.lighting.render.bind(s.lighting);
      s.lighting.render = (...args) => {
        render(...args);
        window.renderProbe.count++;
        window.renderProbe.last = performance.now();
        if (window.renderProbe.pointerAt != null && window.renderProbe.pointerMs == null)
          window.renderProbe.pointerMs = window.renderProbe.last - window.renderProbe.pointerAt;
      };
      return s.snapshot.backend;
    });
    assert.equal(actual, backend);
    const count = () => page.evaluate(() => window.renderProbe.count);
    const sample = async (ms = 2500) => {
      const n = await count();
      const t = performance.now();
      await page.waitForTimeout(ms);
      return { images: (await count()) - n, ms: Math.round(performance.now() - t) };
    };
    const settle = async () => {
      if (mode === 'demande')
        await page.waitForFunction(() => performance.now() - window.renderProbe.last > 650, null, { timeout: 45000 });
      else await page.waitForTimeout(1000);
    };
    const wake = async action => {
      await settle();
      const n = await count();
      await action();
      await page.waitForFunction(n => window.renderProbe.count > n, n, { timeout: 8000 });
      await settle();
    };
    const bundle = await page.locator('script[type="module"][src]').first().getAttribute('src');
    const row = { backend, bundle, load: loadavg()[0], initial: await sample() };
    assert.ok(row.initial.images > 2);
    await page.evaluate(() => {
      const s = window.__makeupLab;
      s.setOptions({
        ...s.options,
        hairMotion: false,
        faceMotion: { ...s.options.faceMotion, enabled: false },
        jewelryMotion: false,
      });
      if (s.simulationPlaying) s.toggleSimulation();
    });
    await settle();
    const stage = await page.locator('.stage canvas[role="img"]').boundingBox();
    // Lire l'image réellement présentée, sans appeler Studio.screenshot() qui force un nouveau rendu.
    const portrait = async () => {
      const png = await page.screenshot({
        clip: {
          x: Math.round(stage.x + stage.width * 0.4),
          y: Math.round(stage.y + stage.height * 0.4),
          width: Math.floor(stage.width / 5),
          height: Math.floor(stage.height / 5),
        },
      });
      return createHash('sha256').update(png).digest('hex');
    };
    const before = mode === 'demande' ? await portrait() : null;
    row.repos = await sample();
    if (before) {
      assert.equal(await portrait(), before, 'le visage présenté reste stable au repos');
      const idle = await page.evaluate(() => {
        const d = window.__makeupLab.diagnostics();
        return [d.renderIdle, d.fps];
      });
      assert.deepEqual(idle, [true, 0]);
    }
    assert.ok(mode === 'demande' ? row.repos.images === 0 : row.repos.images > 2, JSON.stringify(row));
    const at = await page.evaluate(() => window.__makeupLab.screenPoint({ u: 0.74, v: 0.47 }, 'skin'));
    await page.evaluate(() => {
      const probe = window.renderProbe;
      window.__makeupLab.renderer.domElement.addEventListener(
        'pointermove',
        () => {
          probe.pointerAt = performance.now();
        },
        { once: true, capture: true },
      );
    });
    await wake(() => page.mouse.move(at.x, at.y));
    row.survolMs = await page.evaluate(() => window.renderProbe.pointerMs);
    assert.ok(Number.isFinite(row.survolMs), 'présentation après pointeur');
    assert.ok(await page.evaluate(() => window.__makeupLab.snapshot.hover?.allowed), 'survol joue');
    await wake(async () => {
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(at.x + i, at.y);
      await page.mouse.up();
    });
    row.samples = await page.evaluate(() =>
      window.__makeupLab.exportLook().strokes.reduce((n, s) => n + s.samples.length, 0),
    );
    assert.equal(row.samples, 9);
    if (backend === 'WebGPU') {
      await page.waitForFunction(() => !window.__makeupLab.diagnostics().gpuInspectionPending);
      const revisions = await page.evaluate(() => {
        const d = window.__makeupLab.diagnostics();
        return [d.inspectedPaintRevision, d.paintRevision];
      });
      assert.equal(revisions[0], revisions[1]);
    }
    const tickBefore = await page.evaluate(() => window.__makeupLab.exportLook().simulation.tick);
    await page.evaluate(() => window.__makeupLab.toggleSimulation());
    await page.waitForFunction(t => window.__makeupLab.exportLook().simulation.tick > t, tickBefore);
    await page.evaluate(() => window.__makeupLab.toggleSimulation());
    await settle();
    const pausedTick = await page.evaluate(() => window.__makeupLab.exportLook().simulation.tick);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__makeupLab.exportLook().simulation.tick), pausedTick);
    await wake(() => page.evaluate(() => window.__makeupLab.undo()));
    assert.equal(await page.evaluate(() => window.__makeupLab.exportLook().strokes.length), 0);
    await wake(() =>
      page.evaluate(() => {
        const s = window.__makeupLab;
        s.setOptions({ ...s.options, exposureEV: (s.options.exposureEV ?? 0) + 0.5 });
      }),
    );
    if (before) assert.notEqual(await portrait(), before, 'le réglage modifie le portrait présenté');
    const old = await page.evaluate(() => window.__makeupLab.camera.position.toArray());
    await wake(async () => {
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(at.x + 60, at.y + 20, { steps: 4 });
      await page.mouse.up({ button: 'right' });
    });
    assert.notDeepEqual(await page.evaluate(() => window.__makeupLab.camera.position.toArray()), old);
    await wake(() => page.setViewportSize({ width: 1200, height: 780 }));
    await page.evaluate(() => {
      const s = window.__makeupLab;
      s.setOptions({ ...s.options, hairMotion: true });
    });
    const clockBefore = await page.evaluate(() => window.__makeupLab.hairClock.seconds);
    row.meches = await sample();
    const clockAfter = await page.evaluate(() => window.__makeupLab.hairClock.seconds);
    assert.ok(clockAfter > clockBefore && row.meches.images > 2, 'animation des mèches');
    await page.evaluate(() => {
      const s = window.__makeupLab;
      s.setOptions({ ...s.options, hairMotion: false });
    });
    await settle();
    row.reposFinal = await sample();
    assert.ok(mode === 'demande' ? row.reposFinal.images === 0 : row.reposFinal.images > 2);
    assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.error), null);
    assert.deepEqual(errors, []);
    report.push(row);
    console.log(JSON.stringify(row));
    await page.close();
  }
} finally {
  await browser.close();
  await mkdir('output/lot24-rendu', { recursive: true });
  await writeFile('output/lot24-rendu/' + mode + '.json', JSON.stringify(report, null, 2));
}
