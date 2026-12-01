// Pinceau illimité : gestes successifs sans « Recharger », case cochée puis décochée. Profil Chrome vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/brush-unlimited'),
  url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = {};
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('.product:not(:disabled)'), null, { timeout: 180000 });
  await page.waitForTimeout(2500);
  const box = await page.locator('.stage canvas').first().boundingBox();
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const toggle = page.getByRole('checkbox', { name: 'Pinceau illimité' });
  report.defaultChecked = await toggle.isChecked();
  report.refillVisibleWhenUnlimited = await page
    .getByRole('button', { name: 'Recharger' })
    .isVisible()
    .catch(() => false);
  const strokes = async n => {
    for (let s = 0; s < n; s++) {
      await page.mouse.move(cx - 70, cy + 30 + s * 6);
      await page.mouse.down();
      for (let i = 0; i < 40; i++) await page.mouse.move(cx - 70 - i * 2.4, cy + 30 + s * 6 - i);
      await page.mouse.up();
      await page.waitForTimeout(150);
    }
  };
  const loads = () =>
    page.evaluate(() =>
      window.__makeupLab
        .exportLook()
        .strokes.filter(s => s.transfer)
        .map(s => +s.load.toFixed(4)),
    );
  await strokes(4);
  report.unlimitedLoads = await loads();
  report.reserveShownAfter = await page.locator('.brush-supply .supply-heading output').textContent();
  await page.locator('.brush-supply').scrollIntoViewIfNeeded();
  await page.locator('.brush-supply').screenshot({ path: `${out}/illimite.png` });
  await toggle.uncheck();
  await page.waitForTimeout(300);
  report.refillVisibleWhenFinite = await page.getByRole('button', { name: 'Recharger' }).isVisible();
  await strokes(4);
  report.finiteLoads = (await loads()).slice(4);
  report.reserveShownFinite = await page.locator('.brush-supply .supply-heading output').textContent();
  await page.locator('.brush-supply').screenshot({ path: `${out}/fini.png` });
  report.preferenceStored = await page.evaluate(() => localStorage.getItem('makeup-lab.brush-unlimited.v1'));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.product:not(:disabled)'), null, { timeout: 180000 });
  report.checkedAfterReload = await page.getByRole('checkbox', { name: 'Pinceau illimité' }).isChecked();
} finally {
  report.errors = errors;
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
