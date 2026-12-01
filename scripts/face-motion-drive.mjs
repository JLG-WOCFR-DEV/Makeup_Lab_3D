// Pilote Playwright de la preuve : Chrome for Testing sans écran, page autonome, erreurs remontées.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const query = process.argv[2] ?? '',
  seconds = Number(process.argv[3] ?? 150),
  done = process.argv[4] ?? 'gallery';
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({
  viewport: query.includes('performance') ? { width: 1920, height: 1080 } : { width: 900, height: 900 },
});
page.on('pageerror', error => console.log('page', String(error).slice(0, 400)));
await page.goto(`http://127.0.0.1:5241/?sink=5242&auto=1&${query}`);
const result = await page
  .waitForFunction(name => window.__done === name, done, { timeout: seconds * 1000 })
  .then(
    () => 'terminé',
    error => `délai : ${error.message.slice(0, 120)}`,
  );
console.log(
  result,
  JSON.stringify(
    await page.evaluate(() => ({
      report: window.__report,
      errors: window.__errors,
      state: document.querySelector('#status')?.textContent,
    })),
  ).slice(0, Number(process.env.REPORT_CHARS ?? 1800)),
);
await browser.close();
