// Préparation des zones au survol : réservation avant l'appui, premier geste sans attente, rien en étape sans peinture.
// Profil vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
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
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 160));
  });
  await page.goto(process.env.PROOF_URL ?? 'http://127.0.0.1:5194/');
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
      timeout: 180000,
    });
  await ready();
  await page.waitForTimeout(3000);
  let box = await page.locator('.stage canvas').first().boundingBox(),
    cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const study = () =>
    page.evaluate(() => {
      const l = window.__makeupLab.exportLook();
      return {
        schema: l.schemaVersion,
        products: l.products.length,
        layers: l.layers.map(x => x.region),
        strokes: l.strokes.length,
        painted: [...new Set(l.strokes.map(s => l.layers.find(x => x.id === s.layerId).region))],
      };
    });
  // Le survol est traité à l'image suivante : on attend que la préparation ait commencé (ou 2 s), puis qu'elle soit finie et stable.
  const idle = async () => {
    await page.waitForFunction(() => !!window.__makeupLab.layerJob, null, { timeout: 2000 }).catch(() => {});
    for (let calm = 0; calm < 3;) {
      await page.waitForFunction(
        () => !window.__makeupLab.layerJob && window.__makeupLab.diagnostics().interactive,
        null,
        { timeout: 180000 },
      );
      await page.waitForTimeout(400);
      calm = (await page.evaluate(() => !window.__makeupLab.layerJob)) ? calm + 1 : 0;
    }
  };
  // 1. Étape Visage : le survol ne réserve rien.
  await page.mouse.move(cx - 80, cy + 50);
  await page.waitForTimeout(1500);
  report.faceStepHover = await study();
  // 2. Teint : une teinte, puis survol de la joue sans appuyer.
  await page.locator('.step-button', { hasText: 'Teint' }).click();
  await page.waitForTimeout(800);
  await page.locator('.collection-swatches button').nth(0).click();
  await page.waitForTimeout(1500);
  await ready();
  // Le panneau des produits est apparu : le canevas a changé de place.
  box = await page.locator('.stage canvas').first().boundingBox();
  cx = box.x + box.width / 2;
  cy = box.y + box.height / 2;
  report.afterAdd = await study();
  await page.mouse.move(box.x + 20, box.y + 300);
  await page.waitForTimeout(300);
  await page.mouse.move(cx - 100, cy + 50);
  await page.waitForTimeout(200);
  await page.mouse.move(cx - 96, cy + 52);
  const started = Date.now();
  await page.waitForTimeout(150);
  report.hoverState = await page.evaluate(() => {
    const l = window.__makeupLab;
    return {
      label: l.snapshot.hover?.label,
      region: l.snapshot.region,
      tool: l.options.tool,
      product: l.options.productId,
      inStudy: l.look.products.some(p => p.id === l.options.productId),
      job: !!l.layerJob,
      mutable: l.canMutate(),
      locks: l.ioLocks,
      shaders: !!l.snapshot.preparingShaders,
      reserved: l.look.layers.filter(layer => layer.productId === l.options.productId).map(layer => layer.region),
    };
  });
  await idle();
  report.prewarmMs = Date.now() - started;
  report.afterHover = await study();
  // 3. Premier glisser d'une joue à l'autre : attentes affichées pendant le geste.
  await page.evaluate(() => {
    window.__waits = 0;
    window.__timer = setInterval(() => {
      if (window.__makeupLab.layerJob) window.__waits++;
    }, 20);
  });
  await page.mouse.down();
  for (let i = 1; i <= 50; i++) {
    await page.mouse.move(cx - 96 + (216 * i) / 50, cy + 52);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  report.waitTicksDuringDrag = await page.evaluate(() => {
    clearInterval(window.__timer);
    return window.__waits;
  });
  await idle();
  await page.waitForTimeout(500);
  report.afterDrag = await study();
  // 4. Autre teinte : le survol réserve à nouveau ses zones, sans agrandir l'étude.
  await page.locator('.collection-swatches button').nth(3).click();
  await page.waitForTimeout(1500);
  await ready();
  await page.mouse.move(cx + 90, cy + 60);
  await page.waitForTimeout(200);
  await page.mouse.move(cx + 94, cy + 62);
  await page.waitForTimeout(200);
  await idle();
  report.secondShade = await study();
} finally {
  report.errors = [...new Set(errors)];
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
