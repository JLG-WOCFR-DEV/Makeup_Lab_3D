import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const mode = process.argv[2] ?? 'webgpu';
if (!['webgpu', 'webgpu-cpu', 'webgl'].includes(mode)) throw new Error('Mode inconnu.');
const out = resolve(process.env.PROOF_OUT ?? 'output/cosmetic-surface-results');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [];
let result;
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
    else if (message.type() === 'log') console.log(message.text());
  });
  await page.goto(
    `http://127.0.0.1:${process.env.PROOF_PORT ?? 5364}/${mode === 'webgpu-cpu' ? '?paint=cpu' : mode === 'webgl' ? '?backend=webgl' : ''}`,
  );
  await page.waitForFunction(
    () => /^(Contrôles réussis\.|Échec :)/.test(document.querySelector('#status')?.textContent ?? ''),
    null,
    { timeout: 300000 },
  );
  const state = await page.evaluate(() => ({
    status: document.querySelector('#status')?.textContent,
    report: document.querySelector('#report')?.textContent,
  }));
  let report;
  try {
    report = JSON.parse(state.report);
  } catch {
    report = state.report;
  }
  result = { mode, passed: !errors.length && report?.passed === true, errors, status: state.status, report };
  const captures = await page.evaluate(() => window.proofCaptures ?? {});
  for (const [name, data] of Object.entries(captures))
    await writeFile(`${out}/${mode}-${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
  await page.screenshot({ path: `${out}/${mode}.png` });
} catch (error) {
  result = { mode, passed: false, errors, failure: error.message };
} finally {
  await browser.close();
}
await writeFile(`${out}/${mode}.json`, JSON.stringify(result, null, 2));
console.log(
  JSON.stringify({
    mode,
    passed: result.passed,
    errors: result.errors,
    status: result.status,
    failure: result.failure,
    fieldError: result.report?.fieldError,
    brushError: result.report?.brushError,
  }),
);
if (!result.passed) process.exitCode = 1;
