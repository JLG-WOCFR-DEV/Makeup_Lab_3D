// Vitiligo et niveau graphique : rendu réel par préférences locales, profil Chrome vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/vitiligo-graphics'),
  url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/?step=face';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = { cases: {} };
const errors = [];
const cases = [
  ['0-sans', {}],
  ['1-vitiligo', { 'makeup-lab.vitiligo.v1': { enabled: true } }],
  ['2-vitiligo-etendu', { 'makeup-lab.vitiligo.v1': { enabled: true, coverage: 0.75, softness: 0.5, symmetry: 1 } }],
  ['3-vitiligo-vivian', { 'makeup-lab.vitiligo.v1': { enabled: true, coverage: 0.5 }, 'makeup-lab.face.v1': 'vivian' }],
  ['4-graphismes-bas', { 'makeup-lab.graphics.v1': 'low' }],
  ['5-graphismes-moyen', { 'makeup-lab.graphics.v1': 'medium' }],
];
try {
  for (const [name, storage] of cases) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await context.addInitScript(entries => {
      for (const [key, value] of Object.entries(entries))
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }, storage);
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${name}: ${e}`));
    await page.goto(url);
    await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready, null, { timeout: 180000 });
    await page.waitForTimeout(6000);
    const d = await page.evaluate(() => {
      const s = window.__makeupLab.diagnostics();
      return {
        face: s.metahumanFace,
        dpr: s.dpr,
        resolution: s.resolution,
        fibres: s.hairFibreCount,
        skinShading: s.skinShadingEnabled,
        fps: Math.round(s.fps),
        p95: Math.round(s.p95FrameMs * 10) / 10,
      };
    });
    d.groups = await page
      .locator('.render-dials')
      .innerText()
      .then(text => ['Vitiligo', 'Graphismes', 'Taches de rousseur'].filter(label => text.includes(label)));
    const box = await page.locator('.stage canvas').first().boundingBox();
    await page.screenshot({
      path: `${out}/${name}.png`,
      clip: { x: box.x + box.width / 2 - 230, y: box.y + box.height / 2 - 250, width: 460, height: 500 },
    });
    report.cases[name] = d;
    await context.close();
  }
  // Réglage par l'interface : activer le vitiligo à l'étape Visage, puis choisir « Bas » à l'étape Rendu.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => errors.push(`ui: ${e}`));
  await page.goto(url);
  await page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
    null,
    { timeout: 180000 },
  );
  await page.waitForTimeout(3000);
  const folder = page.locator('.render-dials').getByText('Vitiligo', { exact: true }).first();
  await folder.scrollIntoViewIfNeeded();
  report.ui = { vitiligoFolder: await folder.isVisible() };
  await page.locator('.step-button', { hasText: 'Rendu' }).click();
  await page.waitForTimeout(800);
  report.ui.graphicsFolder = await page
    .locator('.render-dials')
    .getByText('Graphismes', { exact: true })
    .first()
    .isVisible();
  report.ui.graphicsHint = await page.locator('#graphics-hint').textContent();
  await page.screenshot({ path: `${out}/6-rendu.png` });
} finally {
  report.errors = errors;
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
