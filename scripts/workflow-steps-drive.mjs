// Parcours par étapes : ouverture sur Visage sans dépôt possible, produits filtrés par étape, ajout d'une teinte à l'étape Teint,
// peinture, puis retour en arrière sans rien effacer. Profil Chrome vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/workflow-steps'),
  url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/';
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
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
      timeout: 180000,
    });
  await ready();
  await page.waitForTimeout(2500);
  const step = () => page.locator('.step-button[aria-current=step] .step-label').textContent();
  const strokes = () =>
    page.evaluate(() => {
      const l = window.__makeupLab.exportLook();
      return l.strokes.map(s => l.layers.find(x => x.id === s.layerId).region);
    });
  const listed = () => page.locator('.products-panel .product strong').allTextContents();
  const go = async label => {
    await page.locator('.step-button', { hasText: label }).first().click();
    await page.waitForTimeout(700);
  };
  const stage = async () => {
    const box = await page.locator('.stage canvas').first().boundingBox();
    return { cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
  };
  const drag = async (dx0, dy0, dx1, dy1) => {
    if (await page.locator('.inspector-toggle[aria-expanded=true]').count()) await page.keyboard.press('Escape');
    const { cx, cy } = await stage();
    await page.mouse.move(cx + dx0, cy + dy0);
    await page.mouse.down();
    for (let i = 1; i <= 30; i++) {
      await page.mouse.move(cx + dx0 + ((dx1 - dx0) * i) / 30, cy + dy0 + ((dy1 - dy0) * i) / 30);
      await page.waitForTimeout(8);
    }
    await page.mouse.up();
    await page.waitForTimeout(500);
    await ready();
  };
  report.steps = await page.locator('.step-button .step-label').allTextContents();
  report.openingStep = await step();
  report.productsPanelVisibleOnFace = await page.locator('.products-panel').isVisible();
  await drag(-70, 40, -100, 20);
  report.strokesAfterDragOnFaceStep = (await strokes()).length;
  await page.screenshot({ path: `${out}/1-visage.png` });

  await go('Teint');
  report.teint = {
    step: await step(),
    products: await listed(),
    collections: await page.locator('#product-collection option').allTextContents(),
    toolsVisible: await page
      .getByRole('toolbar', { name: 'Outils', exact: true })
      .getByRole('button', { name: 'Déposer' })
      .isVisible(),
  };
  await drag(-70, 40, -100, 20);
  report.teint.strokesWithoutProduct = (await strokes()).length;
  await page.screenshot({ path: `${out}/2-teint-vide.png` });
  await page.locator('.inspector-toggle').click();
  await page.locator('.collection-swatches button').first().click();
  await page.waitForTimeout(300);
  // Toucher la pastille suffit : la teinte rejoint l'étude et passe au pinceau.
  await page.waitForTimeout(1500);
  await ready();
  report.teint.action = await page.locator('.collection-use').textContent();
  report.teint.afterAdd = {
    step: await step(),
    products: await listed(),
    toolsVisible: await page
      .getByRole('toolbar', { name: 'Outils', exact: true })
      .getByRole('button', { name: 'Déposer' })
      .isVisible(),
  };
  await drag(-110, 60, 110, 60);
  report.teint.regionsPainted = [...new Set(await strokes())];
  const afterTeint = (await strokes()).length;
  await page.screenshot({ path: `${out}/3-teint-peint.png` });

  await go('Lèvres');
  report.levres = {
    step: await step(),
    products: await listed(),
    selected: await page
      .locator('.product.selected strong')
      .first()
      .textContent()
      .catch(() => null),
    collections: await page.locator('#product-collection option').allTextContents(),
  };
  await drag(-20, 118, 20, 118);
  report.levres.newRegions = [...new Set((await strokes()).slice(afterTeint))];
  await page.screenshot({ path: `${out}/4-levres.png` });
  const total = (await strokes()).length;

  await go('Sculpter');
  report.sculpter = {
    products: await listed(),
    collections: await page.locator('#product-collection option').allTextContents(),
  };
  await go('Yeux');
  report.yeux = {
    products: await listed(),
    collections: await page.locator('#product-collection option').allTextContents(),
    toolsVisible: await page
      .getByRole('toolbar', { name: 'Outils', exact: true })
      .getByRole('button', { name: 'Déposer' })
      .isVisible(),
  };
  await go('Cheveux');
  report.backToHair = {
    step: await step(),
    strokesKept: (await strokes()).length === total,
    panelHidden: !(await page.locator('.products-panel').isVisible()),
  };
  await page.locator('.step-nav button').first().click();
  await page.waitForTimeout(500);
  report.previousFromHair = await step();
  await go('Teint');
  report.backToTeint = {
    selected: await page.locator('.product.selected strong').first().textContent(),
    strokesKept: (await strokes()).length === total,
  };
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(600);
  report.shortcutFirstProduct = {
    step: await step(),
    selected: await page
      .locator('.product.selected strong')
      .first()
      .textContent()
      .catch(() => null),
  };
  await page.screenshot({ path: `${out}/5-fin.png` });
} finally {
  report.errors = errors;
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
