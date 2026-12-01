// Balayages réels du blush, profil Chrome vierge, sans Enregistrer : ce que le geste couvre vraiment.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve(process.env.BLUSH_OUTPUT ?? 'output/blush-zone'),
  url = process.env.BLUSH_URL ?? 'http://127.0.0.1:5194/?step=makeup';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [],
  report = {};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(url);
  await page.waitForFunction(
    () =>
      document.querySelector('.backend-status')?.textContent?.includes('Web') &&
      document.querySelector('.product:not(:disabled)'),
    null,
    { timeout: 180000 },
  );
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(out, 'avant.png') });
  const sweep = async (points, steps = 26) => {
    await page.mouse.move(...points[0]);
    await page.mouse.down();
    for (let i = 1; i < points.length; i++) await page.mouse.move(...points[i], { steps });
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  const reload = async () =>
    page
      .locator('button', { hasText: 'Recharger' })
      .first()
      .click({ timeout: 800 })
      .catch(() => undefined);
  // Du sillon du nez vers la tempe, un seul geste par ligne, à hauteur de pommette et plus bas.
  for (const y of [495, 530, 565, 600]) {
    await reload();
    await sweep([
      [665, y],
      [560, y - 45],
    ]);
  }
  const look = await page.evaluate(() => {
    const look = window.__makeupLab.exportLook?.() ?? window.__makeupLab.getLook?.();
    return (
      look && {
        schema: look.schemaVersion,
        products: look.products.map(p => [p.id, p.allowedRegions.length]),
        layers: look.layers.map(l => l.region + ':' + l.productId.slice(0, 12)),
        strokes: look.strokes.map(s => [look.layers.find(l => l.id === s.layerId)?.region, s.samples.length]),
      }
    );
  });
  report.look = look;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(out, 'apres.png') });
  await page.locator('.stage').screenshot({ path: resolve(out, 'apres-scene.png') });
  await page.evaluate(() => {
    const studio = window.__makeupLab;
    studio.setOptions({ ...studio.options, view: 'regions' });
  });
  await page.waitForTimeout(1000);
  await page.locator('.stage').screenshot({ path: resolve(out, 'regions.png') });
} finally {
  report.errors = errors;
  await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report).slice(0, 1800));
