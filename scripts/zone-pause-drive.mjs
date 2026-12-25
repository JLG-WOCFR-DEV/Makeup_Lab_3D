// Pause à chaque nouvelle zone : ajoute des calques au hasard dans le vrai studio et relève les trous d'affichage, les tâches longues et la durée du remplacement du moteur. Profil vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200));
  });
  await page.goto(url);
  await page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
    null,
    { timeout: 180000 },
  );
  await page.waitForTimeout(4000);
  await page.evaluate(() => {
    const s = window.__makeupLab,
      log = (window.__log = []),
      t0 = performance.now(),
      mark = (name, extra) => log.push({ t: +(performance.now() - t0).toFixed(0), name, ...extra });
    const wrap = (obj, key, label) => {
      const original = obj[key];
      obj[key] = function (...args) {
        const a = performance.now();
        let r;
        try {
          r = original.apply(this, args);
        } finally {
          if (!(r instanceof Promise)) mark(label, { ms: +(performance.now() - a).toFixed(1) });
        }
        if (r instanceof Promise) {
          mark(label + ':début');
          return r.finally(() => mark(label + ':fin', { ms: +(performance.now() - a).toFixed(0) }));
        }
        return r;
      };
    };
    wrap(s, 'swapPaintEngine', 'swap');
    wrap(s, 'connectPaintMaterial', 'connect');
    wrap(s, 'prepareShaders', 'prepare');
    const frame = s.frame;
    let n = 0;
    s.frame = function (...a) {
      const b = performance.now();
      const r = frame.apply(this, a);
      const ms = performance.now() - b;
      if (ms > 30) mark('frame lente', { ms: +ms.toFixed(0) });
      return r;
    };
    let last = 0;
    const tick = time => {
      if (last && time - last > 50) mark('trou rAF', { ms: +(time - last).toFixed(0) });
      last = time;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new PerformanceObserver(list => {
      for (const e of list.getEntries())
        mark('tâche longue', { ms: +e.duration.toFixed(0), at: +e.startTime.toFixed(0) });
    }).observe({ type: 'longtask' });
  });
  const box = await page.locator('.stage canvas').first().boundingBox(),
    cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(cx - 60 - i, cy + 40);
    await page.waitForTimeout(30);
  }
  await page
    .waitForFunction(() => window.__log.some(e => e.name === 'swap:fin'), null, { timeout: 60000 })
    .catch(() => {});
  await page.waitForTimeout(3000);
  const rows = [];
  for (let k = 0; k < 10; k++) {
    const row = await page.evaluate(async () => {
      const s = window.__makeupLab,
        look = s.look;
      let target = null;
      const free = look.products.flatMap(product =>
        product.allowedRegions
          .filter(z => !look.layers.some(l => l.productId === product.id && l.region === z))
          .map(zone => ({ product, zone })),
      );
      target = free[Math.floor(Math.random() * free.length)] ?? null;
      if (!target) return null;
      const from = window.__log.length,
        a = performance.now();
      await s.extendStudy(target.product, [target.zone]);
      const swap = performance.now() - a;
      await new Promise(r => setTimeout(r, 2500));
      const after = window.__log.slice(from);
      const sum = name => Math.round(after.filter(e => e.name === name).reduce((x, e) => x + e.ms, 0));
      return {
        layers: s.look.layers.length,
        zone: target.zone,
        swapMs: Math.round(swap),
        trous: sum('trou rAF'),
        longues: sum('tâche longue'),
        frameLente: sum('frame lente'),
        cells: s.gpu.layout.count,
        detail:
          s.look.layers.length % 4 === 0 ? after.map(e => `${e.t}:${e.name}:${e.ms ?? ''}`).join(' | ') : undefined,
      };
    });
    if (!row) break;
    rows.push(row);
  }
  console.log(rows.map(r => JSON.stringify(r)).join('\n'));
  console.log(
    JSON.stringify(
      { layers: await page.evaluate(() => window.__makeupLab.exportLook().layers.length), errors },
      null,
      0,
    ).replace(/\},/g, '},\n'),
  );
} finally {
  await browser.close();
}
