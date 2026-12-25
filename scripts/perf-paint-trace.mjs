// Trace fine de la peinture sur un visage maquillé : chaque image sautée est datée par rapport à l'appui en cours et
// rapprochée des appels WebGPU (pipelines, tampons, relectures), des dispatchs et des gestes clos au même moment.
// Usage : node scripts/perf-paint-trace.mjs <url>
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const page = await (
    await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  ).newPage();
  await page.addInitScript(() => {
    const log = (window.__log = []);
    const wrap = (proto, name) => {
      const f = proto?.[name];
      if (f)
        proto[name] = function (...a) {
          log.push([performance.now(), name, a[0]?.size ?? a[2] ?? '']);
          return f.apply(this, a);
        };
    };
    for (const n of [
      'createComputePipeline',
      'createComputePipelineAsync',
      'createRenderPipeline',
      'createRenderPipelineAsync',
      'createShaderModule',
      'createBuffer',
      'createTexture',
    ])
      wrap(globalThis.GPUDevice?.prototype, n);
    wrap(globalThis.GPUBuffer?.prototype, 'mapAsync');
    wrap(globalThis.GPUComputePassEncoder?.prototype, 'dispatchWorkgroups');
    new PerformanceObserver(l => {
      for (const e of l.getEntries()) log.push([e.startTime, 'long', Math.round(e.duration)]);
    }).observe({ type: 'longtask' });
    addEventListener('pointerdown', e => log.push([e.timeStamp, 'DOWN']), true);
    addEventListener('pointerup', e => log.push([e.timeStamp, 'UP']), true);
    window.__raf = [];
    const t = () => {
      window.__raf.push(performance.now());
      requestAnimationFrame(t);
    };
    requestAnimationFrame(t);
  });
  await page.goto(process.argv[2]);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      window.__makeupLab.exportLook().strokes.length > 10,
    null,
    { timeout: 240000 },
  );
  await page.waitForTimeout(6000);
  await page.getByRole('button', { name: /^Face$/ }).click();
  await page.waitForTimeout(2000);
  const cdp = await page.context().newCDPSession(page),
    stage = await page.locator('.stage').boundingBox(),
    cx = stage.x + stage.width / 2,
    cy = stage.y + stage.height / 2;
  await page.evaluate(() => {
    const lab = window.__makeupLab,
      log = window.__log;
    log.length = 0;
    window.__raf.length = 0;
    const dev = lab.renderer.backend.device,
      fr = lab.frame.bind(lab);
    lab.frame = t => {
      const a = performance.now();
      fr(t);
      const b = performance.now();
      if (b - a > 6) log.push([a, 'frameCPU', +(b - a).toFixed(1)]);
      const at = b;
      dev.queue.onSubmittedWorkDone().then(() => {
        const d = performance.now() - at;
        if (d > 25) log.push([at, 'gpu', Math.round(d)]);
      });
    };
    let n = lab.look.strokes.length;
    for (const m of ['finishStroke', 'swapPaintEngine', 'refresh', 'beginStroke', 'inspect', 'emit'])
      if (typeof lab[m] === 'function') {
        const f = lab[m].bind(lab);
        lab[m] = (...a) => {
          const s = performance.now(),
            r = f(...a),
            d = performance.now() - s;
          if (d > 1 || m === 'finishStroke') log.push([s, m, +d.toFixed(1)]);
          return r;
        };
      }
  });
  const move = (x, y) =>
    cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }).catch(() => {});
  for (let s = 0; s < 6; s++) {
    const y = cy + 30 + (s % 4) * 18;
    await page.mouse.move(cx - 40, y);
    await page.mouse.down();
    const end = Date.now() + 1500;
    let i = 0;
    while (Date.now() < end) {
      const t = i++ / 40;
      move(cx - 40 - Math.abs(Math.sin(t)) * 90, y + Math.sin(t * 2.3) * 14);
      await new Promise(r => setTimeout(r, 8));
    }
    await page.mouse.up();
    await page.waitForTimeout(+(process.env.GAP ?? 150));
  }
  const { log, raf, product } = await page.evaluate(() => ({
    log: window.__log,
    raf: window.__raf,
    product: window.__makeupLab.options.productId,
  }));
  console.log(
    'charge',
    loadavg()[0].toFixed(1),
    'produit',
    product,
    'dispatchs',
    log.filter(e => e[1] === 'dispatchWorkgroups').length,
    'mapAsync',
    log.filter(e => e[1] === 'mapAsync').length,
  );
  const events = log.filter(e => e[1] !== 'dispatchWorkgroups').sort((a, b) => a[0] - b[0]);
  const t0 = raf[0];
  const marks = events.map(e => [e[0], e.slice(1).join(' ')]);
  for (let i = 1; i < raf.length; i++)
    if (raf[i] - raf[i - 1] > 24)
      marks.push([
        raf[i - 1],
        `*** SAUT ${Math.round(raf[i] - raf[i - 1])} ms, dispatchs ${log.filter(e => e[1] === 'dispatchWorkgroups' && e[0] >= raf[i - 1] - 17 && e[0] < raf[i]).length}`,
      ]);
  let out = marks.sort((a, b) => a[0] - b[0]).map(m => `${Math.round(m[0] - t0)} ${m[1]}`);
  if (process.env.SHORT) out = out.filter(l => /SAUT|long|UP/.test(l));
  console.log(out.slice(0, 1200).join('\n'));
} finally {
  await browser.close();
}
