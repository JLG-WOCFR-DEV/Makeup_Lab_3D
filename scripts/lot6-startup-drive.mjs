// Lot 6 · attente du pinceau au démarrage (startup-progress-v1), bureau 1440 × 900 puis mobile 390 × 844.
// Prérequis (via Portly) : bundle `output/lot6/dist` servi par node scripts/perf-static-serve.mjs 5473 output/lot6/dist apps/web-studio/public.
// La coiffure est retardée de HAIR_DELAY ms (route Playwright) pour que la fenêtre entre visage et pinceau soit observable
// sur un Mac rapide. Contextes jetables : aucune étude lue ni écrite.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5473/';
const DELAY = Number(process.env.HAIR_DELAY ?? 4000);
const out = 'output/lot6/startup';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const report = { url: URL, hairDelayMs: DELAY, runs: [] },
  errors = [];
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    await context.route(/\/makeup-neutral\/hair\/.+\.glb(\.gzbin)?$/, async route => {
      await new Promise(resolve => setTimeout(resolve, DELAY));
      await route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    page.on('pageerror', e => errors.push(String(e)));
    // Journal des phases, relevé dans la page à chaque image.
    await page.addInitScript(() => {
      const log = (window.__startupLog = []),
        t0 = performance.now();
      const tick = () => {
        const s = window.__makeupLab?.diagnostics(),
          card = document.querySelector('.startup-progress');
        const entry =
          s &&
          [
            s.ready,
            !!s.completingStartup,
            !!s.preparingShaders,
            s.interactive,
            card ? card.querySelector('progress').value : -1,
            card?.querySelector('.startup-progress-title span:last-child')?.textContent ?? '',
          ].join('|');
        if (entry && entry !== log.at(-1)?.entry) log.push({ t: Math.round(performance.now() - t0), entry });
        if (!s?.interactive || log.length < 3) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto(new globalThis.URL('?step=lips', URL).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready === true);
    const card = page.locator('.startup-progress');
    await card.waitFor();
    assert.equal(
      await page.evaluate(() => window.__makeupLab.canMutate()),
      false,
      'gestes refusés pendant la préparation',
    );
    const run = { mobile, during: await card.innerText() };
    await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'bureau'}-preparation.png` });
    // Pendant l'attente : choisir une étape, puis une teinte qui n'est pas encore dans la trousse.
    if (mobile) {
      await page.locator('.mobile-nav').getByRole('button', { name: 'Maquillage' }).click();
      await page.locator('.mobile-panel-heading select').selectOption('complexion');
    } else {
      await page.locator('.step-rail').getByRole('button', { name: 'Teint', exact: true }).click();
      await page.locator('#studio-inspector .collection-swatches').waitFor();
    }
    const swatches = page.locator('#studio-inspector .collection-swatches button');
    await swatches.first().waitFor();
    const owned = await page.evaluate(() => window.__makeupLab.getProducts().map(p => p.label));
    const names = (await swatches.allInnerTexts()).map(text => text.split('\n')[0].trim());
    const index = names.findIndex(name => !owned.includes(name));
    assert.ok(index >= 0, 'une teinte hors trousse');
    assert.equal(await swatches.nth(index).isDisabled(), false, 'teintes choisissables pendant la préparation');
    assert.equal(
      await page.evaluate(() => window.__makeupLab.diagnostics().interactive),
      false,
      'choix fait avant le pinceau',
    );
    // Un geste sur le visage pendant la préparation reste refusé par le studio (règles existantes).
    const strokes = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    await swatches.nth(index).click();
    await page
      .locator('.statusbar')
      .getByText(/retenu/)
      .waitFor();
    run.queued = names[index];
    if (!mobile) {
      const stage = await page.locator('.stage').boundingBox();
      await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height * 0.55);
      await page.mouse.down();
      await page.mouse.move(stage.x + stage.width / 2 + 40, stage.y + stage.height * 0.55, { steps: 6 });
      await page.mouse.up();
    }
    await page.waitForFunction(() => window.__makeupLab.diagnostics().interactive === true, null, { timeout: 120000 });
    await page.waitForFunction(label => {
      const s = window.__makeupLab;
      return s.getProducts().find(p => p.id === s.options.productId)?.label === label;
    }, names[index]);
    assert.equal(
      await page.evaluate(() => window.__makeupLab.exportLook().strokes.length),
      strokes,
      'aucun geste pendant la préparation',
    );
    await card.waitFor({ state: 'detached' });
    run.log = await page.evaluate(() => window.__startupLog);
    const values = run.log.map(entry => Number(entry.entry.split('|')[4])).filter(value => value >= 0);
    assert.deepEqual(
      values,
      [...values].sort((a, b) => a - b),
      'progression croissante',
    );
    const t = flag => run.log.find(entry => entry.entry.split('|')[flag] === 'true')?.t;
    run.faceMs = t(0);
    run.brushMs = t(3);
    assert.ok(run.brushMs - run.faceMs >= DELAY * 0.8, 'fenêtre de préparation observée');
    assert.ok(
      run.log.some(entry => /coiffure/i.test(entry.entry)) &&
        run.log.some(entry => /Rendu et pinceau/.test(entry.entry)),
      'étapes nommées',
    );
    await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'bureau'}-pret.png` });
    report.runs.push(run);
    console.log(
      JSON.stringify({ mobile, faceMs: run.faceMs, brushMs: run.brushMs, queued: run.queued, steps: run.log.length }),
    );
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
console.log('attente du pinceau : OK');
