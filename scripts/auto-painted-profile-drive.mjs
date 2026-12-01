// Chronométrage du studio de développement dans Chrome pour Mac avec un viewport tactile.
// Chaque passage utilise un contexte neuf. Les temps d'image sont ceux des appels au rendu du studio.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir, loadavg } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const stage = process.argv[2] ?? 'baseline';
const audit = process.env.PROFILE_INSPECTION === '1';
assert.match(stage, /^[a-z0-9-]+$/);
const dir = 'output/auto-painted-profile';
await mkdir(dir, { recursive: true });
const report = { host: 'Chrome pour Mac, émulation tactile, 390 × 844, DPR 3', load: loadavg(), stage };
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    homedir() +
      '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(60000);
  await page.addInitScript(() => {
    localStorage.setItem('makeup-lab.graphics.v1', 'auto');
    localStorage.setItem('makeup-lab-hair-v1', 'bob');
    window.samples = { frames: [], operations: [], marks: {} };
    for (const name of [
      'createRenderPipeline',
      'createRenderPipelineAsync',
      'createComputePipeline',
      'createComputePipelineAsync',
    ]) {
      const orig = window.GPUDevice?.prototype[name];
      if (orig)
        GPUDevice.prototype[name] = function (...args) {
          window.samples.operations.push({ name, t: performance.now() });
          return orig.apply(this, args);
        };
    }
  });
  await page.goto(
    new URL('?avatar=metahuman&example=clean-girl', process.env.PROOF_URL ?? 'http://127.0.0.1:5194').href,
    { waitUntil: 'domcontentloaded', timeout: 120000 },
  );
  const ready = () =>
    page.waitForFunction(
      () => {
        const s = window.__makeupLab;
        if (s?.snapshot.error) throw Error(s.snapshot.error);
        return (
          s?.snapshot.interactive &&
          !s.shaderPreparation &&
          !s.needsShaderPreparation &&
          !s.layerJob &&
          s.snapshot.strokes >= 48 &&
          s.snapshot.hairTriangles > 0
        );
      },
      null,
      { timeout: 240000 },
    );
  await ready();
  report.setup = await page.evaluate(audit => {
    const s = window.__makeupLab,
      samples = window.samples;
    const render = s.lighting.render.bind(s.lighting);
    s.lighting.render = (...args) => {
      const t = performance.now();
      const result = render(...args);
      samples.frames.push(t);
      return result;
    };
    const wrap = (target, name) => {
      if (!target || typeof target[name] !== 'function') return;
      const orig = target[name];
      target[name] = function (...args) {
        const event = { name, t: performance.now() };
        samples.operations.push(event);
        const result = orig.apply(this, args);
        event.cpu = performance.now() - event.t;
        if (result && typeof result.then === 'function')
          result.then(
            value => {
              event.duration = performance.now() - event.t;
              if (value?.byteLength) event.bytes = value.byteLength;
            },
            () => {},
          );
        return result;
      };
    };
    for (const name of [
      'hit',
      'paintPointer',
      'refresh',
      'renderHairShadow',
      'prepareShaders',
      'swapPaintEngine',
      'extendStudy',
      'addProduct',
    ])
      wrap(s, name);
    if (s.gpu) wrap(Object.getPrototypeOf(s.gpu), 'checkpoint');
    if (audit) {
      for (const name of ['inspectGPU', 'emit', 'frame', 'onChange']) wrap(s, name);
      for (const name of ['readback', 'preview', 'readbackMaterial', 'readbackTools', 'sync'])
        wrap(Object.getPrototypeOf(s.gpu), name);
      wrap(s.surface, 'setGroomCoating');
      wrap(s.surface, 'setGroom');
      wrap(s.lighting, 'render');
      new PerformanceObserver(list => {
        for (const task of list.getEntries())
          samples.operations.push({ name: 'longtask', t: task.startTime, cpu: task.duration });
      }).observe({ entryTypes: ['longtask'] });
    }
    samples.operations = [];
    return {
      gpu: s.snapshot.backend,
      adapter: s.snapshot.adapter,
      avatar: s.snapshot.avatar,
      face: s.snapshot.metahumanFace,
      hair: s.snapshot.hairStyle,
      hairTriangles: s.snapshot.hairTriangles,
      strokes: s.snapshot.strokes,
      graphics: s.options.graphics,
      product: s.options.productId,
    };
  }, audit);
  console.log('Étude prête', report.setup);
  assert.equal(report.setup.avatar, 'metahuman');
  assert.equal(report.setup.hair, 'bob');
  assert.equal(report.setup.graphics, 'auto');
  assert.equal(report.setup.strokes, 48);
  const mark = key =>
    page.evaluate(key => {
      const s = window.__makeupLab;
      window.samples.marks[key] = {
        t: performance.now(),
        product: s.options.productId,
        strokes: s.snapshot.strokes,
        level: s.autoGraphics.level,
        dpr: s.renderer.getPixelRatio(),
      };
    }, key);
  await page.waitForTimeout(3500);
  await mark('repos:debut');
  await page.waitForTimeout(3200);
  await mark('repos:fin');
  const point = await page.evaluate(() => {
    const s = window.__makeupLab;
    for (const u of [0.3, 0.35, 0.65, 0.7, 0.5])
      for (const v of [0.45, 0.5, 0.55]) {
        const p = s.screenPoint({ u, v });
        if (!p) continue;
        s.hover(p.x, p.y, 0);
        if (s.snapshot.hover?.allowed && document.elementFromPoint(p.x, p.y) === s.renderer.domElement) return p;
      }
    throw Error('Joue non trouvée');
  });
  const cdp = await page.context().newCDPSession(page);
  const paintPhases = audit
    ? ['peinture1', 'peinture2', 'peintureSansInspection1', 'peintureSansInspection2']
    : ['peinture1', 'peinture2'];
  if (audit) await cdp.send('Profiler.enable');
  for (const phase of paintPhases) {
    if (phase === 'peintureSansInspection1')
      await page.evaluate(() => {
        const s = window.__makeupLab,
          inspect = s.inspectGPU;
        s.inspectGPU = function (...args) {
          if (s.pointerId === null) return inspect.apply(this, args);
        };
      });
    if (audit) await cdp.send('Profiler.start');
    await mark(phase + ':debut');
    const send = (type, x, y) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x === undefined ? [] : [{ id: 1, x, y, radiusX: 3, radiusY: 3, force: 0.6 }],
      });
    await send('touchStart', point.x, point.y);
    await page.waitForTimeout(105);
    for (let i = 0; i < 75; i++) {
      const angle = i / 8;
      await send('touchMove', point.x + 10 * Math.sin(angle), point.y + 6 * Math.cos(angle));
      await page.waitForTimeout(17);
    }
    await send('touchEnd');
    await ready();
    await mark(phase + ':fin');
    if (audit) {
      const { profile } = await cdp.send('Profiler.stop');
      await writeFile(dir + '/' + stage + '-' + phase + '.cpuprofile', JSON.stringify(profile));
    }
    if (process.env.CHECK_SETTLED === '1') {
      await page.waitForFunction(
        () => {
          const s = window.__makeupLab;
          return !s.inspectionPending && s.inspectedRevision === s.gpuRevision;
        },
        null,
        { timeout: 30000 },
      );
      const settled = await page.evaluate(() => {
        const s = window.__makeupLab;
        return { inspected: s.inspectedRevision, paint: s.gpuRevision, mass: s.snapshot.mass };
      });
      (report.afterRelease ??= {})[phase] = settled;
      assert.ok(settled.mass > 0);
    }
    await page.waitForTimeout(350);
  }
  await cdp.detach();
  await page.getByRole('button', { name: 'Maquillage', exact: true }).tap();
  await page.getByRole('combobox', { name: 'Étape du maquillage' }).selectOption('lips');
  async function shade(phase, group, name, id, owned) {
    await page.locator('#product-collection').selectOption(group);
    const target = page.locator('.collection-swatches').getByRole('button', { name, exact: true });
    await target.scrollIntoViewIfNeeded();
    await ready();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(id => window.__makeupLab.getProducts().some(p => p.id === id), id), owned);
    assert.notEqual(await page.evaluate(() => window.__makeupLab.options.productId), id);
    await mark(phase + ':debut');
    await target.tap();
    await page.waitForFunction(
      id => window.__makeupLab.options.productId === id && window.__makeupLab.snapshot.interactive,
      id,
      { timeout: 120000 },
    );
    await ready();
    await mark(phase + ':fin');
    await page.waitForTimeout(500);
  }
  await shade('teinteConnue', 'gloss', 'Gloss · transparent', 'gloss-clear-free', true);
  await shade('teinteNouvelle', 'lipstick', 'Rouge · nude rosé', 'rouge-nude-free', false);
  const raw = await page.evaluate(() => window.samples);
  report.marks = raw.marks;
  report.results = {};
  const rounded = n => Math.round(n * 10) / 10;
  for (const name of ['repos', ...paintPhases, 'teinteConnue', 'teinteNouvelle']) {
    const a = raw.marks[name + ':debut'],
      b = raw.marks[name + ':fin'];
    const intervals = raw.frames
      .slice(1)
      .flatMap((t, i) => (raw.frames[i] < b.t && t > a.t ? [t - raw.frames[i]] : []));
    const sorted = intervals.slice().sort((x, y) => x - y);
    const ops = {};
    for (const e of raw.operations.filter(e => e.t >= a.t && e.t <= b.t)) {
      const o = (ops[e.name] ??= { count: 0, maxCpu: 0, maxDuration: 0 });
      o.count++;
      o.maxCpu = Math.max(o.maxCpu, rounded(e.cpu ?? 0));
      o.maxDuration = Math.max(o.maxDuration, rounded(e.duration ?? 0));
      if (e.bytes) o.bytes = (o.bytes ?? 0) + e.bytes;
    }
    report.results[name] = {
      durationMs: rounded(b.t - a.t),
      presentedIntervals: intervals.length,
      fps: rounded((1000 * intervals.length) / intervals.reduce((x, y) => x + y, 0)),
      p95Ms: rounded(sorted[Math.ceil(sorted.length * 0.95) - 1]),
      maxMs: rounded(sorted.at(-1)),
      gapsOver50ms: intervals.filter(n => n > 50).length,
      gestures: b.strokes - a.strokes,
      ops,
    };
    if (name.startsWith('peinture')) assert.ok(b.strokes > a.strokes);
  }
  await writeFile(dir + '/' + stage + '-trace.json', JSON.stringify(raw));
  console.log(JSON.stringify(report.results));
} catch (error) {
  report.error = String(error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(dir + '/' + stage + '.json', JSON.stringify(report, null, 2));
  await browser.close();
}
