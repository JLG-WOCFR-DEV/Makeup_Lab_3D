// Comparaison A/B de deux studios (par exemple three r186 et r188dev) : console, images figées et temps d'image, en alternance
// pour que la charge variable du Mac pèse autant sur chaque version. Sans écran, profils vierges, rien n'est peint ni enregistré.
// AB_URLS=r186=http://127.0.0.1:3020/,r188=http://127.0.0.1:3021/ node scripts/three-ab-drive.mjs
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const out = resolve(process.env.AB_OUTPUT ?? 'output/three-ab'), passes = Number(process.env.AB_PASSES ?? 3);
const urls = (process.env.AB_URLS ?? 'r186=http://127.0.0.1:3020/,r188=http://127.0.0.1:3021/').split(',').map(entry => entry.split('='));
const viewports = (process.env.AB_VIEWPORTS ?? '1920x1080@1,1440x900@2').split(',').map(text => {
  const [size, scale] = text.split('@'), [width, height] = size.split('x').map(Number); return { width, height, scale: Number(scale ?? 1), label: text }; });
const cuts = (process.env.AB_CUTS ?? 'bob,long-glam-waves').split(','), levels = (process.env.AB_LEVELS ?? 'high,medium,low').split(',');
const skipPerf = process.env.AB_SKIP_PERF === '1';
await mkdir(out, { recursive: true });
const stats = values => { const s = [...values].sort((a, b) => a - b), at = q => +(s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0).toFixed(2);
  return { n: s.length, meanMs: +(s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)).toFixed(2), median: at(.5), p95: at(.95) }; };
const browser = await chromium.launch({ headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { started: new Date().toISOString(), loadStart: loadavg().map(n => +n.toFixed(1)), urls: Object.fromEntries(urls), console: {}, revision: {}, runs: [], loads: [] };
const open = async (name, url, viewport, query = '') => {
  const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale });
  const messages = report.console[`${name}${query}`] ??= [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) messages.push(`${message.type()}: ${message.text().slice(0, 240)}`); });
  page.on('pageerror', error => messages.push(`pageerror: ${String(error).slice(0, 240)}`));
  await page.addInitScript(() => { window.__long = []; new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__long.push(entry.duration); }).observe({ type: 'longtask', buffered: true });
    window.__frames = []; let last = 0; const tick = time => { if (last) window.__frames.push(time - last); last = time; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const t0 = Date.now();
  await page.goto(url + query);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && window.__makeupLab.snapshot.hairShown, null, { timeout: 300000 })
    .catch(async error => { throw new Error(`${name}${query} non interactif : ${JSON.stringify(await page.evaluate(() => { const s = window.__makeupLab?.snapshot; return s && { ready: s.ready, error: s.error, hair: s.hairShown, loading: s.hairLoading, busy: s.busy }; }).catch(() => null))} ${messages.slice(-3).join(' | ')} ${error.message.slice(0, 80)}`); });
  report.loads.push({ name, query, viewport: viewport.label, interactiveMs: Date.now() - t0 });
  report.revision[name] = await page.evaluate(() => window.__THREE__);
  return page;
};
// AB_STILL='{"ambientOcclusion":false}' ajoute des réglages aux images figées pour isoler une passe.
const stillOptions = JSON.parse(process.env.AB_STILL ?? '{}'), prefix = process.env.AB_PREFIX ?? '';
const still = async page => page.evaluate(extra => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairMotion: false, jewelryMotion: false, ...extra }); s.pinFaceMotion(new Float32Array(17)); }, stillOptions);
try {
  // 1. Console et images figées sur les deux moteurs de rendu.
  for (const query of (process.env.AB_QUERIES ?? ',?backend=webgl').split(',')) for (const [name, url] of urls) {
    const page = await open(name, url, { width: 1440, height: 900, scale: 1, label: '1440x900@1' }, query);
    await still(page);
    for (const cut of (process.env.AB_STILL_CUTS ?? 'bob,long-glam-waves').split(',')) {
      await page.evaluate(cut => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairStyle: cut }); }, cut);
      await page.waitForFunction(cut => window.__makeupLab.snapshot.hairShown === cut && !window.__makeupLab.snapshot.hairLoading, cut, { timeout: 120000 });
      await page.waitForTimeout(4000);
      await page.locator('canvas').first().screenshot({ path: resolve(out, `${prefix}${name}${query ? '-webgl' : ''}-${cut}.png`) });
    }
    report.console[`${name}${query}`].push(`snapshot.error: ${await page.evaluate(() => window.__makeupLab.snapshot.error)}`);
    await page.close();
  }
  // 2. À-coups : plus longue image et tâches longues pendant un changement (coupe jamais chargée, coupe en cache, modèle de cheveux, niveau).
  if (process.env.AB_HITCH === '1') {
    const viewport = { width: 1440, height: 900, scale: 1, label: '1440x900@1' };
    const actions = [
      ['coupe neuve', page => page.evaluate(() => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairStyle: 'long-curls' }); }), page => page.waitForFunction(() => window.__makeupLab.snapshot.hairShown === 'long-curls', null, { timeout: 120000 })],
      ['coupe en cache', page => page.evaluate(() => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairStyle: 'bob' }); })],
      ['cheveux v4', page => page.evaluate(() => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairShading: 'hair-shading-v4' }); })],
      ['cheveux v13', page => page.evaluate(() => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairShading: 'hair-shading-v13' }); })],
      ['niveau Bas', page => page.evaluate(async () => { const { renderQuality } = await import('/src/render-quality.ts'); const s = window.__makeupLab; s.setOptions({ ...s.options, ...renderQuality('low').settings }); })],
      ['niveau Haut', page => page.evaluate(async () => { const { renderQuality } = await import('/src/render-quality.ts'); const s = window.__makeupLab; s.setOptions({ ...s.options, ...renderQuality('high').settings }); })],
    ];
    report.hitches = [];
    for (let pass = 0; pass < 2; pass++) for (const [name, url] of pass ? [...urls].reverse() : urls) {
      const page = await open(name, url, viewport); await still(page); await page.waitForTimeout(3000);
      await page.evaluate(async () => { const { renderQuality } = await import('/src/render-quality.ts'); const s = window.__makeupLab; s.setOptions({ ...s.options, ...renderQuality('high').settings }); });
      await page.waitForTimeout(2000);
      for (const [label, act, ready] of actions) {
        await page.evaluate(() => { window.__frames = []; window.__long = []; });
        await act(page); if (ready) await ready(page); await page.waitForTimeout(3000);
        const { frames, long } = await page.evaluate(() => ({ frames: window.__frames, long: window.__long }));
        report.hitches.push({ version: name, pass, action: label, maxFrameMs: Math.round(Math.max(0, ...frames)), framesOver50: frames.filter(f => f > 50).length, longTaskMs: Math.round(long.reduce((a, b) => a + b, 0)), load: +loadavg()[0].toFixed(1) });
        console.log('à-coup', name, pass, label, report.hitches.at(-1).maxFrameMs);
      }
      await page.close();
    }
  }
  // 3. Temps d'image, versions alternées à chaque passe ; la première passe sert de préchauffage.
  // Une seule page WebGPU à la fois : sans écran, une seconde page ouverte en même temps reste bloquée au démarrage (r186 comme r188).
  if (!skipPerf) for (const viewport of viewports) for (let pass = 0; pass < passes; pass++) for (const [name, url] of pass % 2 ? [...urls].reverse() : urls) {
    const page = await open(name, url, viewport); await still(page);
    for (const cut of cuts) {
      await page.evaluate(cut => { const s = window.__makeupLab; s.setOptions({ ...s.options, hairStyle: cut }); }, cut);
      await page.waitForFunction(cut => window.__makeupLab.snapshot.hairShown === cut && !window.__makeupLab.snapshot.hairLoading, cut, { timeout: 120000 });
      for (const level of levels) {
        await page.evaluate(async level => { const { renderQuality } = await import('/src/render-quality.ts'); const s = window.__makeupLab; s.setOptions({ ...s.options, ...renderQuality(level).settings }); }, level);
        await page.waitForTimeout(2500);
        await page.evaluate(() => { window.__frames = []; });
        const t0 = Date.now(); await page.waitForTimeout(3500); const seconds = (Date.now() - t0) / 1000;
        const frames = await page.evaluate(() => window.__frames);
        if (pass) report.runs.push({ version: name, viewport: viewport.label, cut, level, pass, load: +loadavg()[0].toFixed(1), ...stats(frames), fps: +(frames.length / seconds).toFixed(1) });
        console.log(pass ? 'mesure' : 'préchauffage', name, viewport.label, cut, level, stats(frames).meanMs);
      }
    }
    await page.close();
  }
} finally { report.loadEnd = loadavg().map(n => +n.toFixed(1)); await writeFile(resolve(out, process.env.AB_NAME ?? 'ab.json'), JSON.stringify(report, null, 1)); await browser.close(); }
