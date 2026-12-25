// Fond de teint en détail : gros plan des frontières autour des yeux, peau des sourcils, coin du nez et effet de l'estompeur.
// Profil Chrome vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/foundation-check'),
  url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/?step=complexion';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = {};
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
      timeout: 180000,
    });
  await ready();
  await page.waitForTimeout(2500);
  await page.locator('.collection-swatches button').first().click();
  await page.waitForTimeout(300);
  await page.locator('.collection-use').click();
  await page.waitForTimeout(1500);
  await ready();
  const box = await page.locator('.stage canvas').first().boundingBox();
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2,
    park = () => page.mouse.move(box.x + 30, box.y + 300);
  const drag = async (x0, y0, x1, y1, steps = 40) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
      await page.waitForTimeout(8);
    }
    await page.mouse.up();
    await page.waitForTimeout(250);
  };
  const regions = from =>
    page.evaluate(n => {
      const l = window.__makeupLab.exportLook();
      return [...new Set(l.strokes.slice(n).map(s => l.layers.find(x => x.id === s.layerId).region))];
    }, from);
  const count = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  const hover = async (x, y) => {
    await page.mouse.move(x, y);
    await page.waitForTimeout(50);
    return page.evaluate(() => {
      const s = window.__makeupLab.diagnostics();
      return s.region + (s.hover && !s.hover.allowed ? ' (refusé)' : '');
    });
  };
  const patch = (x, y, half = 8) =>
    page.evaluate(
      async ({ x, y, half }) => {
        const image = new Image();
        image.src = window.__makeupLab.screenshot();
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const scale = image.width / document.querySelector('.stage canvas').getBoundingClientRect().width;
        const data = context.getImageData(
          Math.round((x - half) * scale),
          Math.round((y - half) * scale),
          Math.round(2 * half * scale),
          Math.round(2 * half * scale),
        ).data;
        const sum = [0, 0, 0];
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
        return sum.map(value => Math.round(value / (data.length / 4)));
      },
      { x: x - box.x, y: y - box.y, half },
    );

  // 1. Coin du nez : régions lues sur les ailes du nez, vue de face.
  report.noseScan = {};
  for (const dy of [50, 62, 74, 86, 98]) {
    const row = [];
    for (const dx of [-52, -44, -36, -28, 28, 36, 44, 52]) row.push(`${dx}:${await hover(cx + dx, cy + dy)}`);
    report.noseScan[dy] = row;
  }

  // 2. Estompeur : une bande de fond de teint sur le front, puis quatre gestes d'estompe qui sortent de la bande vers le haut.
  await drag(cx - 70, cy - 150, cx + 70, cy - 150);
  await drag(cx - 70, cy - 150, cx + 70, cy - 150);
  await ready();
  await park();
  await page.waitForTimeout(500);
  const probe = async () => ({
    bande: await patch(cx, cy - 150),
    bord: await patch(cx, cy - 172),
    dehors: await patch(cx, cy - 190),
  });
  report.smudge = { before: await probe() };
  await page.screenshot({
    path: `${out}/estompe-avant.png`,
    clip: { x: cx - 150, y: cy - 240, width: 300, height: 150 },
  });
  await page.getByRole('button', { name: 'Estomper' }).first().click();
  await page.waitForTimeout(300);
  const n0 = await count();
  for (const dx of [-30, -10, 10, 30, -20, 0, 20]) await drag(cx + dx, cy - 150, cx + dx, cy - 195, 25);
  await ready();
  await park();
  await page.waitForTimeout(600);
  report.smudge.after = await probe();
  report.smudge.strokes = (await count()) - n0;
  report.smudge.reserve = await page.evaluate(() => window.__makeupLab.diagnostics().blenderReserve);
  await page.screenshot({
    path: `${out}/estompe-apres.png`,
    clip: { x: cx - 150, y: cy - 240, width: 300, height: 150 },
  });
  await page.getByRole('button', { name: 'Déposer' }).first().click();
  await page.waitForTimeout(300);

  // 3. Gros plan des yeux : sourcils et frontières paupière / joue / teint.
  await page.locator('.view-menu-trigger').click();
  await page.getByRole('menuitemradio', { name: 'Yeux', exact: true }).click();
  await page.waitForTimeout(1500);
  report.browScan = [];
  for (let dy = -160; dy <= 40; dy += 20) report.browScan.push(`${dy}:${await hover(cx - 150, cy + dy)}`);
  const n1 = await count();
  for (let coat = 0; coat < 2; coat++)
    for (let dy = -170; dy <= 190; dy += 40) await drag(cx - 330, cy + dy, cx + 330, cy + dy, 60);
  await ready();
  report.eyeViewRegions = await regions(n1);
  await park();
  await page.waitForTimeout(900);
  await page.screenshot({
    path: `${out}/gros-plan-yeux.png`,
    clip: { x: box.x, y: box.y, width: box.width, height: box.height },
  });
} finally {
  report.errors = errors;
  await writeFile(`${out}/detail.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
