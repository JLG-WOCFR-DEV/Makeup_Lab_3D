// Ouvre les bancs CPU = GPU (density-qualification, pigment-qualification) servis par Vite et lit leur résultat.
// Usage : node scripts/paint-uv-repair/qualify-pages.mjs http://127.0.0.1:5483
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.argv[2],
  browser = await chromium.launch({
    headless: true,
    executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
  });
let failed = false;
for (const [page, key] of [
  ['density-qualification', 'densityResult'],
  ['pigment-qualification', 'pigmentResult'],
]) {
  const tab = await (await browser.newContext()).newPage();
  await tab.goto(`${base}/@fs${resolve('scripts', page + '.html')}`);
  const result = await tab.waitForFunction(k => window[k], key, { timeout: 900000 }).then(h => h.jsonValue());
  if (!result.passed) failed = true;
  console.log(page, JSON.stringify(result).slice(0, 1500));
}
await browser.close();
process.exitCode = failed ? 1 : 0;
