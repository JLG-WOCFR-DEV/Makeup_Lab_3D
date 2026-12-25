// Fond de teint : couleur réellement rendue par teinte, frontières de zones en gros plan, et accès à la peau des sourcils.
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
const shades = (process.env.SHADES ?? '0,2,5').split(',').map(Number);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = { shades: [] };
const errors = [];
const srgb = v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
try {
  for (const shade of shades) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(url);
    const ready = () =>
      page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
        timeout: 180000,
      });
    await ready();
    await page.waitForTimeout(2500);
    const box = await page.locator('.stage canvas').first().boundingBox();
    const cx = box.x + box.width / 2,
      cy = box.y + box.height / 2;
    // Couleur moyenne de l'image du studio dans un carré de joue, avant et après.
    const patch = () =>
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
        { x: cx - box.x - 78, y: cy - box.y + 62, half: 12 },
      );
    await page.mouse.move(box.x + 30, box.y + 300);
    await page.waitForTimeout(400);
    const bare = await patch();
    await page.locator('.collection-swatches button').nth(shade).click();
    await page.waitForTimeout(300);
    await page.locator('.collection-use').click();
    await page.waitForTimeout(1500);
    await ready();
    const product = await page.evaluate(() => {
      const p = window.__makeupLab.exportLook().products.at(-1);
      return { label: p.label, tint: p.parameters.opticalTintLinear, strength: p.parameters.pigmentStrength };
    });
    const drag = async (x0, y0, x1, y1) => {
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      for (let i = 1; i <= 40; i++) {
        await page.mouse.move(x0 + ((x1 - x0) * i) / 40, y0 + ((y1 - y0) * i) / 40);
        await page.waitForTimeout(8);
      }
      await page.mouse.up();
      await page.waitForTimeout(250);
    };
    const coats = [];
    for (let coat = 1; coat <= 3; coat++) {
      for (const dy of [20, 45, 70, 95]) await drag(cx - 135, cy + dy, cx + 135, cy + dy);
      await ready();
      await page.mouse.move(box.x + 30, box.y + 300);
      await page.waitForTimeout(500);
      coats.push(await patch());
    }
    const entry = { ...product, tintSRGB: product.tint.map(srgb), bareCheek: bare, afterCoats: coats };
    await page.screenshot({
      path: `${out}/teinte-${shade}.png`,
      clip: { x: cx - 230, y: cy - 250, width: 460, height: 500 },
    });
    if (shade === shades[0]) {
      // Sourcils : région lue sous le pointeur de bas en haut, puis un geste le long du sourcil droit.
      entry.browColumn = [];
      for (let dy = -40; dy >= -110; dy -= 10) {
        await page.mouse.move(cx - 62, cy + dy);
        await page.waitForTimeout(60);
        entry.browColumn.push(
          await page.evaluate(dy => {
            const s = window.__makeupLab.diagnostics();
            return `${dy}: ${s.region}${s.hover ? (s.hover.allowed ? ' (permis)' : ' (refusé)') : ''}`;
          }, dy),
        );
      }
      const before = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
      await drag(cx - 95, cy - 78, cx - 35, cy - 84);
      await ready();
      entry.browStrokeRegions = await page.evaluate(n => {
        const l = window.__makeupLab.exportLook();
        return [...new Set(l.strokes.slice(n).map(s => l.layers.find(x => x.id === s.layerId).region))];
      }, before);
      // Gros plan sur la frontière joue / teint / paupière, sous l'œil droit.
      await page.mouse.move(cx - 55, cy + 5);
      for (let i = 0; i < 6; i++) {
        await page.mouse.wheel(0, -240);
        await page.waitForTimeout(150);
      }
      await page.mouse.move(box.x + 30, box.y + 300);
      await page.waitForTimeout(900);
      await page.screenshot({
        path: `${out}/gros-plan.png`,
        clip: { x: box.x, y: box.y + 60, width: box.width, height: box.height - 120 },
      });
    }
    report.shades.push(entry);
    await page.close();
  }
} finally {
  report.errors = errors;
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
