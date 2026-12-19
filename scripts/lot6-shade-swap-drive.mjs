// Lot 6 — changer la teinte d'un produit posé (shade-swap-v1, MakeupLook v0.23), sur les trois moteurs.
// Serveur Vite de ce worktree via Portly (PROOF_URL), profils Chrome jetables, aucun accès IndexedDB. PROOF_OUT est ignoré par Git.
import { selectEngines } from './proof-engines.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = process.env.PROOF_OUT ?? 'output/lot6-shade-swap';
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5371/';
const profiles = [
  { name: 'gpu', query: '' },
  { name: 'cpu', query: '&paint=cpu' },
];
const selected = selectEngines(profiles, process.env.PROOF_PROFILE);
assert.ok(selected.length, 'profil de recette');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const root = `/@fs${process.cwd()}`;
const report = {};
try {
  for (const { name, query } of selected) {
    const started = Date.now();
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => {
      if (message.type() === 'error') console.error(name, message.text());
    });
    await page.goto(`${url}?step=makeup${query}`);
    await page.waitForFunction(
      () => {
        const state = window.__makeupLab?.diagnostics();
        return state?.interactive || state?.error;
      },
      null,
      { timeout: 240_000 },
    );
    assert.equal(await page.evaluate(() => window.__makeupLab.diagnostics().error), null);
    const fixture = await page.evaluate(async root => {
      const domain = await import(`${root}/packages/domain/src/index.ts`),
        skin = await import(`${root}/packages/domain/src/outer-skin.ts`);
      const studio = window.__makeupLab,
        shade = id => domain.skinApplicationProduct(domain.catalogEntry(id).product);
      const blush = shade('blush-rose'),
        lipstick = shade('lipstick-carmin');
      let look = skin.wideBrowsLook(domain.deferredLayersLook(domain.createStudyLook([blush, lipstick])));
      look = domain.withProductLayers(domain.withProductLayers(look, blush, ['rightCheek', 'leftCheek']), lipstick, [
        'lowerLip',
      ]);
      const layer = (product, region) =>
        look.layers.find(entry => entry.productId === product.id && entry.region === region);
      for (const [target, u, v] of [
        [layer(blush, 'rightCheek'), 0.27, 0.48],
        [layer(blush, 'leftCheek'), 0.72, 0.48],
        [layer(lipstick, 'lowerLip'), 0.49, 0.28],
      ]) {
        const samples = Array.from({ length: 8 }, (_, index) => ({
          uv: { u: u + index * 0.003, v },
          tMs: index * 36,
          simulationTick: 0,
          pressure: 0.9,
          angleRad: 0,
        }));
        for (let pass = 0; pass < 3; pass++)
          look.strokes.push({
            id: `${target.id}-${pass}`,
            layerId: target.id,
            mode: 'deposit',
            applicator: 'soft-brush',
            radiusUV: 0.045,
            load: 0.8,
            seed: 42,
            material: { model: 'surface-film-v1' },
            transfer: { model: 'finite-brush-v2', flow: 1 },
            surface: { model: 'continuous-skin-v1', layerIds: [target.id] },
            samples,
          });
      }
      const { parseLook } = await import(root + '/packages/domain/src/parse-look.ts');
      await studio.load(parseLook(JSON.stringify(look)));
      // Les champs exacts d'une archive peuvent différer d'un rejeu : le rouge, non remplacé, doit les garder au bit près.
      const project = await studio.captureProject();
      const lip = project.checkpoint.layout.tiles.find(tile => tile.id === layer(lipstick, 'lowerLip').id);
      const data = project.checkpoint.material.subarray(lip.offset * 4, (lip.offset + lip.width * lip.height) * 4);
      for (let i = 0; i < data.length; i++) data[i] *= 0.75;
      await studio.loadProject(project);
      return {
        version: look.schemaVersion,
        blush: blush.label,
        peach: shade('blush-peche').label,
        lip: layer(lipstick, 'lowerLip').id,
      };
    }, root);
    assert.equal(fixture.version, '0.21.0');
    const idle = () =>
      page.waitForFunction(() => window.__makeupLab.diagnostics().interactive, null, { timeout: 120_000 });
    await idle();
    const exported = () => page.evaluate(() => window.__makeupLab.exportLook());
    /** Empreintes SHA-256 des champs (scalaire + matière) de chaque calque et des réserves de l'estompeur. */
    const fields = () =>
      page.evaluate(async () => {
        const { checkpoint } = await window.__makeupLab.captureProject(),
          result = {};
        const hash = async data =>
          [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
            .map(value => value.toString(16).padStart(2, '0'))
            .join('');
        for (const tile of checkpoint.layout.tiles) {
          const cells = tile.width * tile.height,
            material = checkpoint.material.subarray(tile.offset * 4, (tile.offset + cells) * 4);
          result[tile.id] = {
            scalar: await hash(checkpoint.scalar.subarray(tile.offset, tile.offset + cells)),
            material: await hash(material),
            present: material.some(value => value > 0),
          };
        }
        result.brush = checkpoint.brush ? await hash(checkpoint.brush.values) : null;
        return result;
      });
    const original = await exported(),
      before = await fields();
    const rose = Object.keys(before).filter(id => id.startsWith('blush-rose-free-')),
      peach = rose.map(id => id.replace('blush-rose-free', 'blush-peche-free'));
    assert.equal(rose.length, 2);
    assert.ok(rose.every(id => before[id].present) && before[fixture.lip].present);

    // Refus clair d'une autre famille, sans changer l'étude.
    const refused = await page.evaluate(async root => {
      const domain = await import(`${root}/packages/domain/src/index.ts`);
      try {
        await window.__makeupLab.swapShade('blush-rose-free', domain.catalogEntry('fond-teint-clair').product);
        return null;
      } catch (error) {
        return String(error.message);
      }
    }, root);
    assert.match(refused, /autre famille/);
    assert.deepEqual(await exported(), original);

    // Parcours d'interface : Calques → Blush → Changer de teinte → pêche.
    const section = page.locator('.layers-section');
    // Depuis le 8 décembre, les calques sont dans le menu du bas à gauche, déplié d'emblée.
    if (!(await section.isVisible())) await page.locator('.tool-overlay-layers').click();
    if (!(await section.evaluate(node => node.open))) await section.locator(':scope > summary').click();
    const group = section.locator('.layer-group').filter({ hasText: fixture.blush });
    await group.locator(':scope > summary').click();
    await group.locator('.shade-swap > summary').click();
    const choice = group.getByRole('button', { name: `Remplacer ${fixture.blush} par ${fixture.peach}`, exact: true });
    const box = await choice.boundingBox();
    assert.ok(box.height >= 44, `cible ${box.height}px`);
    await choice.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () => window.__makeupLab.exportLook().schemaVersion === '0.23.0' && window.__makeupLab.diagnostics().interactive,
      null,
      { timeout: 120_000 },
    );
    const swappedLook = await exported(),
      swapped = await fields();
    assert.deepEqual(
      swappedLook.products.map(product => product.id),
      ['blush-peche-free', 'lipstick-carmin-free'],
    );
    assert.equal(swappedLook.shadeSwaps.length, 1);
    assert.deepEqual(
      swappedLook.strokes.map(stroke => stroke.samples),
      original.strokes.map(stroke => stroke.samples),
    );
    assert.deepEqual(swapped[fixture.lip], before[fixture.lip], 'rouge conservé au bit près');
    assert.ok(peach.every(id => swapped[id].present));
    const notice = await page.locator('.statusbar [role=status]').innerText();
    assert.match(notice, /Teinte remplacée/);
    await page.locator('.layers-section').screenshot({ path: `${output}/${name}-calques.png` });
    if (await page.locator('.inspector-toggle[aria-expanded=true]').count())
      await page.locator('.inspector-toggle').click();

    // Annuler revient à la teinte d'origine, avec les bits du rejeu d'origine ; rétablir redonne la pêche.
    await page.getByRole('button', { name: 'Annuler la dernière action' }).click();
    await page.waitForFunction(
      () =>
        window.__makeupLab.exportLook().products[0].id === 'blush-rose-free' &&
        window.__makeupLab.diagnostics().interactive,
      null,
      { timeout: 120_000 },
    );
    const undone = await fields(),
      undoneLook = await exported();
    assert.deepEqual(undoneLook.products, original.products);
    assert.deepEqual(undoneLook.layers, original.layers);
    assert.deepEqual(undoneLook.strokes, original.strokes);
    assert.deepEqual(undoneLook.shadeSwaps, []);
    for (const id of [...rose, fixture.lip]) assert.deepEqual(undone[id], before[id], `annuler ${id}`);
    await page.getByRole('button', { name: 'Rétablir la dernière action' }).click();
    await page.waitForFunction(
      () =>
        window.__makeupLab.exportLook().products[0].id === 'blush-peche-free' &&
        window.__makeupLab.diagnostics().interactive,
      null,
      { timeout: 120_000 },
    );
    const redone = await fields();
    for (const id of [...peach, fixture.lip]) assert.deepEqual(redone[id], swapped[id], `rétablir ${id}`);
    assert.deepEqual(await exported(), swappedLook);

    // Archive .makeup : encodage, relecture et reprise exactes ; puis le journal se rejoue entier aux mêmes bits.
    const archive = await page.evaluate(async root => {
      const io = await import(`${root}/packages/project-io/src/archive.ts`),
        studio = window.__makeupLab;
      const bytes = await io.encodeProject(await studio.captureProject()),
        opened = await io.openProject(bytes);
      await studio.loadProject(opened);
      return { bytes: bytes.length, version: opened.look.schemaVersion };
    }, root);
    assert.equal(archive.version, '0.23.0');
    await idle();
    assert.deepEqual(await fields(), redone);
    assert.deepEqual(await exported(), swappedLook);
    await page.evaluate(async () => {
      await window.__makeupLab.load(window.__makeupLab.exportLook());
    });
    await idle();
    const replayed = await fields();
    for (const id of peach) assert.deepEqual(replayed[id], swapped[id], `rejeu complet ${id}`);
    assert.equal(await page.evaluate(() => window.__makeupLab.diagnostics().error), null);
    assert.deepEqual(errors, []);
    report[name] = {
      backend: await page.evaluate(() => window.__makeupLab.diagnostics().backend),
      seconds: Math.round((Date.now() - started) / 100) / 10,
      refusal: refused,
      lipFieldsKept: true,
      undoExact: true,
      redoExact: true,
      archiveBytes: archive.bytes,
      fullReplayExact: true,
      targetHeight: box.height,
    };
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(`${output}/rapport.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
