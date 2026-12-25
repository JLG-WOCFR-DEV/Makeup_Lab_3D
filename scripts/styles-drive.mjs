// Étape Styles : explication derrière « ? », préparation des produits d'un style, puis panneau des calques. Profil vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/styles');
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
  await page.goto(process.env.PROOF_URL ?? 'http://127.0.0.1:5194/?step=styles');
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
      timeout: 180000,
    });
  await ready();
  await page.waitForTimeout(2500);
  report.rail = await page.locator('.step-button .step-label').allTextContents();
  report.styles = await page.locator('.style-card h3').allTextContents();
  report.explanationHiddenAtStart = (await page.locator('.style-explanation').count()) === 0;
  await page.getByRole('button', { name: 'Afficher l’explication du style Smoky classique' }).click();
  await page.waitForTimeout(200);
  report.smokyExplanation = (await page.locator('.style-explanation').innerText()).replace(/\s+/g, ' ').slice(0, 260);
  await page.screenshot({ path: `${out}/1-styles.png` });
  const card = page.locator('.style-card', { hasText: 'Clean girl' });
  report.cleanGirlButton = await card.locator('.secondary-button').textContent();
  await card.locator('.secondary-button').click();
  await page.waitForFunction(
    () => !document.querySelector('.style-card .secondary-button')?.textContent?.includes('en cours'),
    null,
    { timeout: 120000 },
  );
  await ready();
  await page.waitForTimeout(500);
  report.notice = await page.locator('.statusbar p').textContent();
  report.cleanGirlAfter = {
    button: await card.locator('.secondary-button').textContent(),
    owned: await card.locator('.style-products li.is-owned').count(),
    total: await card.locator('.style-products li').count(),
  };
  report.stepAfterPrepare = await page.locator('.step-button[aria-current=step] .step-label').textContent();
  report.study = await page.evaluate(() => {
    const l = window.__makeupLab.exportLook();
    return {
      products: l.products.length,
      layers: l.layers.length,
      canAdd: window.__makeupLab.diagnostics().canAddProducts,
    };
  });
  await page.locator('.step-button', { hasText: 'Teint' }).click();
  await page.waitForTimeout(700);
  report.teintProducts = await page.locator('.products-panel .product strong').allTextContents();
  const layers = page.locator('details.layers-section');
  await layers.scrollIntoViewIfNeeded();
  report.layers = {
    closedAtStart: !(await layers.evaluate(node => node.open)),
    heading: (await layers.locator('summary').first().innerText()).replace(/\s+/g, ' '),
  };
  await layers.locator('summary').first().click();
  await page.waitForTimeout(200);
  report.layers.groups = await layers
    .locator('.layer-group > summary > span')
    .allInnerTexts()
    .then(list => list.map(text => text.replace(/\s+/g, ' ')));
  report.layers.groupsClosed = await layers
    .locator('.layer-group')
    .evaluateAll(nodes => nodes.every(node => !node.open));
  await layers.locator('.layer-group > summary').first().click();
  await page.waitForTimeout(200);
  report.layers.firstGroupZones = await layers
    .locator('.layer-group')
    .first()
    .locator('.layer-list li')
    .allInnerTexts();
  await page.screenshot({ path: `${out}/2-calques.png` });
} finally {
  report.errors = errors;
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
