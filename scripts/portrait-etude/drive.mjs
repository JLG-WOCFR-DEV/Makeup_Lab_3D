// Pilote sans écran du banc : Chrome for Testing, WebGPU réel, indépendant du panneau du navigateur intégré.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)('/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const query = process.argv[2] ?? '', seconds = Number(process.argv[3] ?? 280);
const browser = await chromium.launch({ headless: true, executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
const page = await browser.newPage({ viewport: process.env.PAGE === 'perf' ? { width: 1920, height: 1080 } : { width: 1000, height: 1000 } });
page.on('pageerror', error => console.log('page', String(error).slice(0, 500)));
await page.goto(`http://127.0.0.1:3019/@fs${process.cwd()}/scripts/portrait-etude/${process.env.PAGE ?? 'bench'}.html?sink=${process.env.SINK ?? 5225}&${query}`);
const result = await page.waitForFunction(() => window.__done === 'etude' || /Échec/.test(document.querySelector('#status')?.textContent ?? ''), null, { timeout: seconds * 1000 }).then(() => 'terminé', e => 'délai ' + e.message.slice(0, 120));
console.log(result, await page.evaluate(() => (document.querySelector('#status')?.textContent + ' ' + (document.querySelector('#report')?.textContent ?? '')).slice(0, 500)));
await browser.close();
