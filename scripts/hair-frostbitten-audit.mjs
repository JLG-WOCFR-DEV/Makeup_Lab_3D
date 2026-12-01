// Audit de la démonstration publique uniquement : aucun asset Makeup Lab n'est chargé ni envoyé.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = 'output/hair-plugin-comparison/frostbitten';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 960, height: 800 } }),
  errors = [],
  logs = [];
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text());
  else logs.push(m.text());
});
page.on('pageerror', e => errors.push(String(e)));
try {
  await page.goto('https://scthe.github.io/frostbitten-hair-webgpu/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(15000);
  const state = await page.evaluate(() => ({
    title: document.title,
    text: document.body.innerText,
    canvases: [...document.querySelectorAll('canvas')].map(c => ({ width: c.width, height: c.height })),
    webgpu: !!navigator.gpu,
  }));
  await page.screenshot({ path: `${output}/demo.png` });
  await writeFile(
    `${output}/report.json`,
    JSON.stringify({ url: page.url(), browser: browser.version(), state, errors, logs }, null, 2),
  );
  console.log(JSON.stringify({ state, errors, logs: logs.slice(-12) }));
} finally {
  await browser.close();
}
