// Lot 6 · favoris et teintes récentes du nuancier (shade-shortcuts-v1), bureau 1440 × 900 puis mobile 390 × 844.
// Prérequis (via Portly) : bundle `output/lot6/dist` servi par node scripts/perf-static-serve.mjs 5473 output/lot6/dist apps/web-studio/public.
// Contextes jetables : l'étude de l'utilisateur n'est ni lue ni écrite (les teintes rejoignent l'étude jetable du contexte).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5473/';
const out = 'output/lot6/shades';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const report = { url: URL, runs: [] },
  errors = [];
const ready = page =>
  page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive === true && !window.__makeupLab.arriving,
    null,
    { timeout: 120000 },
  );
const minSide = async locator => {
  const box = await locator.boundingBox();
  return Math.min(box.width, box.height);
};
try {
  for (const mobile of [false, true]) {
    const run = { mobile };
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    page.on('pageerror', e => errors.push(String(e)));
    const panel = page.locator('#studio-inspector'),
      strip = panel.locator('.shade-shortcuts');
    const openShades = async step => {
      await page.goto(new globalThis.URL(`?step=${step}`, URL).href, { waitUntil: 'domcontentloaded' });
      await ready(page);
      if (mobile) await page.locator('.mobile-nav').getByRole('button', { name: 'Maquillage' }).click();
      else if (!(await panel.isVisible())) await page.locator('.inspector-toggle').click();
      await panel.locator('.collection-swatches').waitFor();
    };
    const brushProduct = () =>
      page.evaluate(() => {
        const s = window.__makeupLab;
        return s.getProducts().find(p => p.id === s.options.productId)?.label;
      });
    await openShades('lips');
    assert.equal(await strip.count(), 0, 'aucun raccourci sur un profil vierge');
    const swatches = panel.locator('.collection-swatches button');
    const names = await swatches.allInnerTexts();
    // Deux teintes prises au pinceau : la plus récente passe en tête.
    for (const index of [1, 2]) {
      await swatches.nth(index).click();
      await page.waitForFunction(label => {
        const s = window.__makeupLab;
        return s.diagnostics().interactive && s.getProducts().find(p => p.id === s.options.productId)?.label === label;
      }, names[index].split('\n')[0]);
    }
    await strip.waitFor();
    const recent = await strip.locator('button').allInnerTexts();
    assert.deepEqual(
      recent.map(text => text.split('\n')[0].replace(/, récent$/, '')),
      [names[2], names[1]].map(text => text.split('\n')[0]),
      'récentes, la dernière en tête',
    );
    // Étoile de la fiche : favori en tête, marqué dans la grille, sans changer l'étude.
    const strokes = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    const star = panel.locator('.favorite-toggle');
    assert.ok((await minSide(star)) >= 44, 'étoile de 44 px');
    await star.click();
    assert.equal(await star.getAttribute('aria-pressed'), 'true');
    assert.match(await strip.locator('button').first().innerText(), /favori/i);
    assert.equal(
      await panel.locator('.collection-swatches .swatch-favorite').count(),
      1,
      'favori marqué dans la grille',
    );
    assert.equal(
      await page.evaluate(() => window.__makeupLab.exportLook().strokes.length),
      strokes,
      'aucun geste ajouté',
    );
    for (const button of await strip.locator('button').all())
      assert.ok((await minSide(button)) >= 44, 'raccourci de 44 px');
    await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'bureau'}-levres.png` });
    run.lips = await strip.locator('button').allInnerTexts();
    // Un raccourci reprend la teinte au pinceau ; la préférence survit au rechargement, hors look et projet.
    await openShades('lips');
    await strip.waitFor();
    const second = strip.locator('button').nth(1),
      secondName = (await second.innerText()).split('\n')[0].replace(/, (favori|récent)$/, '');
    await second.click();
    await page.waitForFunction(label => {
      const s = window.__makeupLab;
      return s.getProducts().find(p => p.id === s.options.productId)?.label === label;
    }, secondName);
    assert.equal(await second.getAttribute('aria-pressed'), 'true');
    run.picked = await brushProduct();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('makeup-lab.shades.v1')));
    assert.equal(stored.favorites.length, 1);
    assert.ok(stored.recent.length >= 2);
    assert.equal(
      JSON.stringify(await page.evaluate(() => window.__makeupLab.exportLook())).includes('shades'),
      false,
      'rien dans le look',
    );
    // Une autre étape ne montre que ses propres teintes.
    if (!mobile) {
      await page.locator('.step-rail').getByRole('button', { name: 'Teint', exact: true }).click();
      await page.waitForTimeout(300);
      if (!(await panel.isVisible())) await page.locator('.inspector-toggle').click();
      await panel.locator('.collection-swatches').waitFor();
      assert.equal(await strip.count(), 0, 'pas de teinte des lèvres à l’étape Teint');
    }
    report.runs.push(run);
    console.log(JSON.stringify(run));
    await context.close();
  }
  assert.deepEqual(errors, [], 'aucune erreur de page');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = String(error?.stack ?? error);
  report.errors = errors;
  throw error;
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log('favoris et récentes : OK');
