// Gros plans rasants de la queue du sourcil droit de MakeupNeutral, pour juger du contact des poils avec la peau.
// Profil vierge, sans Enregistrer. Usage (via Portly) : PROOF_OUT=<dossier> PREFIX=<nom> node scripts/brow-profile-capture.mjs
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = process.env.PROOF_OUT ?? 'output/brow-profile',
  prefix = process.env.PREFIX ?? 'sourcil';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  await context.addInitScript(() => {
    localStorage.setItem('makeup-lab-hair-v1', 'none');
    localStorage.setItem('makeup-lab.face-motion.v1', JSON.stringify({ enabled: false }));
    localStorage.setItem('makeup-lab.brows.v1', 'natural');
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(process.env.PROOF_URL ?? 'http://127.0.0.1:5359/?step=makeup');
  await page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
    null,
    { timeout: 180000 },
  );
  await page.waitForTimeout(4000);
  const shots = { profil: [-5.5, 0.6, 0.8], rasant: [-2.5, 2.2, 3.2], face: [0, 0.3, 7] };
  for (const [name, offset] of Object.entries(shots)) {
    await page.evaluate(offset => {
      const lab = window.__makeupLab,
        point = lab.surface.worldPoint({ u: 0.262, v: 0.712 });
      lab.camera.position.set(point.x + offset[0], point.y + offset[1], point.z + offset[2]);
      lab.controls.target.copy(point);
      lab.controls.update();
      lab.dirty = true;
    }, offset);
    await page.waitForTimeout(1200);
    const box = await page.locator('.stage canvas').first().boundingBox();
    await page.screenshot({
      path: `${out}/${prefix}-${name}.png`,
      clip: { x: box.x + box.width / 2 - 260, y: box.y + box.height / 2 - 160, width: 520, height: 320 },
    });
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({ prefix, errors }));
if (errors.length) process.exitCode = 1;
