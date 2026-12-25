// Lot 6 · attente du pinceau au démarrage (startup-progress-v1), bureau 1440 × 900 puis mobile 390 × 844.
// PROFILE=desktop|mobile, PROOF_URL (voir studio-ui.mjs).
// La coiffure est retardée de HAIR_DELAY ms (route Playwright) pour que la fenêtre entre visage et pinceau soit observable
// sur un Mac rapide. Contextes jetables : aucune étude lue ni écrite.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { DESKTOP, MOBILE, STUDIO_URL, address, goToStep, launchStudio, profiles, shot } from './studio-ui.mjs';

const DELAY = Number(process.env.HAIR_DELAY ?? 4000);
const out = 'output/lot6/startup';
await mkdir(out, { recursive: true });
const browser = await launchStudio();
const report = { url: STUDIO_URL, hairDelayMs: DELAY, runs: [] },
  errors = [];
try {
  for (const mobile of profiles()) {
    const context = await browser.newContext({
      ...(mobile ? MOBILE : DESKTOP),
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
    await page.goto(address('?step=lips'), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready === true);
    const card = page.locator('.startup-progress');
    await card.waitFor();
    assert.equal(
      await page.evaluate(() => window.__makeupLab.canMutate()),
      false,
      'gestes refusés pendant la préparation',
    );
    const run = { mobile, during: await card.innerText() };
    await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-preparation.png`);
    // Pendant l'attente : choisir une étape, puis une teinte qui n'est pas encore dans la trousse.
    await goToStep(page, 'Teint');
    await page.locator('#studio-inspector .collection-swatches').first().waitFor();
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
    await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-pret.png`);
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
