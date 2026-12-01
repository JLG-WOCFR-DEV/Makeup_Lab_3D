// Même Chrome for Testing que les preuves de collections, aucun profil utilisateur.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const mode = process.argv[2] ?? 'webgpu';
if (mode !== 'webgpu')
  throw new Error('Cette preuve qualifie WebGPU compute contre CPU ; les modes Studio sont qualifiés séparément.');
const out = resolve('output/continuous-skin-results');
await mkdir(out, { recursive: true });
const errors = [];
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
let result;
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(
    `http://127.0.0.1:${process.env.CONTINUOUS_PORT ?? 5362}/${mode === 'webgpu-cpu' ? '?paint=cpu' : mode === 'webgl' ? '?backend=webgl' : ''}`,
  );
  let failure;
  try {
    await page.waitForFunction(
      () => /^(Contrôles réussis\.|Échec :)/.test(document.querySelector('#status')?.textContent ?? ''),
      undefined,
      { timeout: 300000 },
    );
  } catch (error) {
    failure = error.message;
  }
  const state = await page.evaluate(() => ({
    status: document.querySelector('#status')?.textContent,
    report: document.querySelector('#report')?.textContent,
  }));
  let report;
  try {
    report = JSON.parse(state.report);
  } catch {
    /* L'échec peut contenir une pile d'appels. */
  }
  result = {
    mode,
    passed: !failure && !errors.length && report?.passed === true,
    failure,
    errors: errors.slice(0, 8),
    status: state.status?.slice(0, 1800),
    report: report ?? state.report?.slice(0, 900),
  };
} finally {
  await browser.close();
}
await writeFile(resolve(out, `${mode}.json`), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
if (!result.passed) process.exitCode = 1;
