// Qualification de performance du studio réel (lot P0 du plan du 10 novembre 2026).
// Chrome for Testing sans écran, profil vierge, une seule page WebGPU à la fois, aucun Enregistrer.
// Séquence prolongée : chargement, préchauffage, repos, rotation, peinture continue.
// Mesures : temps d'image (rAF), 1 % low, temps CPU de Studio.frame(), fin du travail GPU de chaque image
// (queue.onSubmittedWorkDone), latence pointeur → GPU terminé pendant la peinture, appels de dessin par image,
// mémoire (tas, échantillonnage des allocations vivantes par fichier source, ressources three).
//
// Usage : node scripts/perf-qualification-drive.mjs <largeur>x<hauteur>[@densité] [--seconds 20] [--label r1]
// Environnement : PERF_URL (défaut http://127.0.0.1:5250/), PERF_OUTPUT (défaut output/perf-qualification/runs).
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const [size, dprText] = (process.argv[2] ?? '1920x1080').split('@');
const [width, height] = size.split('x').map(Number),
  dpr = Number(dprText ?? 1);
const seconds = Number(arg('seconds', 20)),
  label = arg('label', 'run');
const url = process.env.PERF_URL ?? 'http://127.0.0.1:5250/?step=makeup';
const out = resolve(process.env.PERF_OUTPUT ?? 'output/perf-qualification/runs');
await mkdir(out, { recursive: true });

const sorted = values => [...values].sort((a, b) => a - b);
const q = (s, p) => (s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null);
const r1 = v => (v == null ? null : +v.toFixed(1));
const frameSummary = intervals => {
  const s = sorted(intervals);
  if (!s.length) return null;
  const worst = s.slice(Math.floor(s.length * 0.99)),
    mean = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    n: s.length,
    meanMs: r1(mean),
    medianMs: r1(q(s, 0.5)),
    p95Ms: r1(q(s, 0.95)),
    p99Ms: r1(q(s, 0.99)),
    maxMs: r1(s.at(-1)),
    fpsMedian: r1(1000 / q(s, 0.5)),
    fpsMean: r1(1000 / mean),
    onePercentLowFps: r1(1000 / (worst.reduce((a, b) => a + b, 0) / worst.length)),
    over33ms: s.filter(v => v > 33.4).length,
  };
};
const dist = values => {
  const s = sorted(values.filter(v => Number.isFinite(v)));
  return s.length
    ? { n: s.length, median: r1(q(s, 0.5)), p95: r1(q(s, 0.95)), p99: r1(q(s, 0.99)), max: r1(s.at(-1)) }
    : null;
};

const report = {
  label,
  viewport: `${width}x${height}`,
  deviceScaleFactor: dpr,
  url,
  seconds,
  startedAt: new Date().toISOString(),
  loadAverageStart: loadavg().map(v => +v.toFixed(1)),
  phases: {},
};
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    '--enable-features=WebGPU',
    '--enable-precise-memory-info',
  ],
});
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  page.on('pageerror', error => {
    (report.pageErrors ??= []).push(String(error).slice(0, 300));
  });
  await page.addInitScript(() => {
    const w = window;
    w.__q = { long: [], raf: [], input: [] };
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) w.__q.long.push({ at: e.startTime, ms: e.duration });
    }).observe({ type: 'longtask', buffered: true });
    let last = 0;
    const tick = time => {
      if (last) w.__q.raf.push(time - last);
      last = time;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // Échantillons de geste : horodatage de l'événement et instant où le studio le reçoit (capture, avant le canevas).
    const record = e => {
      if (e.buttons & 1) w.__q.input.push({ ts: e.timeStamp, handled: performance.now() });
    };
    addEventListener('pointermove', record, true);
    addEventListener('pointerdown', record, true);
  });
  const bytes = {};
  let requests = 0;
  page.on('response', async response => {
    requests++;
    try {
      const length = Number(response.headers()['content-length'] ?? (await response.body()).length);
      const type = (
        response
          .url()
          .split('?')[0]
          .match(/\.([a-z0-9]+)$/i)?.[1] ?? 'autre'
      ).toLowerCase();
      bytes[type] = (bytes[type] ?? 0) + length;
    } catch {
      /* corps indisponible */
    }
  });
  const cdp = await context.newCDPSession(page);
  // Échantillonnage des allocations : à l'arrêt, le profil ne garde que les objets encore vivants.
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 256 * 1024 });
  const started = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('.backend-status')?.textContent?.includes('Web'), null, {
    timeout: 240000,
  });
  report.backend = await page.evaluate(() => document.querySelector('.backend-status')?.textContent?.trim());
  report.backendMs = Date.now() - started;
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      document.querySelector('.product:not(:disabled)'),
    null,
    { timeout: 240000 },
  );
  report.interactiveMs = Date.now() - started;
  report.three = await page.evaluate(() => window.__makeupLab?.diagnostics?.().three ?? null).catch(() => null);
  const loadLong = await page.evaluate(() => window.__q.long);
  report.load = {
    requests,
    MiB: Object.fromEntries(
      Object.entries(bytes)
        .map(([k, v]) => [k, +(v / 2 ** 20).toFixed(1)])
        .sort((a, b) => b[1] - a[1]),
    ),
    totalMiB: +(Object.values(bytes).reduce((a, b) => a + b, 0) / 2 ** 20).toFixed(1),
    longTasks: loadLong.length,
    longTaskMs: Math.round(loadLong.reduce((s, t) => s + t.ms, 0)),
    longestTaskMs: Math.round(Math.max(0, ...loadLong.map(t => t.ms))),
  };

  // Instrumentation de Studio.frame() : la boucle d'animation appelle `this.frame(time)`, donc une surcharge
  // d'instance suffit. Rien n'est modifié dans le rendu ; info.autoReset est coupé pour cumuler toutes les passes.
  report.instrumented = await page.evaluate(() => {
    const studio = window.__makeupLab,
      renderer = studio?.renderer,
      info = renderer?.info,
      device = renderer?.backend?.device;
    if (!studio || !info) return false;
    const w = window;
    w.__q.frames = [];
    info.autoReset = false;
    const original = studio.frame.bind(studio);
    studio.frame = time => {
      info.reset();
      const start = performance.now();
      original(time);
      const end = performance.now();
      const entry = {
        start,
        cpu: end - start,
        calls: info.render.drawCalls,
        passes: info.render.frameCalls,
        computes: info.compute.frameCalls,
        triangles: info.render.triangles,
        gpuDone: null,
      };
      w.__q.frames.push(entry);
      device?.queue.onSubmittedWorkDone().then(() => {
        entry.gpuDone = performance.now();
      });
    };
    return { webgpuDevice: !!device };
  });
  const collect = () =>
    page.evaluate(() => {
      const w = window,
        d = { raf: w.__q.raf, long: w.__q.long, frames: w.__q.frames, input: w.__q.input };
      w.__q.raf = [];
      w.__q.long = [];
      w.__q.frames = [];
      w.__q.input = [];
      return d;
    });
  const phase = async (name, action) => {
    await collect();
    const t0 = Date.now();
    await action();
    const elapsed = (Date.now() - t0) / 1000;
    await page.waitForTimeout(300); // laisse arriver les derniers onSubmittedWorkDone
    const d = await collect(),
      frames = d.frames;
    const entry = (report.phases[name] = {
      seconds: +elapsed.toFixed(1),
      frameInterval: frameSummary(d.raf),
      studioFrames: frames.length,
      cpuFrameMs: dist(frames.map(f => f.cpu)),
      submitToGpuDoneMs: dist(frames.map(f => (f.gpuDone == null ? NaN : f.gpuDone - f.start - f.cpu))),
      drawCalls: dist(frames.map(f => f.calls)),
      renderCalls: dist(frames.map(f => f.passes)),
      computeCalls: dist(frames.map(f => f.computes)),
      trianglesMillions: dist(frames.map(f => f.triangles / 1e6)),
      longTasks: d.long.length,
      longTaskMs: Math.round(d.long.reduce((s, t) => s + t.ms, 0)),
    });
    if (d.input.length) {
      // Pour chaque échantillon : première image commencée après sa réception, puis fin de son travail GPU.
      // N'inclut pas la composition de Chrome ni l'affichage (environ une image de plus).
      let j = 0;
      const toFrame = [],
        toGpu = [];
      for (const e of d.input) {
        while (j < frames.length && frames[j].start < e.handled) j++;
        if (j >= frames.length) break;
        toFrame.push(frames[j].start - e.ts);
        if (frames[j].gpuDone != null) toGpu.push(frames[j].gpuDone - e.ts);
      }
      entry.input = {
        samples: d.input.length,
        eventToFrameStartMs: dist(toFrame),
        eventToGpuDoneMs: dist(toGpu),
        handlerMs: dist(d.input.map(e => e.handled - e.ts)),
      };
    }
    return entry;
  };
  const stage = await page.locator('.stage').boundingBox(),
    cx = stage.x + stage.width / 2,
    cy = stage.y + stage.height / 2;
  // Mouvements envoyés sans attendre l'aller-retour CDP : sous charge, un `await page.mouse.move` par échantillon
  // plafonnait à une dizaine d'événements par seconde. Le cadencement reste celui d'une souris (environ 8 ms).
  const sleep = ms => new Promise(done => setTimeout(done, ms)),
    inflight = [];
  const move = (x, y, button, buttons) => {
    inflight.push(cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons }).catch(() => {}));
    if (inflight.length > 64) inflight.splice(0, 32);
  };
  const until = async (ms, step) => {
    const end = Date.now() + ms;
    let i = 0;
    while (Date.now() < end) await step(i++);
  };
  await phase('prechauffage', () => page.waitForTimeout(5000));
  await phase('repos', () => page.waitForTimeout(seconds * 1000));
  await phase('rotation', async () => {
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'right' });
    await until(seconds * 1000, async i => {
      move(cx + Math.sin(i / 25) * 180, cy + Math.cos(i / 37) * 50, 'right', 2);
      await sleep(8);
    });
    await Promise.all(inflight.splice(0));
    await page.mouse.up({ button: 'right' });
  });
  await page.getByRole('button', { name: /^Face$/ }).click();
  await page.waitForTimeout(1500);
  report.strokesBefore = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  await phase('peinture', async () => {
    // Gestes de 1,5 s sur la joue gauche, environ 100 échantillons par seconde, comme une souris courante.
    await until(seconds * 1000, async s => {
      const y = cy + 30 + (s % 4) * 18;
      await page.mouse.move(cx - 40, y);
      await page.mouse.down();
      const end = Date.now() + 1500;
      let i = 0;
      while (Date.now() < end) {
        const t = i++ / 40;
        move(cx - 40 - Math.abs(Math.sin(t)) * 90, y + Math.sin(t * 2.3) * 14, 'left', 1);
        await sleep(8);
      }
      await Promise.all(inflight.splice(0));
      await page.mouse.up();
      await page.waitForTimeout(120);
    });
  });
  report.strokesAfter = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  // Mémoire en fin de séquence.
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const byFile = new Map();
  let sampled = 0;
  const walk = (node, file) => {
    const f = node.callFrame.url ? node.callFrame.url.split('?')[0].split('/').slice(-1)[0] : file;
    if (node.selfSize) {
      byFile.set(f || '(natif)', (byFile.get(f || '(natif)') ?? 0) + node.selfSize);
      sampled += node.selfSize;
    }
    for (const child of node.children) walk(child, f);
  };
  walk(profile.head, '');
  const heap = await cdp.send('Runtime.getHeapUsage');
  report.memory = {
    heapUsedMiB: Math.round(heap.usedSize / 2 ** 20),
    performanceMemoryMiB: await page.evaluate(
      () => performance.memory && Math.round(performance.memory.usedJSHeapSize / 2 ** 20),
    ),
    heapTotalMiB: Math.round(heap.totalSize / 2 ** 20),
    liveSampledMiB: Math.round(sampled / 2 ** 20),
    liveByAllocatingFileMiB: Object.fromEntries(
      [...byFile]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 18)
        .map(([k, v]) => [k, +(v / 2 ** 20).toFixed(1)]),
    ),
    three: await page.evaluate(() => {
      const m = window.__makeupLab.renderer.info.memory;
      return {
        geometries: m.geometries,
        textures: m.textures,
        ...(m.total != null ? { totalMiB: Math.round(m.total / 2 ** 20) } : {}),
      };
    }),
  };
} finally {
  report.loadAverageEnd = loadavg().map(v => +v.toFixed(1));
  await writeFile(resolve(out, `${label}-${width}x${height}@${dpr}.json`), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
