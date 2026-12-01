// Recette de la galerie, du brouillon et de la sauvegarde explicite dans un profil isolé.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';

const { chromium, webkit } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browserChoice = process.env.PROOF_ENGINE ?? 'chromium';
const browser =
  browserChoice === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({
        executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
        args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
      });
const mobile = process.env.MOBILE === '1',
  out = process.env.PROOF_OUT ?? 'output/lot4';
const context = await browser.newContext(
  mobile
    ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
    : { viewport: { width: 1350, height: 900 } },
);
await context.addInitScript(prefix => {
  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (name, version) => open(`${prefix}-${name}`, version);
  window.proofRead = (database, store, key) =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => {
        request.transaction.abort();
        resolve(null);
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction(store, 'readonly');
        const item = transaction.objectStore(store).get(key);
        item.onsuccess = () => resolve(item.result ?? null);
        item.onerror = () => reject(item.error);
        transaction.oncomplete = () => db.close();
      };
    });
}, `proof-${randomUUID()}`);
const page = await context.newPage(),
  errors = [];
page.on('pageerror', error => errors.push(String(error)));
const ready = async () => {
  await page.waitForFunction(
    () => window.__makeupLab?.diagnostics().error || window.__makeupLab?.diagnostics().interactive,
    null,
    { timeout: 90_000 },
  );
  assert.equal(await page.evaluate(() => window.__makeupLab.diagnostics().error), null);
};
const current = () =>
  page.evaluate(async () => {
    const item = await window.proofRead('makeup-lab-projects', 'studies', 'current');
    return item ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', item.data))].join(',') : null;
  });
async function waitFor(check, message) {
  for (let tries = 0; tries < 80; tries++) {
    if (await check()) return;
    await page.waitForTimeout(125);
  }
  throw new Error(message);
}

try {
  await mkdir(out, { recursive: true });
  await page.goto(
    (process.env.PROOF_URL ?? 'http://127.0.0.1:5278/') +
      '?step=makeup' +
      (browserChoice === 'webkit' ? '&backend=webgl' : ''),
  );
  await ready();
  await page.waitForFunction(() => window.__makeupLab.exportLook().schemaVersion === '0.21.0');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await waitFor(current, 'Sauvegarde explicite absente.');
  const explicit = await current();
  await ready();
  await page.evaluate(async () => {
    const studio = window.__makeupLab;
    const look = studio.exportLook();
    const product = look.products.find(
      product => product.allowedRegions.includes('rightCheek') && !product.browCosmetic && !product.surfaceCosmetic,
    );
    const layerId = product.id + '-rightCheek';
    look.layers.push({
      id: layerId,
      productId: product.id,
      region: 'rightCheek',
      label: product.label + ' / Joue droite',
      opacity: 1,
      visible: true,
      order: 0,
    });
    look.strokes.push({
      id: 'lot4-essai',
      layerId,
      mode: 'deposit',
      applicator: 'soft-brush',
      radiusUV: 0.055,
      load: 0.8,
      seed: 42,
      transfer: { model: 'finite-brush-v2', flow: 1 },
      material: { model: 'surface-film-v1' },
      surface: { model: 'continuous-skin-v1', layerIds: [layerId] },
      samples: [0.28, 0.3, 0.32].map((u, index) => ({
        uv: { u, v: 0.52 },
        tMs: index * 100,
        simulationTick: 0,
        pressure: 0.9,
        angleRad: 0,
      })),
    });
    await studio.load(look);
  });
  await ready();
  assert.equal(
    await page.evaluate(() => {
      const studio = window.__makeupLab;
      return studio.setLayerOpacity(studio.getLayers()[0].id, 0.67);
    }),
    true,
  );
  const painted = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  await waitFor(
    () => page.evaluate(() => window.proofRead('makeup-lab-look-library', 'entries', 'recovery')),
    'Brouillon automatique absent.',
  );
  assert.equal(await current(), explicit);
  await ready();

  const opener = page.getByRole('button', { name: 'Mes looks', exact: true }),
    gallery = page.getByRole('dialog', { name: 'Mes looks' });
  await opener.click();
  await gallery.getByText('Brouillon automatique', { exact: true }).waitFor();
  await gallery.getByLabel('Titre de la copie').fill('Rose du matin');
  await gallery.getByRole('button', { name: 'Ajouter le look ouvert' }).click();
  await gallery
    .getByRole('button', { name: 'Ouvrir Rose du matin', exact: true })
    .waitFor({ timeout: 15_000 })
    .catch(async error => {
      console.error(await gallery.innerText(), await gallery.getByLabel('Titre de la copie').inputValue(), errors);
      throw error;
    });
  await page.waitForFunction(() => document.querySelector('.library-thumbnail img')?.naturalWidth > 0);
  await gallery.getByRole('button', { name: 'Dupliquer Rose du matin', exact: true }).click();
  await gallery.getByRole('button', { name: 'Renommer Rose du matin (copie)', exact: true }).click();
  await gallery.getByLabel('Nouveau titre').fill('Rose du soir');
  await gallery.getByRole('button', { name: 'Enregistrer le titre' }).click();
  await gallery.getByRole('button', { name: 'Ouvrir Rose du soir', exact: true }).waitFor();
  await gallery.screenshot({ path: `${out}/galerie-${browserChoice}${mobile ? '-mobile' : ''}.png` });
  await gallery.getByRole('button', { name: 'Supprimer Rose du matin', exact: true }).click();
  await gallery.getByRole('button', { name: 'Annuler', exact: true }).click();
  await gallery.getByRole('button', { name: 'Supprimer Rose du matin', exact: true }).click();
  await gallery.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await gallery.getByText('Look supprimé de la galerie.', { exact: true }).waitFor();
  await gallery.getByRole('button', { name: 'Ouvrir Rose du matin', exact: true }).waitFor({ state: 'hidden' });
  await gallery.getByRole('button', { name: 'Fermer Mes looks' }).press('Escape');
  await gallery.waitFor({ state: 'hidden' });

  await page.reload();
  await ready();
  await waitFor(
    () => page.evaluate(() => window.__makeupLab.exportLook().strokes.length === 0),
    'L’étude explicite doit être chargée à la réouverture.',
  );
  await opener.click();
  await gallery.getByRole('button', { name: 'Reprendre', exact: true }).click();
  await gallery.getByRole('button', { name: 'Ouvrir le look', exact: true }).click();
  await gallery.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__makeupLab.exportLook().strokes.length), painted);
  assert.equal(await page.evaluate(() => window.__makeupLab.getLayers()[0].opacity), 0.67);
  assert.equal(await current(), explicit);
  await ready();
  await opener.click();
  await gallery.getByRole('button', { name: 'Ouvrir Rose du soir', exact: true }).click();
  await gallery.getByRole('button', { name: 'Ouvrir le look', exact: true }).click();
  await gallery.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__makeupLab.projectTitle()), 'Rose du soir');
  assert.equal(await current(), explicit);
  await ready();
  await opener.click();
  await gallery.getByRole('button', { name: 'Supprimer le brouillon' }).click();
  await gallery.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await gallery.getByText('Look supprimé de la galerie.', { exact: true }).waitFor();
  assert.equal(await gallery.getByText('Brouillon automatique', { exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => window.proofRead('makeup-lab-look-library', 'archives', 'recovery')), null);
  await gallery.getByRole('button', { name: 'Fermer Mes looks' }).click();
  assert.deepEqual(errors, []);
  const diagnostics = await page.evaluate(() => window.__makeupLab.diagnostics());
  const result = {
    browserChoice,
    mobile,
    backend: diagnostics.backend,
    paint: diagnostics.paintingBackend,
    painted,
    manualPreserved: true,
    draftRestored: true,
    thumbnail: true,
    galleryCrud: true,
  };
  await writeFile(`${out}/galerie-${browserChoice}${mobile ? '-mobile' : ''}.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally {
  await context.close();
  await browser.close();
}
