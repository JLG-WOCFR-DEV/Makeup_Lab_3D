// Lot 6 · accueil de la première ouverture (welcome-v1), bureau 1440 × 900 puis mobile 390 × 844.
// PROFILE=desktop|mobile, PROOF_URL (voir studio-ui.mjs).
// Contextes jetables : l'étude de l'utilisateur n'est ni lue ni écrite ; la galerie n'est créée que dans un contexte d'essai.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  DESKTOP,
  MOBILE,
  STUDIO_URL,
  address,
  currentStep,
  launchStudio,
  moreItem,
  profiles,
  shot,
} from './studio-ui.mjs';

const out = 'output/lot6/welcome';
await mkdir(out, { recursive: true });
const browser = await launchStudio();
const report = { url: STUDIO_URL, runs: [] },
  errors = [];
const KEY = 'makeup-lab.welcome.v1';
const size = async locator => {
  const box = await locator.boundingBox();
  return box && Math.min(box.width, box.height);
};
async function open(mobile, path = '') {
  const context = await browser.newContext({
    ...(mobile ? MOBILE : DESKTOP),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror', e => errors.push(String(e)));
  const start = Date.now();
  await page.goto(address(path), { waitUntil: 'domcontentloaded' });
  return { context, page, start };
}
const ready = page =>
  page.waitForFunction(() => window.__makeupLab?.diagnostics().ready === true, null, { timeout: 120000 });
try {
  for (const mobile of profiles()) {
    const run = { mobile };
    // 1. Première ouverture : la carte apparaît pendant la préparation et ne couvre pas le centre de la scène.
    let { context, page, start } = await open(mobile);
    let card = page.locator('.welcome-card');
    await card.waitFor();
    run.cardMs = Date.now() - start;
    run.cardBeforeFace = !(await page.evaluate(() => window.__makeupLab?.diagnostics().ready === true));
    await ready(page);
    run.faceMs = Date.now() - start;
    assert.equal(await card.getByRole('button', { name: /Reprendre mon look/ }).count(), 0, 'pas de reprise sans look');
    const centre = await page.evaluate(() => {
      const r = document.querySelector('.stage').getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * 0.45);
      return !!el?.closest('.welcome-card');
    });
    assert.equal(centre, false, 'le centre du visage reste libre');
    assert.equal(
      await page.evaluate(() => document.activeElement?.closest('.welcome-card') ?? null),
      null,
      'aucun vol de focus',
    );
    for (const button of await card.getByRole('button').all()) assert.ok((await size(button)) >= 44, 'cibles de 44 px');
    const rect = await card.evaluate(el => el.getBoundingClientRect().toJSON()),
      view = page.viewportSize();
    assert.ok(rect.left >= 0 && rect.right <= view.width && rect.bottom <= view.height, 'carte dans l’écran');
    await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-accueil.png`);
    // 2. Maquillage libre : étape Teint, choix mémorisé, carte fermée.
    await card.getByRole('button', { name: /Maquillage libre/ }).click();
    await card.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(k => localStorage.getItem(k), KEY), 'free');
    assert.equal(await currentStep(page), 'complexion');
    if (!mobile)
      assert.equal(
        await page
          .locator('.step-rail [aria-current="step"]')
          .innerText()
          .then(t => t.trim().endsWith('Teint')),
        true,
        'étape Teint',
      );
    run.free = 'Teint';
    await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-libre.png`);
    // 3. Jamais réaffichée seule ; le bouton Accueil la rouvre ; Échap la referme.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
    assert.equal(await card.count(), 0, 'pas de nouvel affichage après un choix');
    const reopen = await moreItem(page, 'Revoir l’accueil');
    assert.ok((await size(reopen)) >= 44, 'entrée Revoir l’accueil de 44 px');
    await reopen.click();
    await card.waitFor();
    await card.getByRole('button', { name: /Partir d’un style/ }).focus();
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(k => localStorage.getItem(k), KEY), 'closed');
    await context.close();
    // 4. Partir d'un style : étape Styles.
    ({ context, page } = await open(mobile));
    card = page.locator('.welcome-card');
    await card.waitFor();
    await card.getByRole('button', { name: /Partir d’un style/ }).click();
    await page.waitForFunction(() => localStorage.getItem('makeup-lab.step.v1') === 'styles');
    if (!mobile) await page.locator('.step-rail [aria-current="step"]', { hasText: 'Styles' }).waitFor();
    if (mobile) await page.locator('#studio-inspector .styles-panel').waitFor();
    else await page.locator('#studio-inspector').getByRole('heading', { name: 'Les styles' }).waitFor();
    run.style = 'Styles';
    await context.close();
    // 5. Reprendre mon look : visible seulement si la galerie (contexte d'essai) contient un look ; ouvre Mes looks.
    ({ context, page } = await open(mobile, '?step=face'));
    card = page.locator('.welcome-card');
    await ready(page);
    assert.equal(await card.count(), 0, 'une adresse d’étape passe l’accueil');
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('makeup-lab-look-library', 1);
          request.onupgradeneeded = () => {
            request.result.createObjectStore('entries', { keyPath: 'id' });
            request.result.createObjectStore('archives');
          };
          request.onsuccess = () => {
            const db = request.result,
              tx = db.transaction('entries', 'readwrite');
            tx.objectStore('entries').put({
              id: `proof-${crypto.randomUUID()}`,
              title: 'Look d’essai',
              savedAt: Date.now(),
            });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
          request.onerror = () => reject(request.error);
        }),
    );
    await page.goto(address(), { waitUntil: 'domcontentloaded' });
    const resume = card.getByRole('button', { name: /Reprendre mon look/ });
    await resume.waitFor();
    await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-reprendre.png`);
    await resume.click();
    await page.getByRole('dialog', { name: /Mes looks/ }).waitFor();
    run.resume = 'Mes looks';
    assert.equal(await page.evaluate(k => localStorage.getItem(k), KEY), 'resume');
    await context.close();
    report.runs.push(run);
    console.log(JSON.stringify(run));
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
console.log('accueil : OK');
