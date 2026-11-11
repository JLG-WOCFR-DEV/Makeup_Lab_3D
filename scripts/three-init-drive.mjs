// Démarrages répétés du studio : temps jusqu'à l'interactivité, ou blocage avec l'état atteint. Sans écran, profil vierge par essai.
// INIT_URLS=r186=http://127.0.0.1:3020/,r188=http://127.0.0.1:3021/ INIT_TRIES=5 node scripts/three-init-drive.mjs
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const urls = (process.env.INIT_URLS ?? 'r186=http://127.0.0.1:3020/,r188=http://127.0.0.1:3021/').split(',').map(entry => entry.split('='));
const tries = Number(process.env.INIT_TRIES ?? 5), limit = Number(process.env.INIT_LIMIT ?? 90000), out = resolve('output/three-ab');
const [width, height] = (process.env.INIT_SIZE ?? '1920x1080').split('x').map(Number);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
const report = [];
try {
  for (let i = 0; i < tries; i++) for (const [name, url] of i % 2 ? [...urls].reverse() : urls) {
    const context = await browser.newContext({ viewport: { width, height } }), page = await context.newPage(), log = [];
    page.on('console', message => log.push(`${message.type()}: ${message.text().slice(0, 300)}`));
    page.on('pageerror', error => log.push(`pageerror: ${String(error).slice(0, 300)}`));
    const t0 = Date.now();
    await page.goto(url + (process.env.INIT_QUERY ?? ''));
    const ok = await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive, null, { timeout: limit }).then(() => true, () => false);
    const state = await page.evaluate(() => { const s = window.__makeupLab; const n = s?.snapshot;
      return { studio: !!s, ready: n?.ready, error: n?.error, backend: n?.backend, hair: n?.hairShown, hairLoading: n?.hairLoading, surface: !!s?.surface, mesh: !!s?.mesh, gpu: !!s?.gpu, lighting: !!s?.lighting, rendererInit: s?.renderer?._initialized }; }).catch(error => ({ evaluate: String(error) }));
    report.push({ name, try: i, ok, ms: Date.now() - t0, load: +loadavg()[0].toFixed(1), state, log: ok ? log.filter(l => /error|warn/i.test(l)).slice(-5) : log.slice(-25) });
    console.log(name, i, ok ? 'prêt' : 'BLOQUÉ', Date.now() - t0, JSON.stringify(state));
    await context.close();
  }
} finally { await writeFile(resolve(out, process.env.INIT_NAME ?? 'init.json'), JSON.stringify(report, null, 1)); await browser.close(); }
