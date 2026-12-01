// Profil du studio réel : chargement, image au repos, rotation, peinture, étagère. Profil Chrome vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve(process.env.PERF_OUTPUT ?? 'output/perf-studio'),
  url = process.env.PERF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
const [width, height] = (process.argv[2] ?? '1440x900').split('x').map(Number);
await mkdir(out, { recursive: true });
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
const stats = values => {
  const s = [...values].sort((a, b) => a - b);
  const at = q => +(s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0).toFixed(1);
  return { n: s.length, median: at(0.5), p95: at(0.95), max: at(1) };
};
const report = { viewport: `${width}x${height}`, phases: {} };
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript(() => {
    window.__long = [];
    window.__frames = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.__long.push({ at: entry.startTime, ms: entry.duration });
    }).observe({ type: 'longtask', buffered: true });
    let last = 0;
    const tick = time => {
      if (last) window.__frames.push(time - last);
      last = time;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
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
  const cdp = await page.context().newCDPSession(page);
  const started = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('.backend-status')?.textContent?.includes('Web'), null, {
    timeout: 180000,
  });
  report.backendMs = Date.now() - started;
  await page.waitForFunction(() => document.querySelector('.product:not(:disabled)'), null, { timeout: 180000 });
  report.interactiveMs = Date.now() - started;
  await page.waitForTimeout(3000);
  report.loadedMiB = Object.fromEntries(
    Object.entries(bytes)
      .map(([k, v]) => [k, +(v / 2 ** 20).toFixed(1)])
      .sort((a, b) => b[1] - a[1]),
  );
  report.requests = requests;
  report.longTasksDuringLoad = stats((await page.evaluate(() => window.__long)).map(t => t.ms));
  report.longTasksDuringLoad.totalMs = Math.round(
    (await page.evaluate(() => window.__long)).reduce((s, t) => s + t.ms, 0),
  );
  const phase = async (name, action, profile = false) => {
    await page.evaluate(() => {
      window.__frames = [];
      window.__long = [];
    });
    if (profile) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
      await cdp.send('Profiler.start');
    }
    const t0 = Date.now();
    await action();
    const elapsed = Date.now() - t0;
    const frames = await page.evaluate(() => window.__frames),
      long = await page.evaluate(() => window.__long);
    const entry = (report.phases[name] = {
      seconds: +(elapsed / 1000).toFixed(1),
      frames: stats(frames),
      fps: +(frames.length / (elapsed / 1000)).toFixed(1),
      longTasks: long.length,
      longTaskMs: Math.round(long.reduce((s, t) => s + t.ms, 0)),
    });
    if (profile) {
      const { profile: p } = await cdp.send('Profiler.stop');
      const self = new Map(),
        byId = new Map(p.nodes.map(n => [n.id, n])),
        dt = p.timeDeltas;
      p.samples.forEach((id, i) => {
        const n = byId.get(id),
          f = n.callFrame,
          key = `${f.functionName || '(anonyme)'} ${f.url.split('/').slice(-1)[0]}:${f.lineNumber + 1}`;
        self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
      });
      const total = [...self.values()].reduce((a, b) => a + b, 0);
      entry.cpuSelfTop = [...self]
        .filter(([k]) => !k.startsWith('(idle)'))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 14)
        .map(([k, ms]) => `${ms.toFixed(0)} ms ${k}`);
      entry.cpuBusyShare = +(1 - (self.get('(idle) :0') ?? 0) / total).toFixed(2);
    }
  };
  await phase('repos', () => page.waitForTimeout(5000), true);
  const stage = await page.locator('.stage').boundingBox(),
    cx = stage.x + stage.width / 2,
    cy = stage.y + stage.height / 2;
  await phase(
    'rotation',
    async () => {
      await page.mouse.move(cx, cy);
      await page.mouse.down({ button: 'right' });
      for (let i = 0; i < 90; i++) await page.mouse.move(cx + Math.sin(i / 9) * 160, cy + Math.cos(i / 13) * 40);
      await page.mouse.up({ button: 'right' });
      await page.waitForTimeout(400);
    },
    true,
  );
  await page.getByRole('button', { name: /^Face$/ }).click();
  await page.waitForTimeout(800);
  await phase(
    'peinture',
    async () => {
      for (let s = 0; s < 3; s++) {
        await page.mouse.move(cx - 30, cy + 40 + s * 30);
        await page.mouse.down();
        for (let i = 0; i < 45; i++) await page.mouse.move(cx - 30 - i * 3.2, cy + 40 + s * 30 - i * 1.2);
        await page.mouse.up();
      }
      await page.waitForTimeout(400);
    },
    true,
  );
  report.memory = await page.evaluate(
    () =>
      performance.memory && {
        usedMiB: Math.round(performance.memory.usedJSHeapSize / 2 ** 20),
        totalMiB: Math.round(performance.memory.totalJSHeapSize / 2 ** 20),
      },
  );
  report.render = await page.evaluate(() => {
    const r = window.__makeupLab?.renderer?.info;
    return (
      r && {
        calls: r.render?.calls,
        triangles: r.render?.triangles,
        geometries: r.memory?.geometries,
        textures: r.memory?.textures,
      }
    );
  });
  if (width > 800)
    await phase(
      'etagere',
      async () => {
        await page.getByRole('button', { name: 'Parcourir l’étagère 3D' }).click();
        await page.locator('.shelf-cells.is-placed').waitFor({ timeout: 30000 });
        report.shelfOpenMs = null;
        await page.waitForTimeout(2500);
      },
      true,
    );
} finally {
  await writeFile(resolve(out, `${width}x${height}.json`), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
