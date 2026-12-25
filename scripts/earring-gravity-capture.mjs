// Gros plans de face et de profil des pendantes de lobe sur MakeupNeutral, sans cheveux, pour juger de leur
// suspension. Profil vierge, sans Enregistrer. Usage (via Portly) : PROOF_OUT=<dossier> PREFIX=<nom> node scripts/earring-gravity-capture.mjs
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = process.env.PROOF_OUT ?? 'output/earring-gravity',
  prefix = process.env.PREFIX ?? 'pendantes';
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
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(process.env.PROOF_URL ?? 'http://127.0.0.1:5359/?step=makeup');
  await page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
    null,
    { timeout: 180000 },
  );
  for (const [style, other] of [
    ['drop', 'bar-drop'],
    ['atelier-pear', 'atelier-pearl-chain'],
  ]) {
    await page.evaluate(
      ([style, other]) => {
        const lab = window.__makeupLab,
          current = lab.options.jewelry ?? {};
        lab.setOptions({
          ...lab.options,
          jewelryMotion: true,
          jewelry: { ...current, model: 'face-jewelry-v2', slots: { rightLobe1: style, leftLobe1: other } },
        });
      },
      [style, other],
    );
    await page.waitForTimeout(6000);
    const shots = { face: [0, 0.2, 9], profil: [-9, 0.3, 0] };
    for (const [name, offset] of Object.entries(shots)) {
      await page.evaluate(offset => {
        const lab = window.__makeupLab,
          mesh = lab.surface.jewelry?.root.getObjectByName('jewelry_rightLobe1');
        if (!mesh)
          throw new Error(
            'bijou absent : ' +
              JSON.stringify(lab.surface.jewelry?.root.children.map(c => c.name)) +
              ' ' +
              JSON.stringify(lab.options.jewelry?.slots),
          );
        const point = mesh.getWorldPosition(new mesh.position.constructor());
        point.y -= 1;
        lab.camera.position.set(point.x + offset[0], point.y + offset[1], point.z + offset[2]);
        lab.controls.target.copy(point);
        lab.controls.update();
        lab.dirty = true;
      }, offset);
      await page.waitForTimeout(1500);
      const box = await page.locator('.stage canvas').first().boundingBox();
      await page.screenshot({
        path: `${out}/${prefix}-${style}-${name}.png`,
        clip: { x: box.x + box.width / 2 - 200, y: box.y + box.height / 2 - 200, width: 400, height: 400 },
      });
    }
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({ prefix, errors }));
if (errors.length) process.exitCode = 1;
