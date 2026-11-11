// render-quality-v1 : temps d'image des trois niveaux dans le studio réel, sans écran (Chrome for Testing, profil vierge).
// Aucun accès à l'étude enregistrée : rien n'est peint ni enregistré. Chaque mesure est faite deux fois, seule la seconde compte.
// QUALITY_URL=http://127.0.0.1:3020/ node scripts/render-quality-drive.mjs 1920x1080@1 1440x900@2
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const url = process.env.QUALITY_URL ?? 'http://127.0.0.1:3020/', out = resolve(process.env.QUALITY_OUTPUT ?? 'output/render-quality');
const cuts = (process.env.QUALITY_CUTS ?? 'bob,long-glam-waves').split(',');
const viewports = (process.argv.slice(2).length ? process.argv.slice(2) : ['1920x1080@1', '1440x900@2']).map(text => {
  const [size, scale] = text.split('@'), [width, height] = size.split('x').map(Number); return { width, height, scale: Number(scale ?? 1) };
});
await mkdir(out, { recursive: true });
const stats = values => { const s = [...values].sort((a, b) => a - b), at = q => +(s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0).toFixed(1);
  return { n: s.length, meanMs: +(s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)).toFixed(1), median: at(.5), p95: at(.95) }; };
const browser = await chromium.launch({ headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { url, model: 'render-quality-v1', load: (await import('node:os')).loadavg().map(n => +n.toFixed(1)), runs: [] };
try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale });
    await page.addInitScript(() => {
      window.__frames = []; let last = 0;
      const tick = time => { if (last) window.__frames.push(time - last); last = time; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
    await page.goto(url);
    await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && window.__makeupLab.snapshot.hairShown, null, { timeout: 240000 });
    // QUALITY_VARIANTS='[{"id":"m1","settings":{...}}]' compare d'autres compositions que les niveaux publiés.
    const RENDER_QUALITIES = process.env.QUALITY_VARIANTS ? JSON.parse(process.env.QUALITY_VARIANTS)
      : await page.evaluate(async () => (await import('/src/render-quality.ts')).RENDER_QUALITIES);
    const stage = await page.locator('canvas').first().boundingBox(), cx = stage.x + stage.width / 2, cy = stage.y + stage.height / 2;
    const measure = async action => { await page.evaluate(() => { window.__frames = []; }); const t0 = Date.now(); await action(); const seconds = (Date.now() - t0) / 1000;
      const frames = await page.evaluate(() => window.__frames); return { ...stats(frames), fps: +(frames.length / seconds).toFixed(1) }; };
    for (const cut of cuts) {
      await page.evaluate(cut => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairStyle: cut }); }, cut);
      await page.waitForFunction(cut => window.__makeupLab.snapshot.hairShown === cut && !window.__makeupLab.snapshot.hairLoading, cut, { timeout: 120000 });
      for (const pass of [0, 1]) for (const level of RENDER_QUALITIES) {
        await page.evaluate(settings => { const s = window.__makeupLab; s.setOptions({ ...s.options, ...settings, hairMotion: false, jewelryMotion: false }); }, level.settings);
        await page.waitForTimeout(1800);
        const rest = await measure(() => page.waitForTimeout(4000));
        const rotation = await measure(async () => { await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' });
          for (let i = 0; i < 80; i++) { await page.mouse.move(cx + Math.sin(i / 9) * 140, cy + Math.cos(i / 13) * 30); await page.waitForTimeout(16); }
          await page.mouse.up({ button: 'right' }); });
        const info = await page.evaluate(() => ({ dpr: window.__makeupLab.snapshot.dpr, resolution: window.__makeupLab.snapshot.resolution }));
        if (pass) report.runs.push({ viewport: `${viewport.width}x${viewport.height}@${viewport.scale}`, cut, level: level.id, ...info, rest, rotation });
        console.log(pass ? 'mesure' : 'préchauffage', viewport.width, viewport.scale, cut, level.id, info.resolution, rest.meanMs, rotation.meanMs);
      }
    }
    await page.close();
  }
} finally { await writeFile(resolve(out, process.env.QUALITY_NAME ?? 'render-quality.json'), JSON.stringify(report, null, 1)); await browser.close(); }
