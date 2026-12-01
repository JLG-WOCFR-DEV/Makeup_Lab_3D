// Pilote Playwright des bancs cheveux : Chrome for Testing sans écran, indépendant du panneau du navigateur.
// Usage : node scripts/hair-realism-drive.mjs '<url>' [secondes]. Conclut sur le statut de la page.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.argv[2],
  seconds = Number(process.argv[3] ?? 280);
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } });
page.on('pageerror', error => console.log('page', String(error).slice(0, 400)));
await page.goto(url);
const result = await page
  .waitForFunction(
    () => /^(Contrôles réussis|Échec)/.test(document.querySelector('#status')?.textContent ?? ''),
    null,
    { timeout: seconds * 1000 },
  )
  .then(
    () => 'terminé',
    error => `délai : ${error.message.slice(0, 120)}`,
  );
const report = await page.evaluate(() => document.querySelector('#report')?.textContent ?? '');
if (process.env.REPORT_FILE) (await import('node:fs')).writeFileSync(process.env.REPORT_FILE, report);
console.log(
  result,
  await page.evaluate(() => document.querySelector('#status')?.textContent),
  report.slice(0, Number(process.env.REPORT_CHARS ?? 2600)),
);
await browser.close();
