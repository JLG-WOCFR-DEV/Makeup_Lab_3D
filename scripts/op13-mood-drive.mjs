// OP-13 · ambiance de soirée et réglages d'éclairage : un seul état. Chrome sans fenêtre, nombres seulement.
// node scripts/op13-mood-drive.mjs   (PROOF_URL : serveur Vite via Portly)
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
    process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
  ),
  url = process.env.PROOF_URL ?? 'http://localhost:5194/',
  example = 'eclats-de-verre';
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    localStorage.setItem('makeup-lab.welcome.v1', 'closed');
    // Par la préférence, pas seulement par les options : un nouveau rendu de React les réécrit.
    localStorage.setItem('makeup-lab-hair-v1', 'none');
    localStorage.setItem('makeup-lab.graphics.v1', 'high');
  });
  context.setDefaultTimeout(8000);
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error.message).slice(0, 200)));
  await page.goto(`${url}?step=lighting&example=${example}`);
  await page.waitForFunction(
    () => {
      const lab = window.__makeupLab;
      return lab?.snapshot?.error || (lab?.canMutate() && lab.exportLook().strokes.length && lab.fxOverlay?.attached);
    },
    null,
    { timeout: 120_000 },
  );
  // Plein écran par défaut ; le tiroir de l'étape Éclairage s'ouvre par la capsule.
  await page.evaluate(async () => {
    const lab = window.__makeupLab;
    for (let i = 0; i < 24; i++) {
      lab.setOptions({ ...lab.options, hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      await new Promise(resolve => setTimeout(resolve, 250));
      if (i > 2 && lab.snapshot.hairShown === 'none' && !lab.snapshot.hairLoading && lab.canMutate()) break;
    }
    lab.pinFaceMotion(lab.faceDirector.rest().slice());
  });
  await page.locator('nav button', { hasText: 'Éclairage' }).first().click();
  if (!(await page.locator('#studio-inspector').isVisible()))
    await page.locator('.capsule-product[aria-controls="studio-inspector"]').click();
  await page.locator('.fx-mood-stops').waitFor();
  // L'ouverture du tiroir recadre la vue en douceur : attendre que la caméra ne bouge plus.
  await page.evaluate(async () => {
    const lab = window.__makeupLab,
      key = () => [...lab.camera.projectionMatrix.elements, ...lab.camera.matrixWorld.elements].join();
    for (let calm = 0, last = ''; calm < 5;) {
      await new Promise(resolve => setTimeout(resolve, 200));
      calm = key() === last ? calm + 1 : 0;
      last = key();
    }
  });
  const previews = () =>
    page.evaluate(async () => {
      const lab = window.__makeupLab,
        images = [],
        canvas = new OffscreenCanvas(1, 1),
        draw = canvas.getContext('2d', { willReadFrequently: true });
      while (!lab.canMutate()) await new Promise(resolve => setTimeout(resolve, 50));
      await lab.captureLightingPreviews({
        signal: new AbortController().signal,
        presets: ['ringlight', 'rembrandt', 'golden', 'clubuv'],
        height: 480,
        onPreview: (id, source) => images.push(source),
      });
      window.__shots ??= [];
      const pixels = [];
      for (const source of images) {
        const image = new Image();
        image.src = source;
        await image.decode();
        canvas.width = image.width;
        canvas.height = image.height;
        draw.drawImage(image, 0, 0);
        pixels.push(draw.getImageData(0, 0, image.width, image.height).data);
      }
      window.__shots.push(pixels);
      const most = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0),
        rig = lab.lighting.rig?.id ?? null;
      return {
        rig,
        againstFirst: pixels.map((p, i) => most(p, window.__shots[0][i])),
        betweenPresets: [most(pixels[0], pixels[1]), most(pixels[1], pixels[2])],
      };
    });
  await previews(); // premier passage : compile les environnements
  await page.evaluate(() => (window.__shots = []));
  const report = { plain: await previews() },
    mood = page.getByRole('group', { name: 'Ambiance de soirée' });
  await mood.getByRole('button', { name: 'Or' }).click();
  await page.waitForFunction(() => window.__makeupLab.lighting.rig);
  report.mood = await previews();
  report.again = await previews();
  // Contrôle négatif : sans retrait de l'ambiance (avant OP-13), les aperçus ne diffèrent que par leur température.
  await page.evaluate(() => {
    const lab = window.__makeupLab;
    window.__light = lab.fxMoodLight;
    lab.fxMoodLight = null;
  });
  report.before = (await previews()).betweenPresets;
  await page.evaluate(() => (window.__makeupLab.fxMoodLight = window.__light));
  // Choisir un éclairage dans DialKit : l'ambiance s'efface et sa section le montre.
  const before = await page.evaluate(() => window.__makeupLab.options.lighting);
  await page.locator('.dialkit-select-trigger', { hasText: 'Ambiance' }).first().click();
  await page.locator('.dialkit-select-option', { hasText: 'Rembrandt' }).first().click();
  await page.waitForFunction(() => window.__makeupLab.options.lighting === 'rembrandt');
  await page.waitForTimeout(200);
  report.chosen = await page.evaluate(() => ({
    preset: window.__makeupLab.options.lighting,
    rig: window.__makeupLab.lighting.rig?.id ?? null,
    pressed: document.querySelectorAll('.fx-mood-stops [aria-pressed="true"]').length,
  }));
  console.log(JSON.stringify({ before, ...report, errors }));
  assert.ok(Math.min(...report.plain.betweenPresets) > 0, 'les éclairages diffèrent');
  assert.ok(report.mood.rig, "l'ambiance revient après les aperçus");
  assert.deepEqual(report.mood.againstFirst, [0, 0, 0, 0], 'aperçus identiques avec ou sans ambiance');
  assert.ok(Math.max(...report.before) < 40, 'le contrôle négatif retrouve le défaut');
  assert.deepEqual(report.again.againstFirst, [0, 0, 0, 0], 'et de nouveau au passage suivant');
  assert.equal(report.chosen.rig, null, "choisir un éclairage retire l'ambiance");
  assert.equal(report.chosen.pressed, 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
