// Lot 6 · réglages Simple / Avancé (render-detail-v1), bureau 1440 × 900 puis mobile 390 × 844.
// Contextes jetables, aucune étude lue ni écrite. PROFILE=desktop|mobile, PROOF_URL (voir studio-ui.mjs).
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  DESKTOP,
  MOBILE,
  STUDIO_URL,
  address,
  goToStep,
  interactive as ready,
  launchStudio,
  profiles,
  shot,
} from './studio-ui.mjs';

const out = 'output/lot6/render-detail';
await mkdir(out, { recursive: true });
const browser = await launchStudio();
const report = { url: STUDIO_URL, runs: [] },
  errors = [];
// Réglages du studio que le masquage ne doit jamais changer.
const WATCHED = [
  'hairShading',
  'hairFibres',
  'hairFibreMode',
  'hairRoughness',
  'skinDetails',
  'skinShading',
  'skinSubsurface',
  'eyeShading',
  'tearModel',
  'pigmentModel',
  'toneMapping',
  'ambientOcclusion',
  'faceMotion',
  'eyelashes',
  'vitiligo',
];
const watched = page =>
  page.evaluate(keys => {
    const o = window.__makeupLab.options;
    return JSON.stringify(Object.fromEntries(keys.map(k => [k, o[k] ?? null])));
  }, WATCHED);
const labels = page =>
  page
    .locator('.render-dials')
    .innerText()
    .then(text =>
      text
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean),
    );
try {
  for (const mobile of profiles()) {
    const run = { mobile, steps: {} };
    const context = await browser.newContext({
      ...(mobile ? MOBILE : DESKTOP),
    });
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(address('?step=hair'), { waitUntil: 'domcontentloaded' });
    await ready(page);
    const toggle = page.getByRole('group', { name: 'Niveau des réglages' });
    const baseline = await watched(page);
    for (const [step, label, expert] of [
      ['hair', 'Cheveux', 'Qualité'],
      ['face', 'Visage', 'Détails de peau'],
      ['lashes', 'Cils', 'Épaisseur · %'],
      ['lighting', 'Éclairage', 'Rendu des couleurs'],
      ['render', 'Rendu', 'Composition'],
    ]) {
      await goToStep(page, label);
      await page.waitForTimeout(400);
      await toggle.waitFor();
      for (const button of await toggle.getByRole('button').all())
        assert.ok((await button.boundingBox()).height >= 44, `${label} : cible de 44 px`);
      assert.equal(
        await toggle.getByRole('button', { name: 'Simple' }).getAttribute('aria-pressed'),
        'true',
        `${label} : Simple par défaut`,
      );
      const simple = await labels(page);
      assert.ok(!simple.some(text => text.includes(expert)), `${label} : ${expert} masqué en Simple`);
      if (step === 'render') {
        assert.equal(await page.locator('#view-mode').count(), 0, 'vues techniques masquées');
        assert.equal(await page.locator('.atlas-section').isVisible(), false, 'atlas masqué');
      }
      await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-${step}-simple.png`);
      await toggle.getByRole('button', { name: 'Avancé' }).click();
      await page.waitForTimeout(300);
      const advanced = await labels(page);
      assert.ok(
        advanced.some(text => text.includes(expert)),
        `${label} : ${expert} visible en Avancé`,
      );
      if (step === 'render') {
        await page.locator('#view-mode').waitFor();
        assert.equal(await page.locator('.atlas-section').isVisible(), true, 'atlas visible');
      }
      assert.equal(await watched(page), baseline, `${label} : basculer ne change aucune valeur`);
      run.steps[step] = { simple: simple.length, advanced: advanced.length };
      await toggle.getByRole('button', { name: 'Simple' }).click();
      await page.waitForTimeout(300);
      assert.equal(await watched(page), baseline, `${label} : retour en Simple sans changement`);
    }
    // Une valeur experte choisie en Avancé reste appliquée en Simple, puis après rechargement.
    await toggle.getByRole('button', { name: 'Avancé' }).click();
    const row = page.locator('.render-dials .dialkit-select-row', { hasText: 'Composition' });
    await row.locator('.dialkit-select-trigger').click();
    await page.locator('.dialkit-select-option', { hasText: 'Superposition · historique' }).click();
    await page.waitForFunction(() => window.__makeupLab.options.pigmentModel === 'alpha');
    await toggle.getByRole('button', { name: 'Simple' }).click();
    await page.waitForTimeout(500);
    assert.equal(
      await page.evaluate(() => window.__makeupLab.options.pigmentModel),
      'alpha',
      'composition gardée en Simple',
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
    assert.equal(
      await page.evaluate(() => window.__makeupLab.options.pigmentModel),
      'alpha',
      'composition gardée après rechargement',
    );
    assert.equal(await page.evaluate(() => localStorage.getItem('makeup-lab.render-detail.v1')), 'simple');
    run.preserved = 'pigmentModel=alpha';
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
console.log('réglages Simple / Avancé : OK');
