import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = 'output/hair-plugin-comparison/' + (process.argv[3] ?? 'results');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } });
const errors = [];
page.on('console', m => {
  if (m.type() === 'log') console.log(m.text());
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', e => {
  errors.push(String(e));
  console.log('PAGE ERROR', String(e));
});
page.on('response', r => {
  if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
});
try {
  await page.goto('http://127.0.0.1:5283/?' + (process.argv[2] ?? ''));
  await page.waitForFunction(() => window.__done, null, { timeout: 600000 });
  const result = await page.evaluate(() => window.__result);
  const captures = await page.evaluate(() => window.__captures);
  for (const { name, data } of captures)
    await writeFile(`${output}/${name}`, Buffer.from(data.split(',')[1], 'base64'));
  await writeFile(
    `${output}/report.json`,
    JSON.stringify({ ...result, browser: browser.version(), browserErrors: errors }, null, 2),
  );
  console.log(JSON.stringify(result));
  if (!result.passed || errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
