// Recette ordinateur sur le build publié. Fournir une photo synthétique issue de photo-tryon-drive.mjs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const example = JSON.parse(
  await readFile(new URL('../apps/web-studio/src/assets/style-examples/soft-glam.look.json', import.meta.url), 'utf8'),
);
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const [base, portrait = 'output/lot5-photo/photo-zuri.png'] = process.argv.slice(2);
const url = new URL('/?step=styles&example=soft-glam', base);
const out = process.env.OUT ?? 'output/lot3-timelapse/public';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(120000);
  const errors = [],
    externalWrites = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    const request = response.request(),
      target = new URL(request.url());
    if (
      target.origin !== url.origin &&
      /^https?:$/.test(target.protocol) &&
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method())
    )
      externalWrites.push(target.origin);
  });
  await page.addInitScript(() => {
    window.blockedConnections = [];
    document.addEventListener('securitypolicyviolation', event => window.blockedConnections.push(event.blockedURI));
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  assert.match(
    await page.locator('meta[http-equiv="Content-Security-Policy" i]').getAttribute('content'),
    /(?:^|;)\s*connect-src 'self' blob: data:\s*(?:;|$)/,
  );
  await page.locator('.status-details').getByText(`${example.strokes.length} gestes`, { exact: true }).waitFor();
  await page.getByRole('button', { name: /^(Essayer|Photo)$/ }).click();
  const dialog = page.locator('dialog.photo-tryon'),
    canvas = dialog.locator('.photo-tryon-canvas');
  await dialog.locator('input[type=file]').setInputFiles(portrait);
  await canvas.waitFor();
  const mirror = dialog.getByLabel('Effet miroir');
  assert.equal(await mirror.isChecked(), false);
  assert.equal(await canvas.evaluate(frame => getComputedStyle(frame).transform), 'none');
  const pixels = (source = canvas) =>
    source.evaluate(async image => {
      const { data } = image.getContext('2d').getImageData(0, 0, image.width, image.height);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    });
  const after = await pixels();
  await dialog.getByRole('button', { name: 'Avant', exact: true }).click();
  const before = await pixels();
  assert.notDeepEqual(before, after);
  await dialog.getByRole('button', { name: 'Voir le maquillage' }).click();
  assert.deepEqual(await pixels(), after);
  const compare = dialog.getByRole('button', { name: 'Comparer', exact: true }),
    light = dialog.getByLabel('Adapter à la lumière de la photo');
  await compare.click();
  const slider = dialog.getByRole('slider', { name: 'Position du rideau' }),
    original = dialog.locator('.comparison-before canvas');
  assert.equal(await slider.evaluate(input => input === document.activeElement), true);
  assert.deepEqual(await pixels(original), before);
  const bounds = await slider.boundingBox();
  assert.ok(bounds && bounds.height >= 44);
  await slider.click({ position: { x: bounds.width / 4, y: bounds.height / 2 } });
  assert.ok(Number(await slider.inputValue()) < 50);
  await slider.press('Home');
  assert.equal(await slider.getAttribute('aria-valuetext'), '0 % avant, 100 % après');
  await slider.press('End');
  assert.equal(await slider.getAttribute('aria-valuetext'), '100 % avant, 0 % après');
  await slider.press('ArrowLeft');
  await light.uncheck();
  assert.equal(await slider.inputValue(), '99');
  assert.deepEqual(await pixels(original), before);
  await light.check();
  assert.deepEqual(await pixels(), after);
  const intensity = dialog.getByRole('slider', { name: 'Intensité du maquillage' });
  assert.equal(await intensity.inputValue(), '100');
  assert.ok((await intensity.boundingBox()).height >= 44);
  await intensity.press('Home');
  assert.equal(await intensity.getAttribute('aria-valuetext'), '0 %');
  assert.deepEqual(await pixels(), before);
  await intensity.press('End');
  assert.deepEqual(await pixels(), after);
  const fullStrength = await canvas.evaluate(frame => frame.toDataURL('image/png'));
  const intensityBounds = await intensity.boundingBox();
  await intensity.click({ position: { x: intensityBounds.width / 2, y: intensityBounds.height / 2 } });
  assert.equal(await intensity.inputValue(), '50');
  assert.equal(await slider.inputValue(), '99');
  assert.deepEqual(await pixels(original), before);
  const half = await pixels();
  assert.notDeepEqual(half, before);
  assert.notDeepEqual(half, after);
  assert.ok(
    await canvas.evaluate(async (frame, png) => {
      const raw = frame.parentElement.querySelector('.comparison-before canvas');
      const bitmap = await createImageBitmap(await (await fetch(png)).blob());
      const full = new OffscreenCanvas(frame.width, frame.height);
      full.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close();
      const read = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const bare = read(raw),
        dressed = read(full),
        preview = read(frame);
      const expected = new Uint8ClampedArray(bare.length);
      for (let i = 0; i < bare.length; i++) expected[i] = (bare[i] + dressed[i]) / 2;
      return preview.every((value, i) => value === expected[i]);
    }, fullStrength),
  );
  await light.uncheck();
  assert.equal(await intensity.inputValue(), '50');
  assert.notDeepEqual(await pixels(), half);
  await light.check();
  assert.deepEqual(await pixels(), half);
  const exportMenu = dialog.getByRole('button', { name: 'Exporter', exact: true });
  const formats = dialog.getByRole('group', { name: 'Formats PNG' });
  assert.equal(await formats.count(), 0);
  const toolbar = exportMenu.locator('..');
  const toolbarSize = await toolbar.boundingBox();
  await exportMenu.press('Enter');
  await formats.waitFor();
  assert.deepEqual(await toolbar.boundingBox(), toolbarSize);
  assert.equal(await formats.getByRole('button').count(), 3);
  assert.ok((await formats.getByRole('button').first().boundingBox()).height >= 44);
  await page.keyboard.press('Tab');
  assert.ok(
    await formats
      .getByRole('button')
      .first()
      .evaluate(button => button === document.activeElement),
  );
  await page.keyboard.press('Escape');
  await formats.waitFor({ state: 'hidden' });
  assert.ok(await dialog.isVisible());
  assert.ok(await exportMenu.evaluate(button => button === document.activeElement));
  await exportMenu.click();
  await dialog.getByRole('heading', { name: 'Essayer sur une photo' }).click();
  await formats.waitFor({ state: 'hidden' });
  const downloadPng = async (label, filename) => {
    await exportMenu.click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      formats.getByRole('button', { name: label, exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), filename);
    await formats.waitFor({ state: 'hidden' });
    assert.ok(await exportMenu.evaluate(button => button === document.activeElement));
    const png = join(out, filename);
    await download.saveAs(png);
    return (await readFile(png)).toString('base64');
  };
  const verifyPng = (base64, format, mirrored = false) =>
    canvas.evaluate(
      async (frame, { base64, format, mirrored }) => {
        const original = frame.parentElement.querySelector('.comparison-before canvas');
        const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob());
        const image = new OffscreenCanvas(bitmap.width, bitmap.height);
        const exported = image.getContext('2d');
        exported.drawImage(bitmap, 0, 0);
        bitmap.close();
        const { width, height } = frame;
        const hash = async (source, x, span, flip = false) => {
          if (!span) return null;
          const { data } = source.getImageData(flip ? width - x - span : x, 0, span, height);
          if (flip) {
            const pixels = new Uint32Array(data.buffer);
            for (let y = 0; y < height; y++) {
              const offset = y * span;
              for (let j = 0; j < Math.floor(span / 2); j++) {
                const a = offset + j,
                  b = offset + span - j - 1;
                [pixels[a], pixels[b]] = [pixels[b], pixels[a]];
              }
            }
          }
          return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
        };
        const after = frame.getContext('2d');
        const before = original.getContext('2d');
        let split = 0;
        if (format === 'pair') split = width;
        if (format === 'curtain') {
          const box = frame.getBoundingClientRect();
          const divider = frame.parentElement.querySelector('.comparison-divider')?.getBoundingClientRect();
          const slider = frame.parentElement.querySelector('.comparison-slider');
          split = divider
            ? Math.round(((divider.left + divider.width / 2 - box.left) * width) / box.width)
            : slider.valueAsNumber === 100
              ? width
              : 0;
        }
        const afterStart = format === 'curtain' ? split : 0;
        const afterSpan = width - afterStart;
        return {
          size: [image.width, image.height],
          split,
          before: await hash(before, 0, split, mirrored),
          after: await hash(after, afterStart, afterSpan, mirrored),
          exportedBefore: await hash(exported, 0, split),
          exportedAfter: await hash(exported, split, afterSpan),
        };
      },
      { base64, format, mirrored },
    );
  const size = await canvas.evaluate(image => [image.width, image.height]);
  const portraitPng = await downloadPng('Enregistrer le maquillage', 'makeup-lab-essayage.png');
  const portraitResult = await verifyPng(portraitPng, 'portrait');
  assert.deepEqual(portraitResult.size, size);
  assert.deepEqual(portraitResult.exportedAfter, half, 'Le PNG doit reprendre l’intensité affichée');
  await slider.click({ position: { x: bounds.width / 4, y: bounds.height / 2 } });
  await light.uncheck();
  const curtain = async () =>
    verifyPng(await downloadPng('Enregistrer la comparaison', 'makeup-lab-essayage-comparaison.png'), 'curtain');
  for (const key of [null, 'Home', 'End']) {
    if (key) await slider.press(key);
    const seam = await curtain();
    assert.deepEqual(seam.size, size);
    if (!key) assert.ok(seam.split > 0 && seam.split < size[0] / 2);
    else assert.equal(seam.split, key === 'Home' ? 0 : size[0]);
    assert.deepEqual(seam.exportedBefore, seam.before);
    assert.deepEqual(seam.exportedAfter, seam.after);
  }
  const pairPng = await downloadPng('Enregistrer côte à côte', 'makeup-lab-essayage-avant-apres.png');
  const pair = await verifyPng(pairPng, 'pair');
  assert.deepEqual(pair.size, [size[0] * 2, size[1]]);
  assert.deepEqual(pair.exportedBefore, before);
  assert.deepEqual(pair.exportedAfter, await pixels());
  await slider.press('Home');
  assert.equal(await downloadPng('Enregistrer côte à côte', 'makeup-lab-essayage-avant-apres.png'), pairPng);
  await slider.click({ position: { x: bounds.width / 4, y: bounds.height / 2 } });
  const splitBeforeMirror = await slider.inputValue();
  const beforeMirror = await pixels();
  await mirror.check();
  assert.equal(await slider.inputValue(), splitBeforeMirror);
  assert.equal(await intensity.inputValue(), '50');
  assert.deepEqual(await pixels(), beforeMirror);
  assert.deepEqual(await pixels(original), before);
  for (const surface of [canvas, original]) {
    assert.equal(await surface.evaluate(frame => new DOMMatrix(getComputedStyle(frame).transform).a), -1);
  }
  for (const [label, filename, format] of [
    ['Enregistrer le maquillage', 'makeup-lab-essayage.png', 'portrait'],
    ['Enregistrer la comparaison', 'makeup-lab-essayage-comparaison.png', 'curtain'],
    ['Enregistrer côte à côte', 'makeup-lab-essayage-avant-apres.png', 'pair'],
  ]) {
    const result = await verifyPng(await downloadPng(label, filename), format, true);
    assert.deepEqual(result.size, format === 'pair' ? [size[0] * 2, size[1]] : size);
    assert.deepEqual(result.exportedBefore, result.before);
    assert.deepEqual(result.exportedAfter, result.after);
    if (format === 'portrait') assert.notDeepEqual(result.exportedAfter, beforeMirror);
  }
  await mirror.uncheck();
  assert.equal(await slider.inputValue(), splitBeforeMirror);
  assert.equal(await canvas.evaluate(frame => getComputedStyle(frame).transform), 'none');
  const savedCurtain = await curtain();
  await compare.click();
  await slider.waitFor({ state: 'detached' });
  await dialog.getByRole('button', { name: 'Avant', exact: true }).click();
  assert.deepEqual(await pixels(), before);
  await compare.press('Enter');
  assert.equal(await slider.inputValue(), splitBeforeMirror);
  assert.deepEqual(await curtain(), savedCurtain);
  await intensity.press('End');
  await compare.click();
  assert.equal(await exportMenu.count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Enregistrer la comparaison', exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Enregistrer côte à côte', exact: true }).count(), 0);
  // Un fichier illisible après un portrait valide doit rester en erreur quand on change la lumière.
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'portrait-invalide.png',
    mimeType: 'image/png',
    buffer: Buffer.from('image incomplète'),
  });
  await canvas.waitFor({ state: 'hidden' });
  await dialog
    .getByRole('status')
    .filter({ hasText: /image est illisible/ })
    .waitFor();
  await light.uncheck();
  assert.equal(await canvas.isVisible(), false, 'Le portrait précédent est réapparu après un import invalide');
  assert.match(await dialog.getByRole('status').textContent(), /image est illisible/);
  assert.equal(await intensity.count(), 0);
  assert.deepEqual(await canvas.evaluate(image => [image.width, image.height]), [1, 1]);
  await dialog.locator('input[type=file]').setInputFiles(portrait);
  await canvas.waitFor();
  assert.equal(await compare.getAttribute('aria-pressed'), 'false');
  await light.check();
  assert.deepEqual(await pixels(), after);
  await compare.click();
  assert.equal(await slider.inputValue(), '50');
  // Retarder le décodage pour pouvoir fermer le dialogue pendant un véritable import.
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async file => {
      window.createImageBitmap = decode;
      const bitmap = await decode(file);
      window.pendingPortrait = bitmap;
      await new Promise(resolve => {
        window.resumePortrait = resolve;
      });
      return bitmap;
    };
  });
  await dialog.locator('input[type=file]').setInputFiles(portrait);
  await page.waitForFunction(() => typeof window.resumePortrait === 'function');
  await dialog.getByRole('button', { name: 'Fermer' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.evaluate(() => window.resumePortrait());
  await page.waitForFunction(() => window.pendingPortrait.width === 0);
  const display = page.getByRole('combobox', { name: 'Affichage du maquillage' });
  if (await display.count()) await display.selectOption('curtain');
  else await page.getByRole('button', { name: 'Comparer avec le rideau' }).click();
  const studioSlider = page.getByRole('dialog').getByRole('slider', { name: 'Position du rideau' });
  await studioSlider.press('End');
  assert.equal(await studioSlider.inputValue(), '100');
  assert.deepEqual(errors, []);
  assert.deepEqual(externalWrites, []);
  console.log(
    JSON.stringify({
      pixels: size,
      comparaison: size,
      coteACote: pair.size,
      intensitesVerifiees: [0, 50, 100],
      miroir: 'trois formats PNG vérifiés',
      rideau: 'position retrouvée et réinitialisée à l’import',
      menu: 'clavier, focus, fermeture extérieure',
      externalWrites,
      blockedConnections: await page.evaluate(() => window.blockedConnections),
      erreurs: errors,
    }),
  );
} finally {
  await browser.close();
}
