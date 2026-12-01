import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const mode = process.argv[2] ?? 'webgpu',
  out = resolve('output/mascara-contact-results');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
let result;
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'log') console.log(message.text());
    else if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(
    `http://127.0.0.1:5365/${mode === 'webgl' ? '?backend=webgl' : mode === 'webgpu-cpu' ? '?paint=cpu' : ''}`,
  );
  await page.waitForFunction(
    () => ['Terminé', 'Échec'].includes(document.querySelector('#status')?.textContent),
    null,
    { timeout: 300000 },
  );
  const state = await page.evaluate(() => ({
    report: document.querySelector('#report').textContent,
    captures: window.mascaraCaptures ?? {},
  }));
  let report;
  try {
    report = JSON.parse(state.report);
  } catch {
    report = { error: state.report };
  }
  for (const [name, data] of Object.entries(state.captures))
    await writeFile(`${out}/${mode}-${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
  result = { mode, passed: report.passed === true && !errors.length, errors, report };
} catch (error) {
  result = { mode, passed: false, errors, error: String(error) };
} finally {
  await browser.close();
}
await writeFile(`${out}/${mode}.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
if (!result.passed) process.exitCode = 1;
