// Pilote sans écran, sur le modèle des preuves de visage vivant et du crâne.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const mode = process.argv[2] ?? 'gpu';
if (!['gpu', 'gpu-cpu', 'webgl'].includes(mode)) throw new Error('Moteur inconnu');
const output = 'output/jewelry-roots-2026-11-05';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 1050 } }),
  errors = [];
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', error => errors.push(String(error)));
page.on('response', response => {
  if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
});
try {
  const query = mode === 'gpu' ? '' : mode === 'gpu-cpu' ? '&paint=cpu&dense' : '&paint=cpu&backend=webgl&dense';
  await page.goto('http://127.0.0.1:5230/?audit&roots&sink=5231' + query);
  const deadline = Date.now() + 300000;
  let last = '';
  while (Date.now() < deadline) {
    const status = await page.locator('#status').innerText();
    if (status !== last) {
      console.log(mode + ': ' + status);
      last = status;
    }
    if (/Contrôles réussis|Échec|^Error/.test(status)) break;
    await page.waitForTimeout(500);
  }
  const text = await page.locator('#report').innerText(),
    report = text ? JSON.parse(text) : { passed: false, error: last };
  await writeFile(
    `${output}/${mode}-browser.json`,
    JSON.stringify({ ...report, browser: browser.version(), browserErrors: errors }, null, 2),
  );
  await page.screenshot({ path: `${output}/${mode}-page.png` });
  console.log(
    JSON.stringify({ mode, passed: report.passed, cases: report.rows?.length, failures: report.failures, errors }),
  );
  if (!report.passed || errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
