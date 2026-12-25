// Confiance dans le geste : un glisser traversant plusieurs zones s'annule et se rétablit en une action, l'attente est
// annoncée comme une annulation, et peindre pendant la vue « avant » ramène au maquillage. Profil Chrome vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/gesture-trust'),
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
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
      timeout: 180000,
    });
  await ready();
  await page.waitForTimeout(2500);
  report.backend = await page.evaluate(() => window.__makeupLab.diagnostics().backend);
  // Toute annonce affichée sur la scène est conservée, même brève.
  await page.evaluate(() => {
    window.__stageTexts = [];
    new MutationObserver(() => {
      for (const node of document.querySelectorAll('.stage-message strong, .stage-progress')) {
        const text = node.textContent;
        if (!window.__stageTexts.includes(text)) window.__stageTexts.push(text);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const box = await page.locator('.stage canvas').first().boundingBox();
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const ids = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.map(s => s.id));
  const layersOf = () =>
    page.evaluate(() => {
      const look = window.__makeupLab.exportLook();
      return look.strokes.map(s => look.layers.find(l => l.id === s.layerId).region);
    });
  const drag = async (x0, y0, x1, y1) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let i = 1; i <= 60; i++) {
      await page.mouse.move(x0 + ((x1 - x0) * i) / 60, y0 + ((y1 - y0) * i) / 60);
      await page.waitForTimeout(8);
    }
    await page.mouse.up();
    await page.waitForTimeout(400);
    await ready();
  };
  report.product = await page.locator('.product.selected').first().textContent();
  report.hint = await page.locator('.material-note p').textContent();

  // 1. Un premier geste court, puis un glisser d'une joue à l'autre : plusieurs calques, un seul appui.
  await drag(cx - 60, cy + 40, cx - 90, cy + 20);
  const first = await ids();
  await drag(cx - 110, cy + 30, cx + 110, cy + 30);
  const crossed = await ids();
  report.firstStrokes = first.length;
  report.crossingStrokes = crossed.length - first.length;
  report.crossingRegions = (await layersOf()).slice(first.length);
  await page.screenshot({ path: `${out}/1-glisser.png` });
  await page.getByRole('button', { name: 'Annuler la dernière action' }).click();
  await page.waitForTimeout(300);
  await ready();
  const undone = await ids();
  report.undoRemovesWholeDrag = JSON.stringify(undone) === JSON.stringify(first);
  await page.screenshot({ path: `${out}/2-annule.png` });
  await page.getByRole('button', { name: 'Rétablir la dernière action' }).click();
  await page.waitForTimeout(300);
  await ready();
  report.redoRestoresWholeDrag = JSON.stringify(await ids()) === JSON.stringify(crossed);
  report.canRedoAfter = await page.evaluate(() => window.__makeupLab.diagnostics().canRedo);
  await page.getByRole('button', { name: 'Annuler la dernière action' }).click();
  await page.waitForTimeout(300);
  await ready();
  await page.getByRole('button', { name: 'Annuler la dernière action' }).click();
  await page.waitForTimeout(300);
  await ready();
  report.strokesAfterTwoUndos = (await ids()).length;
  report.stageTexts = await page.evaluate(() => window.__stageTexts);

  // 2. Peindre pendant la vue « avant ».
  await page.getByRole('combobox', { name: 'Affichage du maquillage' }).selectOption('before');
  await page.waitForTimeout(400);
  report.beforePressed = String(
    (await page.getByRole('combobox', { name: 'Affichage du maquillage' }).inputValue()) === 'before',
  );
  await page.screenshot({ path: `${out}/3-avant.png` });
  await drag(cx - 60, cy + 40, cx - 100, cy + 10);
  report.strokesPaintedInBefore = (await ids()).length;
  report.beforePressedAfterPaint = String(
    (await page.getByRole('combobox', { name: 'Affichage du maquillage' }).inputValue()) === 'before',
  );
  report.studioBeforeAfterPaint = await page.evaluate(() => window.__makeupLab.options?.before ?? null);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/4-apres-peinture.png` });
} finally {
  report.errors = errors;
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
