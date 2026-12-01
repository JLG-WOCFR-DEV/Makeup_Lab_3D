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
  await page.getByRole('button', { name: 'Photo', exact: true }).click();
  const dialog = page.locator('dialog.photo-tryon'),
    canvas = dialog.locator('.photo-tryon-canvas');
  await dialog.locator('input[type=file]').setInputFiles(portrait);
  await canvas.waitFor();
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
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Enregistrer le maquillage' }).click(),
  ]);
  assert.equal(download.suggestedFilename(), 'makeup-lab-essayage.png');
  const png = join(out, download.suggestedFilename());
  await download.saveAs(png);
  const exported = await page.evaluate(
    async base64 => {
      const blob = await (await fetch('data:image/png;base64,' + base64)).blob();
      const bitmap = await createImageBitmap(blob);
      const image = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = image.getContext('2d');
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const { data } = context.getImageData(0, 0, image.width, image.height);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    },
    (await readFile(png)).toString('base64'),
  );
  assert.deepEqual(exported, after, 'Le PNG doit contenir la photo maquillée entière');
  const size = await canvas.evaluate(image => [image.width, image.height]);
  // Un fichier illisible après un portrait valide doit rester en erreur quand on change la lumière.
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'portrait-invalide.png',
    mimeType: 'image/png',
    buffer: Buffer.from('image incomplète'),
  });
  await canvas.waitFor({ state: 'hidden' });
  await light.uncheck();
  assert.equal(await canvas.isVisible(), false, 'Le portrait précédent est réapparu après un import invalide');
  assert.match(await dialog.getByRole('status').textContent(), /image est illisible/);
  assert.deepEqual(await canvas.evaluate(image => [image.width, image.height]), [1, 1]);
  await dialog.locator('input[type=file]').setInputFiles(portrait);
  await canvas.waitFor();
  assert.equal(await compare.getAttribute('aria-pressed'), 'false');
  await light.check();
  assert.deepEqual(await pixels(), after);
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
  await page.getByRole('button', { name: 'Comparer avec le rideau' }).click();
  const studioSlider = page.getByRole('dialog').getByRole('slider', { name: 'Position du rideau' });
  await studioSlider.press('End');
  assert.equal(await studioSlider.inputValue(), '100');
  assert.deepEqual(errors, []);
  assert.deepEqual(externalWrites, []);
  console.log(
    JSON.stringify({
      pixels: size,
      externalWrites,
      blockedConnections: await page.evaluate(() => window.blockedConnections),
      erreurs: errors,
    }),
  );
} finally {
  await browser.close();
}
