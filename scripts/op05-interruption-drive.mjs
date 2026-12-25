// OP-05 · interruption du rendu — vérifié dans le vrai studio, IndexedDB réel, contexte Chrome jetable :
// 1. sans WebGPU (`navigator.gpu` absent) et adaptateur nul : message explicite, aucun studio partiel ;
// 2. perte du GPU pendant un appui : carte « Le rendu est interrompu » avec l'heure du dernier brouillon validé,
//    brouillon figé (aucune écriture après la perte), gestes JSON exportables, puis réouverture du brouillon dans un
//    nouvel onglet avec les mêmes champs au bit près que l'état validé ;
// 3. 20 gestes, 5 annulations, 5 rétablissements, export .makeup puis réimport : champs et journal identiques.
// Prérequis : serveur Vite du studio via Portly (PROOF_URL, par défaut http://localhost:5194/). Aucune capture d'écran.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://localhost:5194/';
const only = process.env.PART ?? 'all';
const root = `/@fs${process.cwd()}`;
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const results = {};

async function settle(page) {
  await page.waitForFunction(
    () => {
      const lab = window.__makeupLab;
      return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
    },
    null,
    { timeout: 300_000 },
  );
}

/** Aides installées dans la page : produit, attentes, empreinte des champs et lecture du brouillon. */
async function prepare(page) {
  assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.error), null);
  await page.evaluate(async root => {
    const domain = await import(`${root}/packages/domain/src/index.ts`),
      archive = await import(`${root}/packages/project-io/src/archive.ts`),
      library = await import(`${root}/apps/web-studio/src/look-library-storage.ts`),
      lab = window.__makeupLab;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const calm = async () => {
      for (let i = 0; i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders); i++) await wait(20);
    };
    const digest = async view =>
      [...new Uint8Array(await crypto.subtle.digest('SHA-256', view))]
        .slice(0, 8)
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    window.__op05 = {
      wait,
      calm,
      /** Empreinte des champs exacts (scalaire, matière, réserve de l'outil) et taille du journal. */
      fields: async project => {
        project ??= await lab.captureProject();
        const { checkpoint, look } = project;
        return {
          strokes: look.strokes.length,
          scalar: await digest(checkpoint.scalar),
          material: await digest(checkpoint.material),
          brush: checkpoint.brush ? await digest(checkpoint.brush.values) : null,
        };
      },
      encode: async () => archive.encodeProject(await lab.captureProject()),
      reopen: async bytes => {
        await calm();
        const project = await archive.decodeProject(bytes);
        await lab.withProjectIO(() => lab.loadProject(project));
        await calm();
      },
      recovery: async () => {
        const looks = await library.listLibraryLooks();
        const entry = looks.find(look => look.id === 'recovery');
        if (!entry) return null;
        const bytes = await library.readLibraryLook(entry);
        return { savedAt: entry.savedAt, bytes: bytes ? new Uint8Array(bytes) : null };
      },
    };
    const product = domain.skinApplicationProduct(domain.catalogEntry('blush-rose').product);
    if (!lab.exportLook().products.some(entry => entry.id === product.id)) await lab.addProduct(product);
    await calm();
    lab.setOptions({ ...lab.options, productId: product.id, tool: 'deposit', view: 'material', radius: 0.03 });
    lab.view('front');
    await wait(600);
  }, root);
}

async function open(context, query = '?step=makeup') {
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`${url}${query}`);
  await settle(page);
  return { page, errors };
}

let row = 0;
async function points(page) {
  const v = 0.44 + 0.02 * (row++ % 6);
  // Le premier geste referme le tiroir, puis le visage se recentre : viser une fois la vue posée.
  await page.waitForFunction(() => {
    const { inset, target } = window.__makeupLab.viewState();
    return Math.abs(inset.right - target.right) < 1 && Math.abs(inset.bottom - target.bottom) < 1;
  });
  const list = await page.evaluate(
    v =>
      Array.from({ length: 8 }, (_, i) => window.__makeupLab.screenPoint({ u: 0.26 + i * 0.006, v }, 'skin')).filter(
        Boolean,
      ),
    v,
  );
  assert.ok(list.length >= 6, `points écran ${list.length}`);
  return list;
}
/** Un glisser réel au pointeur sur la joue. */
async function stroke(page) {
  const list = await points(page);
  const before = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  await page.mouse.move(list[0].x, list[0].y);
  await page.waitForTimeout(80);
  await page.mouse.down();
  for (const point of list.slice(1)) await page.mouse.move(point.x, point.y, { steps: 3 });
  await page.mouse.up();
  await page
    .waitForFunction(n => window.__makeupLab.exportLook().strokes.length > n, before, { timeout: 60_000 })
    .catch(async error => {
      const state = await page.evaluate(() => {
        const lab = window.__makeupLab;
        return {
          error: lab.snapshot.error,
          canMutate: lab.canMutate(),
          refusal: lab.refusal?.(),
          tool: lab.options.tool,
          product: lab.options.productId,
          hover: lab.snapshot.hover,
          strokes: lab.exportLook().strokes.length,
        };
      });
      throw new Error(`geste non enregistré : ${JSON.stringify(state)} · ${error.message.split('\n')[0]}`);
    });
  await page.evaluate(() => window.__op05.calm());
}
const draftState = page => page.evaluate(() => document.querySelector('.draft-status')?.dataset.state ?? 'none');

// 1 · Sans WebGPU, adaptateur nul, et modèle incomplet / réseau coupé (A06 + A08).
if (only === 'all' || only === 'startup') {
  for (const [name, patch] of [
    [
      'sans-webgpu',
      () => {
        delete Navigator.prototype.gpu;
      },
    ],
    [
      'adaptateur-nul',
      () => {
        if (globalThis.GPU) GPU.prototype.requestAdapter = async () => null;
      },
    ],
  ]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.addInitScript(patch);
    const { page, errors } = await open(context, '?step=makeup');
    const state = await page.evaluate(() => ({
      error: window.__makeupLab?.snapshot?.error ?? null,
      card: document.querySelector('.stage-message.error p')?.textContent ?? null,
      actions: [...document.querySelectorAll('.stage-message.error button')].map(b => b.textContent),
      ready: !!window.__makeupLab?.snapshot?.ready,
    }));
    assert.match(state.error ?? '', /WebGPU/, `${name} : ${state.error}`);
    assert.equal(state.card, state.error);
    assert.ok(state.actions.includes('Recharger le studio') && state.actions.includes('Exporter le diagnostic'));
    assert.ok(!state.ready);
    results[name] = { message: state.error, pageErrors: errors.length };
    await context.close();
  }

  // Modèle incomplet / réseau coupé : GLB de l'avatar avorté + export diagnostic expurgé.
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    await context.route('**/assets/avatars/**/*.glb', route => route.abort('failed'));
    const { page, errors } = await open(context, '?step=makeup');
    const state = await page.evaluate(() => ({
      error: window.__makeupLab?.snapshot?.error ?? null,
      actions: [...document.querySelectorAll('.stage-message.error button')].map(b => b.textContent),
      ready: !!window.__makeupLab?.snapshot?.ready,
    }));
    assert.ok(state.error && !state.ready);
    assert.ok(state.actions.includes('Recharger le studio') && state.actions.includes('Exporter le diagnostic'));
    const [diagDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.stage-message.error').getByRole('button', { name: 'Exporter le diagnostic' }).click(),
    ]);
    const diagRaw = await readFile(await diagDl.path(), 'utf8');
    const diag = JSON.parse(diagRaw);
    assert.equal(diag.format, 'makeup-diagnostic-v1');
    assert.ok(diag.errors.studioError);
    assert.ok(!diagRaw.includes('faceProfile') && !diagRaw.includes('/Users/'));
    results['modele-incomplet'] = { error: diag.errors.studioError, pageErrors: errors.length };
    await context.close();
  }
}

// 2 · Perte du GPU pendant un appui, puis réouverture du dernier brouillon validé.
if (only === 'all' || only === 'loss') {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    acceptDownloads: true,
  });
  const { page, errors } = await open(context);
  await prepare(page);
  for (let i = 0; i < 3; i++) await stroke(page);
  await page.waitForFunction(() => document.querySelector('.draft-status')?.dataset.state === 'idle', null, {
    timeout: 60_000,
  });
  // Dernier état certain : brouillon validé, identique à l'étude affichée.
  const validated = await page.evaluate(() => window.__op05.fields());
  const stored = await page.evaluate(async () => (await window.__op05.recovery())?.savedAt ?? null);
  assert.ok(stored);
  // Appui en cours (geste absent du brouillon, qui ne doit pas être promis), puis perte du périphérique.
  const list = await points(page);
  await page.mouse.move(list[0].x, list[0].y);
  await page.mouse.down();
  await page.mouse.move(list[2].x, list[2].y, { steps: 3 });
  await page.evaluate(() => window.__makeupLab.renderer.backend.device.destroy());
  await page.mouse.move(list[4].x, list[4].y, { steps: 3 });
  await page.mouse.up();
  await page.waitForFunction(() => !!window.__makeupLab.snapshot.error, null, { timeout: 30_000 });
  await page.waitForFunction(() => document.querySelector('.draft-status')?.dataset.state === 'interrupted', null, {
    timeout: 10_000,
  });
  const card = await page.evaluate(() => ({
    error: window.__makeupLab.snapshot.error,
    draft: document.querySelector('.stage-error-draft')?.textContent ?? '',
    actions: [...document.querySelectorAll('.stage-message.error button')].map(b => b.textContent),
    indicator: document.querySelector('.draft-status span')?.firstChild?.textContent ?? '',
  }));
  assert.match(card.error, /GPU/);
  assert.match(card.draft, /Les gestes suivants n’y sont pas/);
  assert.match(card.draft, /Mes looks/);
  assert.match(card.indicator, /^Dernier brouillon à \d\d:\d\d$/);
  assert.deepEqual(card.actions, ['Recharger le studio', 'Exporter les gestes', 'Exporter le diagnostic']);
  // Aucune écriture après la perte, même après le délai calme et une nouvelle tentative.
  await page.waitForTimeout(4000);
  assert.equal(await page.evaluate(async () => (await window.__op05.recovery())?.savedAt ?? null), stored);
  assert.equal(await draftState(page), 'interrupted');
  // Gestes JSON et diagnostic expurgé encore exportables.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.stage-message.error').getByRole('button', { name: 'Exporter les gestes' }).click(),
  ]);
  const look = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.ok(look.strokes.length >= 3, `gestes exportés ${look.strokes.length}`);
  const [diagDl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.stage-message.error').getByRole('button', { name: 'Exporter le diagnostic' }).click(),
  ]);
  const diagRaw = await readFile(await diagDl.path(), 'utf8');
  const diag = JSON.parse(diagRaw);
  assert.equal(diag.format, 'makeup-diagnostic-v1');
  assert.equal(diag.session.draftState, 'interrupted');
  assert.ok(diag.session.strokesCount >= 3);
  assert.ok(!diag.errors.studioError.includes('..'));
  assert.ok(!diagRaw.includes('faceProfile') && !diagRaw.includes('products') && !diagRaw.includes('/Users/'));
  // Nouvel onglet, même profil : le brouillon validé se rouvre avec les mêmes champs.
  await page.close();
  const second = await open(context);
  await prepare(second.page);
  const reopened = await second.page.evaluate(async () => {
    const draft = await window.__op05.recovery();
    await window.__op05.reopen(draft.bytes);
    return window.__op05.fields();
  });
  assert.deepEqual(reopened, validated);
  results.perte = {
    error: card.error,
    draftDetail: card.draft.trim(),
    exportedStrokes: look.strokes.length,
    validated,
    reopened,
    pageErrors: errors.length + second.errors.length,
  };
  await context.close();
}

// 3 · 20 gestes, 5 annulations, 5 rétablissements, export .makeup puis réimport.
if (only === 'all' || only === 'history') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const { page, errors } = await open(context);
  await prepare(page);
  for (let i = 0; i < 20; i++) await stroke(page);
  const painted = await page.evaluate(() => window.__op05.fields());
  await page.evaluate(async () => {
    const lab = window.__makeupLab;
    for (let i = 0; i < 5; i++) {
      await window.__op05.calm();
      await lab.undo();
    }
  });
  const undone = await page.evaluate(() => window.__op05.fields());
  await page.evaluate(async () => {
    const lab = window.__makeupLab;
    for (let i = 0; i < 5; i++) {
      await window.__op05.calm();
      await lab.redo();
    }
  });
  const redone = await page.evaluate(() => window.__op05.fields());
  assert.deepEqual(redone, painted);
  assert.ok(undone.strokes < painted.strokes);
  const reimported = await page.evaluate(async () => {
    const bytes = await window.__op05.encode();
    await window.__op05.reopen(bytes);
    return { ...(await window.__op05.fields()), bytes: bytes.length };
  });
  const { bytes, ...fields } = reimported;
  assert.deepEqual(fields, painted);
  results.historique = { painted, undone, redone, reimportedBytes: bytes, pageErrors: errors.length };
  await context.close();
}

// 4 · Perte du GPU pendant export .makeup, import .makeup et rejeu (A07).
if (only === 'all' || only === 'loss-ops') {
  const opResults = {};
  // 4a. Perte pendant export (captureProject).
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const { page, errors } = await open(context);
    await prepare(page);
    for (let i = 0; i < 2; i++) await stroke(page);
    await page.waitForFunction(() => document.querySelector('.draft-status')?.dataset.state === 'idle', null, {
      timeout: 60_000,
    });
    const out = await page.evaluate(async () => {
      const lab = window.__makeupLab;
      const job = lab.captureProject().then(
        () => ({ rejected: false }),
        err => ({ rejected: true, message: err instanceof Error ? err.message : String(err) }),
      );
      lab.renderer.backend.device.destroy();
      const res = await job;
      return { res, strokes: lab.exportLook().strokes.length };
    });
    assert.ok(out.res.rejected, 'captureProject doit rejeter après perte GPU');
    assert.equal(out.strokes, 2);
    await page.waitForFunction(() => !!window.__makeupLab.snapshot.error, null, { timeout: 10_000 });
    await page.waitForFunction(() => document.querySelector('.draft-status')?.dataset.state === 'interrupted', null, {
      timeout: 10_000,
    });
    opResults.exportLoss = { ...out, pageErrors: errors.length };
    await context.close();
  }
  // 4b. Perte pendant import (loadProject).
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const { page, errors } = await open(context);
    await prepare(page);
    for (let i = 0; i < 2; i++) await stroke(page);
    await page.waitForFunction(() => document.querySelector('.draft-status')?.dataset.state === 'idle', null, {
      timeout: 60_000,
    });
    const savedBefore = await page.evaluate(async () => (await window.__op05.recovery())?.savedAt ?? null);
    const out = await page.evaluate(async root => {
      const lab = window.__makeupLab;
      const { decodeProject } = await import(`${root}/packages/project-io/src/archive.ts`);
      const bytes = await window.__op05.encode();
      const project = await decodeProject(bytes);
      const job = lab
        .withProjectIO(() => lab.loadProject(project))
        .then(
          () => ({ rejected: false }),
          err => ({ rejected: true, message: err instanceof Error ? err.message : String(err) }),
        );
      lab.renderer.backend.device.destroy();
      const res = await job;
      return { res, strokes: lab.exportLook().strokes.length };
    }, root);
    assert.ok(out.res.rejected, 'loadProject doit rejeter après perte GPU');
    assert.equal(out.strokes, 2);
    await page.waitForFunction(() => !!window.__makeupLab.snapshot.error, null, { timeout: 10_000 });
    await page.waitForFunction(() => document.querySelector('.draft-status')?.dataset.state === 'interrupted', null, {
      timeout: 10_000,
    });
    assert.equal(await page.evaluate(async () => (await window.__op05.recovery())?.savedAt ?? null), savedBefore);
    opResults.importLoss = { ...out, pageErrors: errors.length };
    await context.close();
  }
  // 4c. Perte pendant rejeu (undo).
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const { page, errors } = await open(context);
    await prepare(page);
    for (let i = 0; i < 3; i++) await stroke(page);
    const out = await page.evaluate(async () => {
      const lab = window.__makeupLab;
      const job = lab.undo().then(
        () => ({ rejected: false }),
        err => ({ rejected: true, message: err instanceof Error ? err.message : String(err) }),
      );
      lab.renderer.backend.device.destroy();
      const res = await job;
      return { res, strokes: lab.exportLook().strokes.length };
    });
    assert.ok(out.res.rejected, 'undo doit rejeter après perte GPU');
    assert.equal(out.strokes, 3);
    await page.waitForFunction(() => !!window.__makeupLab.snapshot.error, null, { timeout: 10_000 });
    opResults.replayLoss = { ...out, pageErrors: errors.length };
    await context.close();
  }
  results['loss-ops'] = opResults;
}

// 5 · Résumé avant import & refus propre sans mutation (C08 / OP-04 passe 2).
if (only === 'all' || only === 'import-preview') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const { page, errors } = await open(context);
  await prepare(page);
  for (let i = 0; i < 3; i++) await stroke(page);
  const painted3 = await page.evaluate(() => window.__op05.fields());
  const archive3 = await page.evaluate(async () => [...(await window.__op05.encode())]);
  await page.evaluate(async () => {
    await window.__op05.calm();
    await window.__makeupLab.undo();
  });
  await page.waitForFunction(() => document.querySelector('.draft-status')?.dataset.state === 'idle', null, {
    timeout: 60_000,
  });
  const validated2 = await page.evaluate(() => window.__op05.fields());
  const stored2 = await page.evaluate(async () => (await window.__op05.recovery())?.savedAt ?? null);
  assert.equal(validated2.strokes, 2);

  // Archive corrompue -> dialogue "Import refusé", rien n'est modifié.
  await page.getByLabel('Fichier de look à importer').setInputFiles({
    name: 'corrompu.makeup',
    mimeType: 'application/zip',
    buffer: Buffer.from([0x50, 0x4b, 3, 4, 9, 9]),
  });
  const dialog = page.locator('dialog.import-preview-dialog');
  await dialog.waitFor({ state: 'visible' });
  assert.match(await dialog.textContent(), /Import refusé/);
  await dialog.locator('.import-preview-actions').getByRole('button', { name: 'Fermer', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.__op05.fields()), validated2);
  assert.equal(await page.evaluate(async () => (await window.__op05.recovery())?.savedAt ?? null), stored2);

  // Archive valide -> résumé affiché, Annuler laisse intact, Importer charge l'archive.
  await page.getByLabel('Fichier de look à importer').setInputFiles({
    name: 'look3.makeup',
    mimeType: 'application/zip',
    buffer: Buffer.from(archive3),
  });
  await dialog.waitFor({ state: 'visible' });
  const summaryText = await dialog.textContent();
  assert.match(summaryText, /Importer ce projet/);
  assert.match(summaryText, /Projet \.makeup/);
  assert.match(summaryText, /sera remplacée/);
  await dialog.getByRole('button', { name: 'Annuler', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.__op05.fields()), validated2);

  await page.getByLabel('Fichier de look à importer').setInputFiles({
    name: 'look3.makeup',
    mimeType: 'application/zip',
    buffer: Buffer.from(archive3),
  });
  await dialog.waitFor({ state: 'visible' });
  await dialog.getByRole('button', { name: 'Importer ce projet', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.evaluate(() => window.__op05.calm());
  assert.deepEqual(await page.evaluate(() => window.__op05.fields()), painted3);

  results['import-preview'] = { validated2, painted3, pageErrors: errors.length };
  await context.close();
}

await browser.close();
console.log(JSON.stringify({ ok: true, ...results }, null, 1));
