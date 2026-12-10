// Recette isolée sur WebGPU compute, CPU sur WebGPU et mobile émulé sur WebGPU. PROOF_OUT désigne un dossier ignoré par Git.
import { selectEngines } from './proof-engines.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = process.env.PROOF_OUT ?? 'output/lot3';
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/';
const profiles = [
  { name: 'gpu', query: '', viewport: { width: 1280, height: 900 } },
  { name: 'cpu', query: '&paint=cpu', viewport: { width: 1280, height: 900 } },
  {
    name: 'mobile',
    query: '',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  },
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

const report = {};
try {
  for (const { name, query, ...profile } of selected) {
    const context = await browser.newContext({ ...profile, reducedMotion: 'reduce' });
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => {
      if (message.type() === 'error') console.error(name, message.text());
    });
    page.on('response', response => {
      if (response.status() >= 400) console.error(name, response.status(), response.url());
    });
    await page.goto(`${url}?step=makeup${query}`);
    await page
      .waitForFunction(
        () => {
          const state = window.__makeupLab?.diagnostics();
          return state?.interactive || state?.error;
        },
        null,
        { timeout: 180_000 },
      )
      .catch(async error => {
        console.error(errors, await page.locator('body').innerText());
        throw error;
      });
    assert.equal(await page.evaluate(() => window.__makeupLab.diagnostics().error), null);
    const fixture = await page.evaluate(async domainPath => {
      const domain = await import(domainPath),
        studio = window.__makeupLab;
      const blush = domain.skinApplicationProduct(domain.catalogEntry('blush-rose').product);
      const lipstick = domain.skinApplicationProduct(domain.catalogEntry('lipstick-carmin').product);
      const look = domain.cosmeticSurfaceLook(domain.createStudyLook([blush, lipstick]));
      const layer = (product, region) =>
        look.layers.find(layer => layer.productId === product.id && layer.region === region);
      const right = layer(blush, 'rightCheek'),
        left = layer(blush, 'leftCheek'),
        lip = layer(lipstick, 'lowerLip');
      for (const [target, u, v] of [
        [right, 0.27, 0.48],
        [left, 0.72, 0.48],
        [lip, 0.49, 0.28],
      ]) {
        const samples = Array.from({ length: 8 }, (_, index) => ({
          uv: { u: u + index * 0.003, v },
          tMs: index * 36,
          simulationTick: 0,
          pressure: 0.9,
          angleRad: 0,
        }));
        for (let pass = 0; pass < 4; pass++)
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
      await studio.load(look);
      // L'archive peut porter des champs exacts qui diffèrent de ceux d'un rejeu.
      const project = await studio.captureProject();
      const tile = project.checkpoint.layout.tiles.find(tile => tile.id === lip.id);
      const data = project.checkpoint.material.subarray(tile.offset * 4, (tile.offset + tile.width * tile.height) * 4);
      for (let i = 0; i < data.length; i++) data[i] *= 0.75;
      await studio.loadProject(project);
      return { right, left, lip, product: blush.label };
    }, `/@fs${process.cwd()}/packages/domain/src/index.ts`);
    await page.waitForFunction(
      () => window.__makeupLab.diagnostics().interactive && window.__makeupLab.diagnostics().strokes === 12,
      null,
      { timeout: 60_000 },
    );
    const saved = () => page.evaluate(() => JSON.stringify(window.__makeupLab.exportLook()));
    const materials = () =>
      page.evaluate(
        async ids => {
          const { checkpoint } = await window.__makeupLab.captureProject();
          const result = {};
          for (const id of ids) {
            const tile = checkpoint.layout.tiles.find(tile => tile.id === id);
            const data = checkpoint.material.subarray(tile.offset * 4, (tile.offset + tile.width * tile.height) * 4);
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
            result[id] = {
              hash: [...digest].map(value => value.toString(16).padStart(2, '0')).join(''),
              present: data.some(value => value > 0),
            };
          }
          return result;
        },
        [fixture.right.id, fixture.left.id, fixture.lip.id],
      );
    const original = await saved();
    const originalFields = await materials();
    assert.ok(Object.values(originalFields).every(field => field.present));
    const trigger = page.getByRole('combobox', { name: 'Affichage du maquillage' });
    await trigger.focus();
    await trigger.selectOption('curtain');
    const dialog = page.getByRole('dialog', { name: 'Comparer avant et après' });
    const slider = dialog.getByRole('slider', { name: 'Position du rideau' });
    await slider.waitFor({ timeout: 60_000 });
    const pixels = await dialog.locator('.comparison-viewport').evaluate(view => {
      const [after, before] = [...view.querySelectorAll('canvas')];
      const read = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const a = read(after),
        b = read(before);
      let changed = 0,
        darkest = 255,
        lightest = 0;
      for (let i = 0; i < a.length; i += 4) {
        darkest = Math.min(darkest, b[i]);
        lightest = Math.max(lightest, b[i]);
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 10) changed++;
      }
      return {
        width: after.width,
        height: after.height,
        sameSize: before.width === after.width && before.height === after.height,
        changed,
        dynamicRange: lightest - darkest,
      };
    });
    assert.ok(pixels.sameSize && pixels.changed > 50 && pixels.dynamicRange > 40, JSON.stringify(pixels));
    await slider.focus();
    await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), '51');
    const handle = await slider.boundingBox();
    assert.ok(handle.height >= 44);
    if (profile.hasTouch) await page.touchscreen.tap(handle.x + handle.width * 0.25, handle.y + handle.height / 2);
    else {
      const y = handle.y + handle.height / 2;
      await page.mouse.move(handle.x + handle.width * 0.51, y);
      await page.mouse.down();
      await page.mouse.move(handle.x + handle.width * 0.25, y, { steps: 8 });
      await page.mouse.up();
    }
    assert.ok(Number(await slider.inputValue()) < 40);
    const divider = await dialog.locator('.comparison-divider').boundingBox();
    const mark = await dialog.locator('.comparison-handle-mark').boundingBox();
    assert.ok(Math.abs(divider.x + divider.width / 2 - mark.x - mark.width / 2) < 1);
    await dialog.screenshot({ path: `${output}/${name}-comparaison.png` });
    await slider.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate(button => button === document.activeElement), true);
    assert.equal(await saved(), original);

    const pngs = {};
    for (const [kind, label] of [
      ['photo', 'Photo PNG'],
      ['fiche', 'Fiche look PNG'],
    ]) {
      await page.getByRole('button', { name: 'Exporter', exact: true }).click();
      const download = page.waitForEvent('download', { timeout: 60_000 });
      await page.getByRole('button', { name: new RegExp(label) }).click();
      const file = await download,
        path = `${output}/${name}-${kind}.png`;
      await file.saveAs(path);
      const bytes = await readFile(path);
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      pngs[kind] = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length };
    }
    assert.ok(Math.max(pngs.photo.width, pngs.photo.height) >= 1919);
    assert.equal(pngs.fiche.width, 2048);
    assert.equal(await saved(), original);
    assert.deepEqual(await materials(), originalFields);

    if (profile.hasTouch) await page.getByRole('button', { name: 'Calques', exact: true }).click();
    const section = page.locator('.layers-section');
    await section.locator(':scope > summary').click();
    await section.locator('.layer-group').filter({ hasText: fixture.product }).locator('summary').click();
    const opacity = section.getByRole('slider', { name: `Opacité de ${fixture.right.label}`, exact: true });
    await opacity.press('End');
    await opacity.press('ArrowLeft');
    assert.equal(await opacity.inputValue(), '99');
    const opaque = JSON.parse(await saved());
    assert.equal(opaque.layers.find(layer => layer.id === fixture.right.id).opacity, 0.99);
    assert.equal(opaque.strokes.length, 12);
    const erase = section.getByRole('button', { name: `Effacer ${fixture.right.label}…`, exact: true });
    await erase.click();
    const reset = page.getByRole('dialog', { name: 'Effacer cette zone ?' });
    await reset.getByRole('button', { name: 'Garder mon maquillage' }).click();
    await reset.waitFor({ state: 'hidden' });
    assert.equal(await erase.evaluate(button => button === document.activeElement), true);
    assert.equal(JSON.parse(await saved()).strokes.length, 12);
    await erase.click();
    await reset.getByRole('button', { name: 'Effacer le maquillage' }).click();
    await page.waitForFunction(
      () => window.__makeupLab.diagnostics().interactive && window.__makeupLab.exportLook().strokes.length === 8,
    );
    assert.ok(JSON.parse(await saved()).strokes.every(stroke => stroke.layerId !== fixture.right.id));
    const zoneFields = await materials();
    assert.equal(zoneFields[fixture.right.id].present, false);
    assert.deepEqual(zoneFields[fixture.left.id], originalFields[fixture.left.id]);
    assert.deepEqual(zoneFields[fixture.lip.id], originalFields[fixture.lip.id]);
    await section.getByRole('button', { name: `Effacer ${fixture.product} sur toutes ses zones…` }).click();
    await page
      .getByRole('dialog', { name: 'Effacer ce produit ?' })
      .getByRole('button', { name: 'Effacer le maquillage' })
      .click();
    await page.waitForFunction(
      () => window.__makeupLab.diagnostics().interactive && window.__makeupLab.exportLook().strokes.length === 4,
    );
    const remaining = JSON.parse(await saved()).strokes;
    assert.deepEqual(
      remaining,
      opaque.strokes.filter(stroke => stroke.layerId === fixture.lip.id),
    );
    const productFields = await materials();
    assert.equal(productFields[fixture.left.id].present, false);
    assert.deepEqual(productFields[fixture.lip.id], originalFields[fixture.lip.id]);

    const diagnostics = await page.evaluate(() => window.__makeupLab.diagnostics());
    assert.equal(diagnostics.error, null);
    assert.deepEqual(errors, []);
    report[name] = {
      backend: diagnostics.backend,
      gpuCells: diagnostics.gpuCells,
      pixels,
      pngs,
      initialStrokes: 12,
      afterZone: 8,
      afterProduct: remaining.length,
      fieldsPreservedAfterCapture: true,
      independentFieldsPreservedAfterErase: true,
    };
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(`${output}/rapport.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
