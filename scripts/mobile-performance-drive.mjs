// Qualification isolée : aucune lecture de l'étude du navigateur de l'utilisateur.
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const size = process.argv[2] ?? '390x844',
  backend = process.argv[3] ?? 'gpu';
const [width, height] = size.split('x').map(Number),
  mobile = width < 801 || height < 600;
const dir = 'output/mobile-implementation-2026-11-15';
await mkdir(dir, { recursive: true });
const report = { size, backend, load: loadavg(), errors: [], checks: [] };
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 3 : 1,
    isMobile: mobile,
    hasTouch: mobile,
  });
  page.on('pageerror', e => report.errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') report.errors.push(m.text());
  });
  await page.addInitScript(() => {
    window.__proof = { pipelines: [], frames: [], phase: 'load' };
    for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
      if (!globalThis.GPUDevice?.prototype[name]) continue;
      const f = GPUDevice.prototype[name];
      GPUDevice.prototype[name] = function (...args) {
        window.__proof.pipelines.push({ name, phase: window.__proof.phase });
        return f.apply(this, args);
      };
    }
  });
  await page.goto(
    `http://127.0.0.1:5396/?step=makeup${backend === 'webgl' ? '&backend=webgl' : backend === 'cpu' ? '&paint=cpu' : ''}`,
  );
  await page.waitForFunction(() => window.__makeupLab?.snapshot.ready || window.__makeupLab?.snapshot.error, null, {
    timeout: 180000,
  });
  console.log('Visage prêt');
  report.initial = await page.evaluate(() => ({
    snapshot: window.__makeupLab.diagnostics(),
    graphics: window.__makeupLab.options.graphics,
  }));
  if (report.initial.snapshot.error) throw new Error(report.initial.snapshot.error);
  await page.waitForFunction(() => window.__makeupLab.snapshot.interactive, null, { timeout: 90000 });
  await page.evaluate(() => {
    const s = window.__makeupLab,
      render = s.lighting.render.bind(s.lighting);
    s.lighting.render = () => {
      const t = performance.now();
      render();
      window.__proof.frames.push({ t, ms: performance.now() - t, phase: window.__proof.phase });
    };
    window.__atlasBefore = document.querySelector('.atlas-window canvas');
    window.__proof.phase = 'idle';
  });
  await page.waitForTimeout(6500);
  console.log('Repos mesuré');
  report.idle = await page.evaluate(() => {
    const f = window.__proof.frames.filter(f => f.phase === 'idle');
    return {
      presents: f.length,
      fps: ((f.length - 1) * 1000) / (f.at(-1).t - f[0].t),
      snapshot: window.__makeupLab.diagnostics(),
    };
  });
  await page.screenshot({ path: `${dir}/${size}-${backend}-closed.png` });
  if (mobile) {
    for (const name of ['Personnage', 'Maquillage', 'Calques', 'Rendu']) {
      await page.getByRole('button', { name, exact: true }).click();
      await page.waitForTimeout(150);
      const check = await page.evaluate(() => {
        const stage = document.querySelector('.stage').getBoundingClientRect(),
          panel = document.querySelector('.inspector-panel').getBoundingClientRect();
        return {
          stage: { width: stage.width, height: stage.height },
          panel: { x: panel.x, y: panel.y, width: panel.width, height: panel.height },
          overflow: document.documentElement.scrollWidth > innerWidth,
          atlasPreserved: window.__atlasBefore === document.querySelector('.atlas-window canvas'),
        };
      });
      report.checks.push({ name, ...check });
      if (
        check.overflow ||
        !check.atlasPreserved ||
        check.stage.height < 180 ||
        check.panel.y + check.panel.height > height
      )
        throw new Error(`Layout ${name}: ${JSON.stringify(check)}`);
      await page.screenshot({ path: `${dir}/${size}-${backend}-${name}.png` });
      await page.getByRole('button', { name: 'Fermer les réglages' }).click();
    }
    await page.getByRole('button', { name: 'Maquillage', exact: true }).click();
    await page.getByRole('combobox', { name: 'Étape du maquillage' }).selectOption('sculpt');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await page.screenshot({ path: `${dir}/${size}-${backend}-tools.png` });
    await page.getByRole('button', { name: 'Fermer les réglages' }).click();
  }
  await page.waitForFunction(() => window.__makeupLab.snapshot.interactive);
  report.picking = await page.evaluate(() => {
    const s = window.__makeupLab;
    s.setOptions({ ...s.options, graphics: 'high' });
    return { before: s.exportLook().strokes.length };
  });
  await page.waitForFunction(
    () => window.__makeupLab.snapshot.interactive && !window.__makeupLab.needsShaderPreparation,
  );
  report.picking = await page.evaluate(() => {
    const s = window.__makeupLab,
      rect = s.renderer.domElement.getBoundingClientRect();
    const old = s.surface.paintMesh.raycast,
      native = Object.getPrototypeOf(s.surface.paintMesh).raycast;
    const timings = [],
      refs = [];
    let mismatch = 0;
    const pack = h => (h ? [h.object.uuid, h.faceIndex, h.distance, h.uv?.x, h.uv?.y] : null);
    for (let i = 0; i < 80; i++) {
      const x = rect.left + rect.width * (0.27 + 0.46 * (((i * 17) % 80) / 79));
      const y = rect.top + rect.height * (0.2 + 0.65 * (((i * 31) % 80) / 79));
      const a = performance.now(),
        hit = s.hit(x, y);
      timings.push(performance.now() - a);
      s.surface.paintMesh.raycast = native;
      const b = performance.now(),
        reference = s.raycaster.intersectObject(s.surface.root, true)[0];
      refs.push(performance.now() - b);
      s.surface.paintMesh.raycast = old;
      if (JSON.stringify(pack(hit)) !== JSON.stringify(pack(reference))) mismatch++;
    }
    const summary = a => {
      a.sort((a, b) => a - b);
      return { p50: a[Math.floor(a.length / 2)], p95: a[Math.floor(a.length * 0.95)], max: a.at(-1) };
    };
    return { rays: timings.length, mismatch, optimized: summary(timings), reference: summary(refs) };
  });
  if (report.picking.mismatch) throw new Error(`Picking mismatches: ${report.picking.mismatch}`);
  await page.evaluate(() => {
    window.__proof.phase = 'first-hover';
  });
  const box = await page.locator('.stage').boundingBox();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.55);
  await page.waitForTimeout(500);
  report.firstHoverPipelines = await page.evaluate(() =>
    window.__proof.pipelines.filter(p => p.phase === 'first-hover'),
  );
  if (mobile) {
    if (report.firstHoverPipelines.length) throw new Error('Shader encore compilé au premier survol');
    await page.evaluate(() => {
      const s = window.__makeupLab;
      s.setOptions({ ...s.options, graphics: 'auto', tool: 'deposit' });
      s.view('front');
    });
    await page.waitForFunction(
      () => window.__makeupLab.snapshot.interactive && !window.__makeupLab.needsShaderPreparation,
    );
    const point = await page.evaluate(() => {
      const s = window.__makeupLab;
      for (const u of [0.3, 0.35, 0.65, 0.7])
        for (const v of [0.45, 0.5, 0.55]) {
          const p = s.screenPoint({ u, v });
          if (!p) continue;
          s.hover(p.x, p.y, 0);
          if (s.snapshot.hover?.allowed && document.elementFromPoint(p.x, p.y) === s.renderer.domElement) return p;
        }
      throw new Error('Aucune joue peignable trouvée');
    });
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, points) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([id, x, y]) => ({ id, x, y, radiusX: 3, radiusY: 3, force: 0.6 })),
      });
    const strokes = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    const before = await strokes();
    await touch('touchStart', [[1, point.x, point.y]]);
    await touch('touchStart', [
      [1, point.x, point.y],
      [2, point.x + 25, point.y + 10],
    ]);
    await touch('touchMove', [
      [1, point.x + 5, point.y],
      [2, point.x + 30, point.y + 10],
    ]);
    await touch('touchEnd', []);
    await page.waitForTimeout(150);
    const afterOrbit = await strokes();
    if (afterOrbit !== before) throw new Error('Le geste à deux doigts a peint');
    await page.evaluate(() => {
      window.__makeupLab.view('front');
      window.__proof.phase = 'touch-paint';
    });
    await touch('touchStart', [[1, point.x, point.y]]);
    await page.waitForTimeout(100);
    for (let i = 0; i < 60; i++) {
      await touch('touchMove', [[1, point.x + Math.sin(i / 8) * 12, point.y + Math.cos(i / 8) * 8]]);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', []);
    await page.waitForFunction(
      () =>
        !window.__makeupLab.layerJob &&
        !window.__makeupLab.shaderPreparation &&
        !window.__makeupLab.needsShaderPreparation,
      null,
      { timeout: 120000 },
    );
    await page.waitForTimeout(250);
    report.touch = await page.evaluate(
      ({ before, afterOrbit }) => {
        const s = window.__makeupLab,
          f = window.__proof.frames.filter(f => f.phase === 'touch-paint');
        const dt = f
          .slice(1)
          .map((e, i) => e.t - f[i].t)
          .sort((a, b) => a - b);
        return {
          before,
          afterOrbit,
          afterPaint: s.exportLook().strokes.length,
          presentedFPS: ((f.length - 1) * 1000) / (f.at(-1).t - f[0].t),
          p95: dt[Math.floor(dt.length * 0.95)],
          max: dt.at(-1),
          autoQuality: s.snapshot.autoQuality,
        };
      },
      { before, afterOrbit },
    );
    if (report.touch.afterPaint <= before) throw new Error('Le glisser tactile ne peint pas');
    console.log('Toucher vérifié', JSON.stringify(report.touch));
    await page.waitForFunction(
      () => window.__makeupLab.snapshot.interactive && !window.__makeupLab.needsShaderPreparation,
    );
    await page.evaluate(() => {
      window.__proof.phase = 'touch-warm';
    });
    await touch('touchStart', [[1, point.x, point.y]]);
    await page.waitForTimeout(100);
    for (let i = 0; i < 60; i++) {
      await touch('touchMove', [[1, point.x + Math.sin(i / 8) * 12, point.y + Math.cos(i / 8) * 8]]);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', []);
    await page.waitForFunction(
      () =>
        !window.__makeupLab.layerJob &&
        !window.__makeupLab.shaderPreparation &&
        !window.__makeupLab.needsShaderPreparation,
      null,
      { timeout: 120000 },
    );
    await page.waitForTimeout(250);
    report.touchWarm = await page.evaluate(() => {
      const f = window.__proof.frames.filter(f => f.phase === 'touch-warm'),
        dt = f
          .slice(1)
          .map((e, i) => e.t - f[i].t)
          .sort((a, b) => a - b);
      return {
        fps: ((f.length - 1) * 1000) / (f.at(-1).t - f[0].t),
        p95: dt[Math.floor(dt.length * 0.95)],
        max: dt.at(-1),
        pipelines: window.__proof.pipelines.filter(p => p.phase === 'touch-warm').length,
        strokes: window.__makeupLab.exportLook().strokes.length,
      };
    });
    console.log('Peinture chaude', JSON.stringify(report.touchWarm));
    await cdp.detach();
  }
  if (process.env.BUDGET_PROOF === '1') {
    await page.evaluate(() => {
      const s = window.__makeupLab;
      s.setOptions({ ...s.options, graphics: 'auto' });
      window.__budgetLook = JSON.stringify(s.exportLook());
      window.__budgetOptions = JSON.stringify(s.options);
    });
    await page.waitForFunction(
      () => window.__makeupLab.snapshot.interactive && !window.__makeupLab.needsShaderPreparation,
    );
    await page.evaluate(() => {
      const s = window.__makeupLab;
      window.__budgetRender = s.lighting.render.bind(s.lighting);
      s.lighting.render = () => {
        const until = performance.now() + 40;
        while (performance.now() < until) {}
        window.__budgetRender();
      };
    });
    await page.waitForTimeout(6500);
    report.budget = await page.evaluate(() => {
      const s = window.__makeupLab;
      s.lighting.render = window.__budgetRender;
      return {
        levelUnderLoad: s.autoGraphics.level,
        dpr: s.renderer.getPixelRatio(),
        fibres: s.snapshot.hairFibreCount,
        optionsUnchanged: window.__budgetOptions === JSON.stringify(s.options),
        lookUnchanged: window.__budgetLook === JSON.stringify(s.exportLook()),
      };
    });
    // La reprise est mesurée sur une vue mobile : réserve de rendu suffisante,
    // même quand d'autres tests du dépôt sollicitent le Mac.
    await page.setViewportSize({ width: 390, height: 844 });
    report.budget.recovery = [];
    for (let i = 0; i < 16; i++) {
      await page.waitForTimeout(1000);
      report.budget.recovery.push(
        await page.evaluate(() => ({
          level: window.__makeupLab.autoGraphics.level,
          cost: window.__makeupLab.snapshot.renderCostMs,
          fps: window.__makeupLab.snapshot.fps,
        })),
      );
    }
    report.budget.afterRecovery = await page.evaluate(() => window.__makeupLab.autoGraphics.level);
    if (
      report.budget.levelUnderLoad >= 4 ||
      !report.budget.optionsUnchanged ||
      !report.budget.lookUnchanged ||
      report.budget.afterRecovery <= report.budget.levelUnderLoad
    )
      throw new Error(`Budget: ${JSON.stringify(report.budget)}`);
    console.log('Adaptation vérifiée', JSON.stringify(report.budget));
  }
  report.final = await page.evaluate(() => window.__makeupLab.diagnostics());
  console.log(
    JSON.stringify({
      size,
      backend,
      fps: report.idle.fps,
      picking: report.picking,
      errors: report.errors,
      firstHoverPipelines: report.firstHoverPipelines.length,
    }),
  );
} catch (error) {
  report.failure = String(error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(`${dir}/proof-${size}-${backend}.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
