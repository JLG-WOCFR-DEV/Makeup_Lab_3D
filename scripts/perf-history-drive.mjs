// Annuler / rétablir sur un exemple riche : durée jusqu'au retour de la main, écart entre images, voile, et empreinte des
// champs à chaque pas, comparée au rejeu complet (cache désactivé). Profil vierge. Usage : EXAMPLE=… node … nom=url …
// EXPECT=1 : échoue si une empreinte diffère du rejeu complet de la même variante.
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const example = process.env.EXAMPLE ?? 'soft-glam';
let failed = false;
for (const arg of process.argv.slice(2)) {
  const i = arg.indexOf('='),
    name = arg.slice(0, i),
    url = arg.slice(i + 1);
  const browser = await chromium.launch({
    headless: true,
    executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
  });
  try {
    const page = await (
        await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 })
      ).newPage(),
      errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    await page.goto(`${url}?example=${example}&step=makeup`);
    await page.waitForFunction(
      () =>
        window.__makeupLab?.snapshot?.interactive &&
        !window.__makeupLab.arriving &&
        window.__makeupLab.exportLook().strokes.length > 10,
      null,
      { timeout: 120000 },
    );
    await page.waitForTimeout(4000);
    const r = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        wait = ms => new Promise(r => setTimeout(r, ms));
      const calm = async () => {
        for (let i = 0; i < 400 && (!lab.canMutate() || lab.snapshot.preparingShaders); i++) await wait(10);
      };
      const hash = async () => {
        const c = await lab.gpu.checkpoint(lab.look),
          h = async a =>
            Array.from(
              new Uint8Array(
                await crypto.subtle.digest('SHA-256', new Uint8Array(a.buffer, a.byteOffset, a.byteLength)),
              ),
            )
              .slice(0, 5)
              .map(v => v.toString(16).padStart(2, '0'))
              .join('');
        return [await h(c.scalar), await h(c.material), c.brush ? await h(c.brush.values) : ''].join('-');
      };
      const opened = { entries: lab.replayCache.size, mb: +(lab.replayCache.bytes / 2 ** 20).toFixed(1) };
      const step = async action => {
        await calm();
        let gap = 0,
          last = performance.now(),
          on = true,
          veil = false;
        const watch = t => {
          gap = Math.max(gap, t - last);
          last = t;
          veil ||= lab.snapshot.preparingShaders;
          if (on) requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
        const t0 = performance.now();
        await lab[action]();
        const ms = performance.now() - t0;
        await wait(60);
        await calm();
        const free = performance.now() - t0;
        on = false;
        return {
          action,
          ms: Math.round(ms),
          free: Math.round(free),
          gap: Math.round(gap),
          veil,
          n: lab.look.strokes.length,
          from: lab.lastReplay.fromBoundary,
          cap: lab.lastReplay.captured,
          hash: await hash(),
        };
      };
      const plan = [...Array(10).fill('undo'), ...Array(4).fill('redo')],
        cached = [],
        full = [];
      for (const a of plan) cached.push(await step(a));
      for (let i = 0; i < 6; i++) cached.push(await step('redo'));
      const end = {
        entries: lab.replayCache.size,
        mb: +(lab.replayCache.bytes / 2 ** 20).toFixed(1),
        errors: lab.replayCaptureErrors,
      };
      lab.configureReplay({ cacheBytes: 0 });
      for (const a of plan) full.push(await step(a));
      return { opened, end, cached, full, error: lab.snapshot.error };
    });
    const bad = r.full.filter((s, i) => s.hash !== r.cached[i].hash || s.n !== r.cached[i].n).length;
    if (bad) failed = true;
    const show = l =>
      l
        .map(s => `${s.action[0]}${s.n}:${s.ms}/${s.free}ms g${s.gap}${s.veil ? ' voile' : ''} f${s.from} c${s.cap}`)
        .join(' | ');
    console.log(
      name,
      example,
      'charge',
      loadavg()[0].toFixed(1),
      JSON.stringify({ opened: r.opened, end: r.end, error: r.error, errors, differents: bad }),
    );
    console.log(' cache', show(r.cached));
    console.log(' complet', show(r.full.slice(0, 3)));
  } catch (e) {
    failed = true;
    console.log('échec', name, String(e).slice(0, 600));
  } finally {
    await browser.close();
  }
}
process.exitCode = failed ? 1 : 0;
