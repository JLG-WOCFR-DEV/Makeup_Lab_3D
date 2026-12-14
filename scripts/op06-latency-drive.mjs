// Campagne OP-06 : mesure latence du premier geste, stabilité 1080p et fuites sur changements avatar/coiffure.
// Zéro capture d'écran du visage 3D et zéro lecture d'image : instrumentation DOM, Studio et CDP uniquement.
//
// Usage :
//   node scripts/op06-latency-drive.mjs --mode matrix --label baseline-matrix
//   node scripts/op06-latency-drive.mjs --mode 10min --seconds 600 --label baseline-10min
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { homedir, loadavg } from 'node:os';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 && index + 1 < process.argv.length ? process.argv[index + 1] : fallback;
};

const mode = arg('mode', 'matrix');
const seconds = Number(arg('seconds', mode === '10min' ? 600 : 10));
const label = arg('label', mode === '10min' ? 'baseline-10min' : 'baseline-matrix');
const url = process.env.PERF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
const width = 1920;
const height = 1080;
const dpr = 1;
const outDir = resolve(process.env.OP06_OUTPUT ?? 'output/op06-latency');
await mkdir(outDir, { recursive: true });

const catalog = JSON.parse(await readFile(resolve('packages/domain/catalog/makeup-catalog.v2.json'), 'utf8'));
const foundationEntry =
  catalog.entries.find(e => e.product.id === 'fond-teint-dore') ??
  catalog.entries.find(e => e.product.allowedRegions.includes('faceSkin'));
const foundationProduct = foundationEntry?.product ?? null;

const sorted = values => [...values].sort((a, b) => a - b);
const quantile = (s, p) => (s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null);
const round1 = v => (v == null || !Number.isFinite(v) ? null : +v.toFixed(1));
const dist = values => {
  const s = sorted(values.filter(v => Number.isFinite(v)));
  return s.length
    ? {
        n: s.length,
        median: round1(quantile(s, 0.5)),
        p95: round1(quantile(s, 0.95)),
        p99: round1(quantile(s, 0.99)),
        max: round1(s.at(-1)),
      }
    : null;
};
const frameSummary = intervals => {
  const valid = intervals.filter(v => Number.isFinite(v) && v > 0);
  const s = sorted(valid);
  if (!s.length) return null;
  const worst = s.slice(Math.floor(s.length * 0.99));
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const median = quantile(s, 0.5);
  return {
    n: s.length,
    meanMs: round1(mean),
    medianMs: round1(median),
    p95Ms: round1(quantile(s, 0.95)),
    p99Ms: round1(quantile(s, 0.99)),
    maxMs: round1(s.at(-1)),
    fpsMedian: median ? round1(1000 / median) : null,
    fpsMean: mean ? round1(1000 / mean) : null,
    onePercentLowFps: round1(1000 / (worst.reduce((a, b) => a + b, 0) / worst.length)),
    over33ms: s.filter(v => v > 33.4).length,
    over200ms: s.filter(v => v > 200).length,
  };
};

const sleep = ms => new Promise(done => setTimeout(done, ms));

function createCdpMouse(cdp) {
  const inflight = [];
  let lastX = 0;
  let lastY = 0;
  const queueMove = (x, y, button = 'none', buttons = 0) => {
    lastX = x;
    lastY = y;
    inflight.push(cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons }).catch(() => {}));
    if (inflight.length > 64) inflight.splice(0, 32);
  };
  return {
    async move(x, y, button = 'none', buttons = 0) {
      await Promise.all(inflight.splice(0));
      lastX = x;
      lastY = y;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons }).catch(() => {});
    },
    queueMove,
    async down(button = 'left', x = lastX, y = lastY) {
      await Promise.all(inflight.splice(0));
      lastX = x;
      lastY = y;
      const buttons = button === 'right' ? 2 : 1;
      await cdp
        .send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount: 1 })
        .catch(() => {});
    },
    async up(button = 'left', x = lastX, y = lastY) {
      await Promise.all(inflight.splice(0));
      lastX = x;
      lastY = y;
      await cdp
        .send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1 })
        .catch(() => {});
    },
  };
}

const CHROME_EXEC = `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const CHROME_ARGS = [
  '--enable-unsafe-webgpu',
  '--use-angle=metal',
  '--ignore-gpu-blocklist',
  '--enable-features=WebGPU',
  '--enable-precise-memory-info',
];

async function installInitScript(context) {
  await context.addInitScript(() => {
    const w = window;
    w.__q = {
      long: [],
      raf: [],
      frames: [],
      input: [],
      pointerEvents: [],
      workers: { created: 0, terminated: 0, active: 0 },
    };
    try {
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) w.__q.long.push({ at: e.startTime, ms: e.duration });
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      /* longtask indisponible */
    }
    let lastRaf = 0;
    const tick = time => {
      if (lastRaf) w.__q.raf.push({ at: time, dt: time - lastRaf });
      lastRaf = time;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const recordPointer = e => {
      const target = e.target instanceof Element ? e.target : null;
      const entry = {
        type: e.type,
        ts: e.timeStamp,
        handled: performance.now(),
        button: e.button,
        buttons: e.buttons,
        targetTag: target ? target.tagName.toLowerCase() : null,
        targetClass: target && typeof target.className === 'string' ? target.className : null,
      };
      w.__q.pointerEvents.push(entry);
      if (e.type === 'pointerdown' || (e.type === 'pointermove' && e.buttons & 1)) {
        w.__q.input.push(entry);
      }
    };
    addEventListener('pointerdown', recordPointer, true);
    addEventListener('pointermove', recordPointer, true);
    addEventListener('pointerup', recordPointer, true);

    const NativeWorker = window.Worker;
    if (typeof NativeWorker === 'function') {
      const liveWorkers = new WeakSet();
      const origTerminate = NativeWorker.prototype.terminate;
      NativeWorker.prototype.terminate = function (...args) {
        if (liveWorkers.has(this)) {
          liveWorkers.delete(this);
          w.__q.workers.terminated++;
          w.__q.workers.active = Math.max(0, w.__q.workers.created - w.__q.workers.terminated);
        }
        return origTerminate.apply(this, args);
      };
      window.Worker = new Proxy(NativeWorker, {
        construct(target, args, newTarget) {
          const worker = Reflect.construct(target, args, newTarget);
          liveWorkers.add(worker);
          w.__q.workers.created++;
          w.__q.workers.active = Math.max(0, w.__q.workers.created - w.__q.workers.terminated);
          return worker;
        },
      });
    }
  });
}

async function instrumentStudio(page) {
  return page.evaluate(() => {
    const studio = window.__makeupLab;
    const renderer = studio?.renderer;
    const info = renderer?.info;
    const device = renderer?.backend?.device;
    if (!studio || !info) return { instrumented: false, webgpuDevice: false };
    if (window.__q.instrumented) return { instrumented: true, webgpuDevice: !!device };
    const w = window;
    w.__q.frames = [];
    w.__q.instrumented = true;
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
        renderIdle: !!studio.snapshot.renderIdle,
        rendered: info.render.frameCalls > 0 || info.render.drawCalls > 0 || info.compute.frameCalls > 0,
        autoQuality: studio.snapshot.autoQuality,
        renderCostMs: studio.snapshot.renderCostMs,
        gpuDone: null,
      };
      w.__q.frames.push(entry);
      if (entry.rendered && device) {
        device.queue
          .onSubmittedWorkDone()
          .then(() => {
            entry.gpuDone = performance.now();
          })
          .catch(() => {});
      } else {
        entry.gpuDone = end;
      }
    };
    return { instrumented: true, webgpuDevice: !!device };
  });
}

async function flushQueues(page) {
  return page.evaluate(() => {
    const w = window;
    const data = {
      raf: w.__q.raf,
      long: w.__q.long,
      frames: w.__q.frames,
      input: w.__q.input,
      pointerEvents: w.__q.pointerEvents,
      workers: { ...w.__q.workers },
    };
    w.__q.raf = [];
    w.__q.long = [];
    w.__q.frames = [];
    w.__q.input = [];
    w.__q.pointerEvents = [];
    return data;
  });
}

function summarizeCollected(d, elapsed) {
  const frames = d.frames;
  const activeFrames = frames.filter(f => f.rendered && !f.renderIdle);
  const idleFrames = frames.filter(f => !f.rendered || f.renderIdle);
  const renderedGaps = [];
  for (let i = 1; i < activeFrames.length; i++) {
    renderedGaps.push(activeFrames[i].start - activeFrames[i - 1].start);
  }
  const activeRafGaps = [];
  if (activeFrames.length >= 2) {
    const firstActive = activeFrames[0].start;
    const lastActive = activeFrames[activeFrames.length - 1].start;
    for (const r of d.raf) {
      if (r.at >= firstActive && r.at <= lastActive) activeRafGaps.push(r.dt);
    }
  }
  const entry = {
    seconds: +elapsed.toFixed(2),
    frameInterval: frameSummary(d.raf.map(r => r.dt)),
    activeRafInterval: frameSummary(activeRafGaps),
    renderedInterval: frameSummary(renderedGaps),
    studioFrames: frames.length,
    renderedFrames: activeFrames.length,
    idleFrames: idleFrames.length,
    cpuFrameMs: dist(activeFrames.map(f => f.cpu)),
    submitToGpuDoneMs: dist(activeFrames.map(f => (f.gpuDone == null ? NaN : f.gpuDone - f.start - f.cpu))),
    drawCalls: dist(activeFrames.map(f => f.calls)),
    renderCalls: dist(activeFrames.map(f => f.passes)),
    computeCalls: dist(activeFrames.map(f => f.computes)),
    trianglesMillions: dist(activeFrames.map(f => f.triangles / 1e6)),
    longTasks: d.long.length,
    longTasksOver200ms: d.long.filter(t => t.ms > 200).length,
    longTaskMs: Math.round(d.long.reduce((s, t) => s + t.ms, 0)),
    longestTaskMs: round1(Math.max(0, ...d.long.map(t => t.ms))),
    workers: d.workers,
  };
  if (d.input.length) {
    let j = 0;
    const toFrame = [];
    const toGpu = [];
    for (const ev of d.input) {
      while (j < frames.length && (frames[j].start < ev.handled || !frames[j].rendered)) j++;
      if (j >= frames.length) break;
      toFrame.push(frames[j].start - ev.ts);
      if (frames[j].gpuDone != null) toGpu.push(frames[j].gpuDone - ev.ts);
    }
    const downEvents = d.input.filter(ev => ev.type === 'pointerdown');
    const downLatencies = [];
    for (const ev of downEvents) {
      const f = frames.find(fr => fr.start >= ev.handled && fr.rendered);
      if (f && f.gpuDone != null) downLatencies.push(f.gpuDone - ev.ts);
    }
    entry.input = {
      samples: d.input.length,
      pressCount: downEvents.length,
      firstFeedbackMs: dist(downLatencies),
      eventToFrameStartMs: dist(toFrame),
      eventToGpuDoneMs: dist(toGpu),
      handlerMs: dist(d.input.map(e => e.handled - e.ts)),
    };
  }
  return entry;
}

async function runPhase(page, name, action) {
  await flushQueues(page);
  const t0 = Date.now();
  await action();
  const elapsed = (Date.now() - t0) / 1000;
  await page.waitForTimeout(350);
  const d = await flushQueues(page);
  return { name, data: summarizeCollected(d, elapsed), raw: d };
}

async function getCanvasEnvironment(page) {
  return page.evaluate(() => {
    const s = window.__makeupLab;
    const canvas = s?.renderer?.domElement;
    const rect = canvas?.getBoundingClientRect();
    const m = s?.renderer?.info?.memory;
    const diag = s?.diagnostics?.();
    return {
      backend: s?.snapshot?.backend ?? null,
      paintingBackend: s?.snapshot?.paintingBackend ?? null,
      adapter: s?.snapshot?.adapter ?? null,
      three: diag?.three ?? null,
      graphics: s?.options?.graphics ?? null,
      dpr: s?.renderer?.getPixelRatio?.() ?? null,
      canvasCssWidth: rect ? Math.round(rect.width) : null,
      canvasCssHeight: rect ? Math.round(rect.height) : null,
      canvasInternalWidth: canvas?.width ?? null,
      canvasInternalHeight: canvas?.height ?? null,
      resolution: s?.snapshot?.resolution ?? null,
      geometries: m?.geometries ?? null,
      textures: m?.textures ?? null,
    };
  });
}

async function getMemoryState(page, cdp) {
  const heap = await cdp.send('Runtime.getHeapUsage');
  const appMem = await page.evaluate(() => {
    const m = window.__makeupLab?.renderer?.info?.memory;
    return {
      perfUsedMiB: performance.memory ? +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(2) : null,
      geometries: m?.geometries ?? null,
      textures: m?.textures ?? null,
      workers: window.__q?.workers ? { ...window.__q.workers } : null,
      strokes: window.__makeupLab?.exportLook().strokes.length ?? null,
      presses: window.__makeupLab?.snapshot?.presses ?? null,
    };
  });
  return {
    heapUsedMiB: +(heap.usedSize / 2 ** 20).toFixed(2),
    heapTotalMiB: +(heap.totalSize / 2 ** 20).toFixed(2),
    ...appMem,
  };
}

function summarizeHeapProfile(profile) {
  const byFile = new Map();
  let sampled = 0;
  const walk = (node, file) => {
    const f = node.callFrame?.url ? node.callFrame.url.split('?')[0].split('/').slice(-1)[0] : file;
    if (node.selfSize) {
      byFile.set(f || '(natif)', (byFile.get(f || '(natif)') ?? 0) + node.selfSize);
      sampled += node.selfSize;
    }
    for (const child of node.children ?? []) walk(child, f);
  };
  walk(profile.head, '');
  return {
    liveSampledMiB: +(sampled / 2 ** 20).toFixed(2),
    topLiveAllocatorsMiB: Object.fromEntries(
      [...byFile]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([k, v]) => [k, +(v / 2 ** 20).toFixed(2)]),
    ),
  };
}

async function measureB03ColdWarm(browser, pageErrors) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  await installInitScript(context);

  const measurePass = async (passName, disableCache) => {
    const page = await context.newPage();
    page.on('pageerror', err => pageErrors.push(`[B03:${passName}] ${String(err).slice(0, 300)}`));
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: disableCache });

    const bytesByExt = {};
    let requests = 0;
    page.on('response', async res => {
      requests++;
      try {
        const lenHeader = res.headers()['content-length'];
        const length = lenHeader ? Number(lenHeader) : (await res.body()).length;
        const ext = (
          res
            .url()
            .split('?')[0]
            .match(/\.([a-z0-9]+)$/i)?.[1] ?? 'other'
        ).toLowerCase();
        bytesByExt[ext] = (bytesByExt[ext] ?? 0) + length;
      } catch {
        /* ignoré si body fermé */
      }
    });

    const t0 = Date.now();
    await page.goto(url);
    await page.waitForFunction(() => window.__makeupLab?.snapshot?.ready === true, null, { timeout: 240000 });
    const firstFaceMs = Date.now() - t0;
    await page.waitForFunction(
      () => window.__makeupLab?.canMutate() && document.querySelector('.product:not(:disabled)'),
      null,
      { timeout: 240000 },
    );
    const interactiveMs = Date.now() - t0;
    const preEnv = await getCanvasEnvironment(page);
    await page.evaluate(() => {
      const s = window.__makeupLab;
      if (s && s.options.graphics !== 'high') s.setOptions({ ...s.options, graphics: 'high' });
    });
    await page.waitForTimeout(200);
    await instrumentStudio(page);

    const startupDiag = await page.evaluate(() => {
      const d = window.__makeupLab.diagnostics();
      const resEntries = performance.getEntriesByType('resource').map(e => ({
        name: e.name.split('/').slice(-1)[0].split('?')[0],
        initiatorType: e.initiatorType,
        durationMs: Math.round(e.duration),
        transferSize: e.transferSize,
        encodedBodySize: e.encodedBodySize,
        decodedBodySize: e.decodedBodySize,
      }));
      const topResources = [...resEntries].sort((a, b) => b.durationMs - a.durationMs).slice(0, 10);
      return {
        startupTimings: d.startupTimings,
        layerAllocBefore: d.layerAllocations,
        loadLong: window.__q.long,
        resourceCount: resEntries.length,
        topSlowResources: topResources,
      };
    });

    const cheekPt = await page.evaluate(() => {
      const s = window.__makeupLab;
      const pt = s.screenPoint({ u: 0.74, v: 0.47 }, 'skin') ?? s.screenPoint({ u: 0.28, v: 0.48 }, 'skin');
      if (pt) return pt;
      const box = document.querySelector('.stage')?.getBoundingClientRect();
      return box ? { x: box.left + box.width * 0.46, y: box.top + box.height * 0.52 } : { x: 900, y: 540 };
    });

    await flushQueues(page);
    await page.mouse.move(cheekPt.x, cheekPt.y);
    await page.waitForTimeout(60);
    const beforeStrokeCount = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(cheekPt.x + i * 5, cheekPt.y + i * 2);
      await sleep(10);
    }
    await page.mouse.up();
    await page.waitForFunction(n => window.__makeupLab.exportLook().strokes.length > n, beforeStrokeCount, {
      timeout: 30000,
    });
    const strokeAckMs = Date.now() - t0;
    await page.waitForTimeout(350);
    const d = await flushQueues(page);
    const strokeSummary = summarizeCollected(d, 0.5);
    const postDiag = await page.evaluate(() => {
      const d = window.__makeupLab.diagnostics();
      return {
        layerAllocAfter: d.layerAllocations,
        strokesAfter: d.strokes,
        pressesAfter: d.presses,
      };
    });

    const totalMiB = +(Object.values(bytesByExt).reduce((a, b) => a + b, 0) / 2 ** 20).toFixed(2);
    const MiB = Object.fromEntries(
      Object.entries(bytesByExt)
        .map(([k, v]) => [k, +(v / 2 ** 20).toFixed(2)])
        .sort((a, b) => b[1] - a[1]),
    );

    const out = {
      cacheDisabled: disableCache,
      env: preEnv,
      firstFaceMs,
      interactiveMs,
      totalToFirstStrokeMs: strokeAckMs,
      startupTimings: startupDiag.startupTimings,
      network: { requests, totalMiB, MiB, topSlowResources: startupDiag.topSlowResources },
      loadLongTasks: startupDiag.loadLong.length,
      loadLongTaskMs: Math.round(startupDiag.loadLong.reduce((s, t) => s + t.ms, 0)),
      loadLongestTaskMs: round1(Math.max(0, ...startupDiag.loadLong.map(t => t.ms))),
      layerAllocBefore: startupDiag.layerAllocBefore,
      layerAllocAfter: postDiag.layerAllocAfter,
      firstStroke: {
        strokesAfter: postDiag.strokesAfter,
        pressesAfter: postDiag.pressesAfter,
        firstFeedbackMs: strokeSummary.input?.firstFeedbackMs ?? null,
        eventToGpuDoneMs: strokeSummary.input?.eventToGpuDoneMs ?? null,
        eventToFrameStartMs: strokeSummary.input?.eventToFrameStartMs ?? null,
      },
    };
    await page.close();
    return out;
  };

  const cold = await measurePass('cold', true);
  const warm = await measurePass('warm', false);
  await context.close();
  return { cold, warm };
}

async function measureB04StartupPress(browser, pageErrors) {
  const runCase = async (caseName, changeContextDuringLoad) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
    await installInitScript(context);
    const page = await context.newPage();
    page.on('pageerror', err => pageErrors.push(`[B04:${caseName}] ${String(err).slice(0, 300)}`));
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => {
        const s = window.__makeupLab;
        return !!s?.snapshot?.ready && (!!s.snapshot.completingStartup || !!s.snapshot.preparingShaders);
      },
      null,
      { polling: 15, timeout: 120000 },
    );

    const beforePress = await page.evaluate(() => {
      const s = window.__makeupLab;
      const stage = document.querySelector('.stage')?.getBoundingClientRect();
      const canvas = s.renderer?.domElement;
      const pt = s.screenPoint({ u: 0.74, v: 0.47 }, 'skin');
      return {
        snapshotReady: s.snapshot.ready,
        completingStartup: s.snapshot.completingStartup,
        preparingShaders: s.snapshot.preparingShaders,
        canMutate: s.canMutate(),
        canvasVisibility: canvas ? canvas.style.visibility || getComputedStyle(canvas).visibility : null,
        toolBefore: s.options.tool,
        productBefore: s.options.productId,
        targetPoint:
          pt ??
          (stage ? { x: stage.left + stage.width * 0.46, y: stage.top + stage.height * 0.52 } : { x: 900, y: 540 }),
      };
    });

    await flushQueues(page);
    await page.mouse.move(beforePress.targetPoint.x, beforePress.targetPoint.y);
    await page.mouse.down();
    for (let i = 1; i <= 3; i++) {
      await page.mouse.move(beforePress.targetPoint.x + i * 4, beforePress.targetPoint.y + i * 2);
      await sleep(10);
    }

    if (changeContextDuringLoad) {
      await page.evaluate(() => {
        const s = window.__makeupLab;
        if (s) s.setOptions({ ...s.options, tool: 'orbit' });
      });
    }

    await page.mouse.up();
    await page.waitForFunction(
      () => window.__makeupLab?.canMutate() && document.querySelector('.product:not(:disabled)'),
      null,
      { timeout: 120000 },
    );
    await page.waitForTimeout(450);

    const after = await page.evaluate(() => {
      const s = window.__makeupLab;
      const look = s.exportLook();
      const events = window.__q.pointerEvents.map(e => ({
        type: e.type,
        targetTag: e.targetTag,
        targetClass: e.targetClass,
      }));
      return {
        canMutateAfter: s.canMutate(),
        toolAfter: s.options.tool,
        strokesAfter: look.strokes.length,
        pressesAfter: s.snapshot.presses,
        regionAfter: s.snapshot.region,
        hoverAfter: s.snapshot.hover,
        pointerTargets: events,
      };
    });

    await context.close();
    return { beforePress, after };
  };

  return {
    unchangedContext: await runCase('unchanged', false),
    contextChangedDuringLoad: await runCase('changed', true),
  };
}

async function measureMatrixAnd1950(browser, pageErrors) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  await installInitScript(context);
  const page = await context.newPage();
  page.on('pageerror', err => pageErrors.push(`[Matrix] ${String(err).slice(0, 300)}`));
  const cdp = await context.newCDPSession(page);

  await page.goto(url);
  await page.waitForFunction(
    () => window.__makeupLab?.canMutate() && document.querySelector('.product:not(:disabled)'),
    null,
    { timeout: 240000 },
  );
  await page.evaluate(() => {
    const s = window.__makeupLab;
    s.setOptions({ ...s.options, graphics: 'high' });
  });
  await page.waitForTimeout(3000);
  await instrumentStudio(page);

  const environment = await getCanvasEnvironment(page);
  const stage = await page.locator('.stage').boundingBox();
  const cx = stage.x + stage.width / 2;
  const cy = stage.y + stage.height / 2;

  const mouse = createCdpMouse(cdp);
  const until = async (ms, step) => {
    const end = Date.now() + ms;
    let i = 0;
    while (Date.now() < end) await step(i++);
  };

  const phases = {};

  // 1. Repos animé (8 s)
  phases.repos_anime = (await runPhase(page, 'repos_anime', () => page.waitForTimeout(8000))).data;

  // 2. Repos calme (couper hairMotion, jewelryMotion, faceMotion puis observer renderIdle sur 8 s)
  const calmSettleStart = Date.now();
  const savedMotion = await page.evaluate(() => {
    const s = window.__makeupLab;
    const prev = {
      hairMotion: s.options.hairMotion,
      jewelryMotion: s.options.jewelryMotion,
      faceMotion: structuredClone(s.options.faceMotion),
    };
    s.setOptions({
      ...s.options,
      hairMotion: false,
      jewelryMotion: false,
      faceMotion: {
        ...(s.options.faceMotion ?? { intensity: 1, eyeSteps: true, lipFinish: true, eyes: 'auto' }),
        enabled: false,
      },
    });
    return prev;
  });
  let settleToIdleMs = null;
  try {
    await page.waitForFunction(() => window.__makeupLab?.snapshot?.renderIdle === true, null, {
      polling: 50,
      timeout: 7000,
    });
    settleToIdleMs = Date.now() - calmSettleStart;
  } catch {
    settleToIdleMs = null;
  }
  phases.repos_calme = (await runPhase(page, 'repos_calme', () => page.waitForTimeout(8000))).data;
  phases.repos_calme.settleToIdleMs = settleToIdleMs;
  phases.repos_calme.snapshotRenderIdle = await page.evaluate(() => window.__makeupLab.snapshot.renderIdle);
  await page.evaluate(prev => {
    const s = window.__makeupLab;
    s.setOptions({ ...s.options, ...prev });
  }, savedMotion);
  await page.waitForTimeout(400);

  // 3. Rotation (10 s)
  phases.rotation = (
    await runPhase(page, 'rotation', async () => {
      await mouse.move(cx, cy);
      await mouse.down('right');
      await until(10000, async i => {
        mouse.queueMove(cx + Math.sin(i / 25) * 180, cy + Math.cos(i / 37) * 50, 'right', 2);
        await sleep(8);
      });
      await mouse.up('right');
    })
  ).data;
  await page.evaluate(() => window.__makeupLab.view('front'));
  await page.waitForTimeout(500);

  // 4. Traits courts blush (10 gestes)
  await page.evaluate(() => {
    const s = window.__makeupLab;
    const blush = s.getProducts().find(p => p.id.includes('blush')) ?? s.getProducts()[0];
    s.setOptions({
      ...s.options,
      tool: 'deposit',
      productId: blush.id,
      brushUnlimited: true,
      radius: 0.045,
      view: 'material',
    });
  });
  await page.waitForTimeout(200);
  const shortBefore = await page.evaluate(() => {
    const s = window.__makeupLab;
    const pts = [];
    for (let k = 0; k < 5; k++) {
      const pt = s.screenPoint({ u: 0.72 + (k % 3) * 0.015, v: 0.44 + k * 0.01 }, 'skin');
      if (pt) pts.push(pt);
    }
    return {
      strokes: s.exportLook().strokes.length,
      presses: s.snapshot.presses,
      pts: pts.length ? pts : [{ x: cx - 50, y: cy + 25 }],
    };
  });
  phases.trait_court = (
    await runPhase(page, 'trait_court', async () => {
      for (let s = 0; s < 10; s++) {
        const origin = shortBefore.pts[s % shortBefore.pts.length];
        await mouse.move(origin.x, origin.y);
        await page.waitForTimeout(20);
        await mouse.down('left');
        for (let i = 1; i <= 4; i++) {
          mouse.queueMove(origin.x + i * 4, origin.y + i * 2, 'left', 1);
          await sleep(8);
        }
        await mouse.up('left');
        await page.waitForTimeout(250);
      }
    })
  ).data;
  const shortAfter = await page.evaluate(() => ({
    strokes: window.__makeupLab.exportLook().strokes.length,
    presses: window.__makeupLab.snapshot.presses,
  }));
  phases.trait_court.strokesDelta = shortAfter.strokes - shortBefore.strokes;
  phases.trait_court.pressesDelta = shortAfter.presses - shortBefore.presses;
  await page.waitForFunction(() => window.__makeupLab?.diagnostics().gpuInspectionPending === false, null, {
    timeout: 3000,
  });
  phases.trait_court.calmInspection = await page.evaluate(() => {
    const d = window.__makeupLab.diagnostics();
    return {
      gpuInspectionPending: d.gpuInspectionPending,
      mass: d.mass,
      pigment: d.materialTotals?.pigment ?? 0,
      revisionSynced: d.paintRevision === d.inspectedPaintRevision,
    };
  });

  // 5. Long trait fond de teint avec auto-recharges REDIP + test E01 Undo
  if (foundationProduct) {
    await page.evaluate(async prod => {
      const s = window.__makeupLab;
      if (!s.exportLook().products.some(p => p.id === prod.id)) {
        await s.addProduct(prod);
      }
      s.setOptions({
        ...s.options,
        tool: 'deposit',
        productId: prod.id,
        brushUnlimited: true,
        brushLoad: 0.65,
        radius: 0.06,
      });
    }, foundationProduct);
    await page.waitForTimeout(300);
  }
  const longBefore = await page.evaluate(() => {
    const s = window.__makeupLab;
    const d = s.diagnostics();
    const uvs = [
      { u: 0.74, v: 0.47 },
      { u: 0.66, v: 0.36 },
      { u: 0.5, v: 0.25 },
      { u: 0.34, v: 0.36 },
      { u: 0.26, v: 0.47 },
      { u: 0.5, v: 0.72 },
    ];
    const pts = uvs.map(uv => s.screenPoint(uv, 'skin')).filter(Boolean);
    return {
      strokes: d.strokes,
      presses: d.presses,
      redipCount: d.redipCount,
      pts:
        pts.length >= 2
          ? pts
          : [
              { x: cx - 50, y: cy + 20 },
              { x: cx + 50, y: cy + 20 },
              { x: cx, y: cy - 60 },
            ],
    };
  });
  phases.long_fond_de_teint_redips = (
    await runPhase(page, 'long_fond_de_teint_redips', async () => {
      const pts = longBefore.pts;
      await mouse.move(pts[0].x, pts[0].y);
      await page.waitForTimeout(30);
      await mouse.down('left');
      let idx = 0;
      await until(4000, async i => {
        const a = pts[idx % pts.length];
        const b = pts[(idx + 1) % pts.length];
        const step = i % 25;
        const t = step / 25;
        mouse.queueMove(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 'left', 1);
        if (step === 24) idx++;
        await sleep(8);
      });
      await mouse.up('left');
    })
  ).data;
  const longAfter = await page.evaluate(async () => {
    const s = window.__makeupLab;
    const d1 = s.diagnostics();
    const strokes1 = s.exportLook().strokes.length;
    const t0 = performance.now();
    await s.undo();
    const undoMs = +(performance.now() - t0).toFixed(1);
    const d2 = s.diagnostics();
    const strokes2 = s.exportLook().strokes.length;
    return {
      strokesDelta: strokes1,
      pressesDelta: d1.presses,
      redipCountAfter: d1.redipCount,
      undoAfterRedipMs: undoMs,
      strokesAfterUndo: strokes2,
      snapshotStrokesAfterUndo: d2.strokes,
      pressesAfterUndo: d2.presses,
      replayAfterRedipUndo: d2.replay.last,
    };
  });
  phases.long_fond_de_teint_redips.strokesDelta = longAfter.strokesDelta - longBefore.strokes;
  phases.long_fond_de_teint_redips.pressesDelta = longAfter.pressesDelta - longBefore.presses;
  phases.long_fond_de_teint_redips.redipDelta = longAfter.redipCountAfter - longBefore.redipCount;
  phases.long_fond_de_teint_redips.undoAfterRedipMs = longAfter.undoAfterRedipMs;
  phases.long_fond_de_teint_redips.undoRemovedAllRedips =
    longAfter.strokesAfterUndo === longBefore.strokes && longAfter.snapshotStrokesAfterUndo === longBefore.strokes;
  phases.long_fond_de_teint_redips.replayAfterRedipUndo = longAfter.replayAfterRedipUndo;

  // 6. Estompe (10 s)
  await page.evaluate(() => {
    const s = window.__makeupLab;
    const blush = s.getProducts().find(p => p.id.includes('blush')) ?? s.getProducts()[0];
    s.setOptions({ ...s.options, tool: 'smudge', productId: blush.id, radius: 0.045 });
  });
  await page.waitForTimeout(200);
  const smudgeCenter = await page.evaluate(
    () => window.__makeupLab.screenPoint({ u: 0.74, v: 0.47 }, 'skin') ?? { x: cx - 50, y: cy + 20 },
  );
  phases.estompe = (
    await runPhase(page, 'estompe', async () => {
      await mouse.move(smudgeCenter.x, smudgeCenter.y);
      await page.waitForTimeout(20);
      await mouse.down('left');
      await until(10000, async i => {
        const t = i / 30;
        mouse.queueMove(smudgeCenter.x + Math.sin(t) * 28, smudgeCenter.y + Math.cos(t * 1.7) * 14, 'left', 1);
        await sleep(8);
      });
      await mouse.up('left');
    })
  ).data;

  // 7. Annulation / Rétablissement (5 traits puis 3 undo + 3 redo)
  await page.evaluate(() => {
    const s = window.__makeupLab;
    const blush = s.getProducts().find(p => p.id.includes('blush')) ?? s.getProducts()[0];
    s.setOptions({ ...s.options, tool: 'deposit', productId: blush.id, radius: 0.04 });
  });
  for (let k = 0; k < 5; k++) {
    await mouse.move(smudgeCenter.x - 10 + k * 4, smudgeCenter.y);
    await mouse.down('left');
    await mouse.move(smudgeCenter.x + k * 4, smudgeCenter.y + 8, 'left', 1);
    await mouse.up('left');
    await page.waitForTimeout(120);
  }
  await flushQueues(page);
  const undoRedoRes = await page.evaluate(async () => {
    const s = window.__makeupLab;
    const undoTimesMs = [];
    const redoTimesMs = [];
    const replays = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      await s.undo();
      undoTimesMs.push(+(performance.now() - t0).toFixed(1));
      replays.push({ op: 'undo', ...s.diagnostics().replay.last });
    }
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      await s.redo();
      redoTimesMs.push(+(performance.now() - t0).toFixed(1));
      replays.push({ op: 'redo', ...s.diagnostics().replay.last });
    }
    return { undoTimesMs, redoTimesMs, replays };
  });
  await page.waitForTimeout(300);
  const undoLong = await flushQueues(page);
  phases.annulation = {
    ...undoRedoRes,
    longTasks: undoLong.long.length,
    longTasksOver200ms: undoLong.long.filter(t => t.ms > 200).length,
    longestTaskMs: round1(Math.max(0, ...undoLong.long.map(t => t.ms))),
  };

  // 8. Étude proche de 2 000 gestes (1 950 -> trait -> undo -> limite 2 000)
  await page.evaluate(() => {
    const s = window.__makeupLab;
    s.clear();
    const blush = s.getProducts().find(p => p.id.includes('blush')) ?? s.getProducts()[0];
    s.setOptions({ ...s.options, tool: 'deposit', productId: blush.id, brushUnlimited: true, radius: 0.03 });
  });
  await page.waitForTimeout(200);
  await mouse.move(smudgeCenter.x, smudgeCenter.y);
  await mouse.down('left');
  await mouse.move(smudgeCenter.x + 6, smudgeCenter.y + 4, 'left', 1);
  await mouse.up('left');
  await page.waitForFunction(() => window.__makeupLab.exportLook().strokes.length >= 1, null, { timeout: 15000 });

  const load1950Info = await page.evaluate(async () => {
    const s = window.__makeupLab;
    const base = s.exportLook();
    const tmpl = structuredClone(base.strokes.at(-1));
    const tick = 'simulation' in base ? base.simulation.tick : 0;
    tmpl.samples = tmpl.samples.slice(0, 2).map((sample, idx) => ({
      ...sample,
      tMs: idx * 8,
      ...(sample.simulationTick !== undefined ? { simulationTick: tick } : {}),
    }));
    const near1950 = structuredClone(base);
    while (near1950.strokes.length < 1950) {
      const clone = structuredClone(tmpl);
      clone.id = crypto.randomUUID();
      near1950.strokes.push(clone);
    }
    const t0 = performance.now();
    await s.load(near1950);
    return {
      load1950Ms: +(performance.now() - t0).toFixed(1),
      strokesLoaded: s.exportLook().strokes.length,
      replayLoad1950: s.diagnostics().replay.last,
      criticalBannerVisible: !!document.querySelector('.stroke-budget-banner[data-level="critical"]'),
    };
  });
  await page.waitForSelector('.stroke-budget-banner[data-level="critical"]', { timeout: 2000 }).catch(() => null);
  load1950Info.criticalBannerVisible = await page.evaluate(
    () => !!document.querySelector('.stroke-budget-banner[data-level="critical"]'),
  );

  await flushQueues(page);
  const paint1950Phase = (
    await runPhase(page, 'proche_2000_peinture', async () => {
      await mouse.move(smudgeCenter.x, smudgeCenter.y);
      await page.waitForTimeout(20);
      await mouse.down('left');
      for (let i = 1; i <= 4; i++) {
        mouse.queueMove(smudgeCenter.x + i * 4, smudgeCenter.y + i * 2, 'left', 1);
        await sleep(8);
      }
      await mouse.up('left');
    })
  ).data;

  await flushQueues(page);
  const undo1951Info = await page.evaluate(async () => {
    const s = window.__makeupLab;
    const strokesBeforeUndo = s.exportLook().strokes.length;
    const t0 = performance.now();
    await s.undo();
    const undoAt1951Ms = +(performance.now() - t0).toFixed(1);
    const d = s.diagnostics();
    return {
      strokesBeforeUndo,
      undoAt1951Ms,
      strokesAfterUndo: d.strokes,
      replayUndo1951: d.replay,
    };
  });
  await page.waitForTimeout(300);
  const undo1951Long = await flushQueues(page);

  // Vérification de la limite 2 000 (E02 baseline)
  await page.evaluate(async () => {
    const s = window.__makeupLab;
    const base = s.exportLook();
    const tmpl = structuredClone(base.strokes.at(-1));
    const tick = 'simulation' in base ? base.simulation.tick : 0;
    tmpl.samples = tmpl.samples.slice(0, 2).map((sample, idx) => ({
      ...sample,
      tMs: idx * 8,
      ...(sample.simulationTick !== undefined ? { simulationTick: tick } : {}),
    }));
    const near1998 = structuredClone(base);
    while (near1998.strokes.length < 1998) {
      const clone = structuredClone(tmpl);
      clone.id = crypto.randomUUID();
      near1998.strokes.push(clone);
    }
    await s.load(near1998);
  });
  for (let k = 0; k < 4; k++) {
    await mouse.move(smudgeCenter.x + k * 3, smudgeCenter.y);
    await mouse.down('left');
    await mouse.move(smudgeCenter.x + k * 3 + 5, smudgeCenter.y + 4, 'left', 1);
    await mouse.up('left');
    await page.waitForTimeout(80);
  }
  const limit2000Info = await page.evaluate(() => {
    const s = window.__makeupLab;
    const d = s.diagnostics();
    const banner = document.querySelector('.stroke-budget-banner');
    const buttons = banner ? [...banner.querySelectorAll('button')].map(b => b.textContent?.trim()) : [];
    return {
      strokesAfterAttempts: d.strokes,
      pressesAfterAttempts: d.presses,
      snapshotRegion: d.region,
      statusBarNotice: document.querySelector('.statusbar p[role="status"]')?.textContent?.trim() ?? null,
      budgetBannerLevel: banner?.getAttribute('data-level') ?? null,
      budgetBannerButtons: buttons,
    };
  });

  phases.proche_2000_gestes = {
    ...load1950Info,
    paintAt1950: {
      firstFeedbackMs: paint1950Phase.input?.firstFeedbackMs ?? null,
      eventToGpuDoneMs: paint1950Phase.input?.eventToGpuDoneMs ?? null,
      longTasks: paint1950Phase.longTasks,
      longTasksOver200ms: paint1950Phase.longTasksOver200ms,
    },
    undoAt1951: {
      ...undo1951Info,
      longTasks: undo1951Long.long.length,
      longTasksOver200ms: undo1951Long.long.filter(t => t.ms > 200).length,
    },
    limit2000: limit2000Info,
  };

  await context.close();
  return { environment, phases };
}

async function measureB06LeakAudit(browser, pageErrors) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  await installInitScript(context);
  const page = await context.newPage();
  page.on('pageerror', err => pageErrors.push(`[B06] ${String(err).slice(0, 300)}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 256 * 1024 });

  await page.goto(url);
  await page.waitForFunction(
    () => window.__makeupLab?.canMutate() && !window.__makeupLab?.snapshot?.hairLoading,
    null,
    { timeout: 240000 },
  );
  await page.evaluate(async () => {
    const s = window.__makeupLab;
    await s.surface?.scalpPending;
    await s.surface?.hairVolumePending;
  });
  await page.waitForTimeout(500);

  await cdp.send('HeapProfiler.collectGarbage');
  await page.waitForTimeout(500);
  const baseline = await getMemoryState(page, cdp);

  const hairSequence = [
    'waves',
    'long-straight',
    'pixie',
    'bun',
    'ponytail',
    'bob-curly',
    'none',
    'bob',
    'long-bangs',
    'coils',
    'side-fringe',
    'bob',
  ];
  const faceSequence = ['ada', 'vivian', 'aoi', 'zuri', 'lani', 'aera', 'asha', 'makeup-neutral'];
  const steps = [...hairSequence.map(id => ({ kind: 'hair', id })), ...faceSequence.map(id => ({ kind: 'face', id }))];

  const checkpoints = [{ step: 0, kind: 'init', id: 'baseline', ...baseline }];
  const failures = [];

  for (let i = 0; i < steps.length; i++) {
    const stepNum = i + 1;
    const item = steps[i];
    const t0 = Date.now();
    try {
      if (item.kind === 'hair') {
        await page.evaluate(hairStyle => {
          const s = window.__makeupLab;
          s.setOptions({ ...s.options, hairStyle });
        }, item.id);
        await page.waitForFunction(
          () => {
            const s = window.__makeupLab;
            return s?.canMutate() && !s.snapshot.hairLoading;
          },
          null,
          { timeout: 45000 },
        );
      } else {
        const err = await page.evaluate(face => window.__makeupLab.switchAvatar('metahuman', face), item.id);
        if (err) failures.push({ step: stepNum, ...item, error: err });
        await page.waitForFunction(
          () => {
            const s = window.__makeupLab;
            return s?.canMutate() && !s.snapshot.hairLoading;
          },
          null,
          { timeout: 45000 },
        );
      }
      await page.evaluate(async () => {
        const s = window.__makeupLab;
        await s.surface?.scalpPending;
        await s.surface?.hairVolumePending;
      });
      await page.waitForTimeout(150);
    } catch (error) {
      failures.push({ step: stepNum, ...item, error: String(error).slice(0, 200) });
    }
    if (stepNum % 5 === 0) {
      await cdp.send('HeapProfiler.collectGarbage');
      await page.waitForTimeout(500);
      const mem = await getMemoryState(page, cdp);
      checkpoints.push({
        step: stepNum,
        kind: item.kind,
        id: item.id,
        elapsedMs: Date.now() - t0,
        ...mem,
        deltaFrom0: {
          heapUsedMiB: +(mem.heapUsedMiB - baseline.heapUsedMiB).toFixed(2),
          geometries: mem.geometries - baseline.geometries,
          textures: mem.textures - baseline.textures,
          workersActive: (mem.workers?.active ?? 0) - (baseline.workers?.active ?? 0),
        },
      });
    }
  }

  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const heapSampling = summarizeHeapProfile(profile);
  await context.close();
  return { baseline, checkpoints, failures, heapSampling };
}

async function measureB07AutoGraphics(browser, pageErrors) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  await installInitScript(context);
  const page = await context.newPage();
  page.on('pageerror', err => pageErrors.push(`[B07] ${String(err).slice(0, 300)}`));
  const cdp = await context.newCDPSession(page);

  await page.goto(url);
  await page.waitForFunction(
    () => window.__makeupLab?.canMutate() && document.querySelector('.product:not(:disabled)'),
    null,
    { timeout: 240000 },
  );
  await instrumentStudio(page);

  await page.evaluate(() => {
    const s = window.__makeupLab;
    s.setOptions({ ...s.options, graphics: 'auto', tool: 'deposit' });
  });
  await page.waitForTimeout(1000);

  const cheekPt = await page.evaluate(
    () => window.__makeupLab.screenPoint({ u: 0.74, v: 0.47 }, 'skin') ?? { x: 880, y: 560 },
  );
  await flushQueues(page);
  const beforeAutoQuality = await page.evaluate(() => window.__makeupLab.snapshot.autoQuality);

  const mouse = createCdpMouse(cdp);
  await mouse.move(cheekPt.x, cheekPt.y);
  await mouse.down('left');
  const strokeEnd = Date.now() + 3000;
  let k = 0;
  while (Date.now() < strokeEnd) {
    const t = k++ / 20;
    mouse.queueMove(cheekPt.x + Math.sin(t) * 28, cheekPt.y + Math.cos(t * 1.5) * 14, 'left', 1);
    await sleep(8);
  }
  const strokeFrames = await flushQueues(page);
  await mouse.up('left');
  await page.waitForTimeout(200);
  await flushQueues(page);

  const strokeTransitions = [];
  let prevQ = beforeAutoQuality;
  for (const f of strokeFrames.frames) {
    if (f.autoQuality !== prevQ) {
      strokeTransitions.push({
        tMs: Math.round(f.start),
        from: prevQ,
        to: f.autoQuality,
        costMs: round1(f.renderCostMs),
      });
      prevQ = f.autoQuality;
    }
  }

  // 15 s d'orbite (5 s) + repos (10 s) en observant les changements de cran Auto
  const restTimeline = [];
  const startRest = Date.now();
  await mouse.move(960, 540);
  await mouse.down('right');
  for (let i = 0; i < 60; i++) {
    await mouse.move(960 + Math.sin(i / 8) * 120, 540, 'right', 2);
    await sleep(80);
  }
  await mouse.up('right');
  while (Date.now() - startRest < 15000) {
    const cur = await page.evaluate(() => ({
      q: window.__makeupLab.snapshot.autoQuality,
      cost: window.__makeupLab.snapshot.renderCostMs,
    }));
    if (cur.q !== prevQ) {
      restTimeline.push({ tMs: Date.now() - startRest, from: prevQ, to: cur.q, costMs: round1(cur.cost) });
      prevQ = cur.q;
    }
    await sleep(150);
  }

  await context.close();
  return {
    initialAutoQuality: beforeAutoQuality,
    changesDuringStroke: strokeTransitions.length,
    strokeTransitions,
    restTransitions15s: restTimeline,
    finalAutoQuality: prevQ,
  };
}

async function measure10MinSustained(browser, pageErrors) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  await installInitScript(context);
  const page = await context.newPage();
  page.on('pageerror', err => pageErrors.push(`[10min] ${String(err).slice(0, 300)}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 256 * 1024 });

  await page.goto(url);
  await page.waitForFunction(
    () => window.__makeupLab?.canMutate() && document.querySelector('.product:not(:disabled)'),
    null,
    { timeout: 240000 },
  );
  await page.evaluate(async prod => {
    const s = window.__makeupLab;
    if (s.options.graphics !== 'high') s.setOptions({ ...s.options, graphics: 'high' });
    if (prod && !s.exportLook().products.some(p => p.id === prod.id)) {
      await s.addProduct(prod);
    }
  }, foundationProduct);
  await page.waitForTimeout(5000);
  await instrumentStudio(page);

  const environment = await getCanvasEnvironment(page);
  const stage = await page.locator('.stage').boundingBox();
  const cx = stage.x + stage.width / 2;
  const cy = stage.y + stage.height / 2;
  const mouse = createCdpMouse(cdp);
  const until = async (ms, step) => {
    const end = Date.now() + ms;
    let i = 0;
    while (Date.now() < end) await step(i++);
  };

  const cycles = Math.max(1, Math.round(seconds / 60));
  const blockMs = Math.max(1000, Math.round((seconds * 1000) / (cycles * 6)));
  const minutes = [];
  const allActiveGaps = [];
  const allActiveRafGaps = [];
  const allFirstFeedback = [];
  const allEventToGpu = [];
  let totalRenderedFrames = 0;
  let totalIdleFrames = 0;
  let totalLongOver200 = 0;
  let totalStallMaxMs = 0;

  for (let m = 1; m <= cycles; m++) {
    await flushQueues(page);
    const activePhaseGaps = [];
    const activePhaseRafGaps = [];
    const activeFeedback = [];
    let minStallsOver200 = 0;
    const collectActive = r => {
      totalRenderedFrames += r.data.renderedFrames;
      totalIdleFrames += r.data.idleFrames;
      minStallsOver200 += r.data.longTasksOver200ms;
      totalStallMaxMs = Math.max(totalStallMaxMs, r.data.longestTaskMs ?? 0);
      for (let i = 1; i < r.raw.frames.length; i++) {
        const a = r.raw.frames[i - 1],
          b = r.raw.frames[i];
        if (a.rendered && b.rendered) activePhaseGaps.push(b.start - a.start);
      }
      const active = r.raw.frames.filter(f => f.rendered && !f.renderIdle);
      if (active.length >= 2) {
        const firstActive = active[0].start;
        const lastActive = active[active.length - 1].start;
        for (const raf of r.raw.raf) {
          if (raf.at >= firstActive && raf.at <= lastActive) activePhaseRafGaps.push(raf.dt);
        }
      }
    };

    // Sous-bloc 1 : repos sans interaction
    await page.waitForTimeout(blockMs);

    // Sous-bloc 2 : rotation orbitale
    await runPhase(page, 'rot', async () => {
      await mouse.move(cx, cy);
      await mouse.down('right');
      await until(blockMs, async i => {
        mouse.queueMove(cx + Math.sin(i / 25) * 160, cy + Math.cos(i / 37) * 45, 'right', 2);
        await sleep(8);
      });
      await mouse.up('right');
    }).then(collectActive);
    await page.evaluate(() => window.__makeupLab.view('front'));
    await page.waitForTimeout(120);

    // Sous-bloc 3 : traits courts blush
    await page.evaluate(() => {
      const s = window.__makeupLab;
      const blush = s.getProducts().find(p => p.id.includes('blush')) ?? s.getProducts()[0];
      s.setOptions({ ...s.options, tool: 'deposit', productId: blush.id, brushUnlimited: true, radius: 0.045 });
    });
    const cheek = await page.evaluate(
      () => window.__makeupLab.screenPoint({ u: 0.74, v: 0.47 }, 'skin') ?? { x: cx - 50, y: cy + 20 },
    );
    await runPhase(page, 'short', async () => {
      const end = Date.now() + blockMs;
      let k = 0;
      while (Date.now() < end) {
        await mouse.move(cheek.x - 10, cheek.y + (k % 3) * 8);
        await mouse.down('left');
        for (let i = 1; i <= 4; i++) {
          mouse.queueMove(cheek.x - 10 + i * 5, cheek.y + (k % 3) * 8, 'left', 1);
          await sleep(8);
        }
        await mouse.up('left');
        k++;
        await page.waitForTimeout(220);
      }
    }).then(r => {
      collectActive(r);
      if (r.data.input?.firstFeedbackMs) {
        for (const ev of r.raw.input.filter(e => e.type === 'pointerdown')) {
          const fr = r.raw.frames.find(f => f.start >= ev.handled && f.rendered);
          if (fr?.gpuDone != null) activeFeedback.push(fr.gpuDone - ev.ts);
        }
      }
      for (const ev of r.raw.input) {
        const fr = r.raw.frames.find(f => f.start >= ev.handled && f.rendered);
        if (fr?.gpuDone != null) allEventToGpu.push(fr.gpuDone - ev.ts);
      }
    });

    const pressesBeforeLong = await page.evaluate(() => window.__makeupLab.snapshot.presses);

    // Sous-bloc 4 : long fond de teint avec auto-recharges
    if (foundationProduct) {
      await page.evaluate(id => {
        const s = window.__makeupLab;
        s.setOptions({
          ...s.options,
          tool: 'deposit',
          productId: id,
          brushUnlimited: true,
          brushLoad: 0.65,
          radius: 0.06,
        });
      }, foundationProduct.id);
    }
    await runPhase(page, 'long', async () => {
      await mouse.move(cheek.x, cheek.y);
      await mouse.down('left');
      await until(blockMs, async i => {
        const t = i / 30;
        mouse.queueMove(cx - Math.sin(t) * 80, cy + Math.cos(t * 1.4) * 50, 'left', 1);
        await sleep(8);
      });
      await mouse.up('left');
    }).then(collectActive);

    // Sous-bloc 5 : estompe
    await page.evaluate(() => {
      const s = window.__makeupLab;
      const blush = s.getProducts().find(p => p.id.includes('blush')) ?? s.getProducts()[0];
      s.setOptions({ ...s.options, tool: 'smudge', productId: blush.id, radius: 0.045 });
    });
    await runPhase(page, 'smudge', async () => {
      await mouse.move(cheek.x, cheek.y);
      await mouse.down('left');
      await until(blockMs, async i => {
        const t = i / 25;
        mouse.queueMove(cheek.x + Math.sin(t) * 24, cheek.y + Math.cos(t * 1.6) * 14, 'left', 1);
        await sleep(8);
      });
      await mouse.up('left');
    }).then(collectActive);

    // Sous-bloc 6 : annulation (annule le smudge et le long fond de teint pour garder l'étude bornée) + repos
    const tUndo0 = Date.now();
    const undoMs = await page.evaluate(async targetPresses => {
      const s = window.__makeupLab;
      const t0 = performance.now();
      while (s.snapshot.presses > targetPresses && s.snapshot.canUndo) {
        await s.undo();
      }
      return +(performance.now() - t0).toFixed(1);
    }, pressesBeforeLong);
    const undoElapsed = Date.now() - tUndo0;
    if (blockMs - undoElapsed > 200) await page.waitForTimeout(blockMs - undoElapsed);

    allActiveGaps.push(...activePhaseGaps);
    allActiveRafGaps.push(...activePhaseRafGaps);
    allFirstFeedback.push(...activeFeedback);
    totalLongOver200 += minStallsOver200;

    const minFrameSummary = frameSummary(activePhaseGaps);
    const minRafSummary = frameSummary(activePhaseRafGaps);
    const minFeedbackSummary = dist(activeFeedback);
    const mem = await getMemoryState(page, cdp);
    minutes.push({
      minute: m,
      ...mem,
      undoTwoStepsMs: undoMs,
      fpsMedianActive: minFrameSummary?.fpsMedian ?? null,
      onePercentLowActive: minFrameSummary?.onePercentLowFps ?? null,
      rafFpsMedianActive: minRafSummary?.fpsMedian ?? null,
      rafOnePercentLowActive: minRafSummary?.onePercentLowFps ?? null,
      firstFeedbackP95Ms: minFeedbackSummary?.p95 ?? null,
      stallsOver200ms: minStallsOver200,
    });
  }

  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const activeSummary = frameSummary(allActiveGaps);
  await context.close();
  return {
    environment,
    secondsRequested: seconds,
    cycles,
    minutes,
    aggregate: {
      activeFrameInterval: activeSummary,
      activeRafInterval: frameSummary(allActiveRafGaps),
      renderedFrames: totalRenderedFrames,
      idleFrames: totalIdleFrames,
      firstFeedbackMs: dist(allFirstFeedback),
      eventToGpuDoneMs: dist(allEventToGpu),
      stallsOver200ms: totalLongOver200,
      longestTaskMs: round1(totalStallMaxMs),
      heapDeltaMiB: minutes.length >= 2 ? +(minutes.at(-1).heapUsedMiB - minutes[0].heapUsedMiB).toFixed(2) : 0,
      heapSampling: summarizeHeapProfile(profile),
    },
  };
}

const pageErrors = [];
const loadAverageStart = loadavg().map(v => +v.toFixed(2));
const report = {
  op: 'OP-06',
  mode,
  label,
  url,
  viewport: `${width}x${height}`,
  deviceScaleFactor: dpr,
  startedAt: new Date().toISOString(),
  loadAverageStart,
  calmMachineStart: loadAverageStart[0] <= 4,
  indirectIndicators: {
    frameInterval:
      'Intervalles requestAnimationFrame (total) vs renderedInterval (frames actives non-renderIdle uniquement).',
    firstFeedbackMs:
      'Proxy instrumenté pointerdown.timeStamp -> GPUDevice.queue.onSubmittedWorkDone() de la première frame rendue (hors latence compositeur/écran ~+1 frame).',
    eventToGpuDoneMs:
      'Proxy instrumenté pointerEvent.timeStamp -> GPUDevice.queue.onSubmittedWorkDone() sur tous les échantillons.',
    rendererMemory: 'renderer.info.memory (geometries, textures).',
    heap: 'CDP Runtime.getHeapUsage + performance.memory.usedJSHeapSize + HeapProfiler.startSampling.',
    workers: 'Proxy sur window.Worker et Worker.prototype.terminate comptant { created, terminated, active }.',
  },
  pageErrors,
};

const browser = await chromium.launch({
  headless: true,
  executablePath: CHROME_EXEC,
  args: CHROME_ARGS,
});

try {
  report.browserVersion = browser.version();
  if (mode === 'matrix') {
    report.b03ColdWarm = await measureB03ColdWarm(browser, pageErrors);
    report.b04StartupPress = await measureB04StartupPress(browser, pageErrors);
    report.matrix = await measureMatrixAnd1950(browser, pageErrors);
    report.b06LeakAudit = await measureB06LeakAudit(browser, pageErrors);
    report.b07AutoGraphics = await measureB07AutoGraphics(browser, pageErrors);
  } else if (mode === '10min') {
    report.sustained1080p = await measure10MinSustained(browser, pageErrors);
  } else {
    throw new Error(`Mode inconnu : ${mode}`);
  }
} finally {
  report.finishedAt = new Date().toISOString();
  report.loadAverageEnd = loadavg().map(v => +v.toFixed(2));
  const outPath = resolve(outDir, `${label}.json`);
  await writeFile(outPath, JSON.stringify(report, null, 2));
  await browser.close();
}

console.log(
  JSON.stringify(
    { ok: pageErrors.length === 0, mode, label, outPath: resolve(outDir, `${label}.json`), pageErrors },
    null,
    2,
  ),
);
