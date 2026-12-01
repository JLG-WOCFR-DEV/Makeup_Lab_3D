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
    canvas = dialog.locator('canvas');
  await dialog.locator('input[type=file]').setInputFiles(portrait);
  await canvas.waitFor();
  const pixels = () =>
    canvas.evaluate(async image => {
      const { data } = image.getContext('2d').getImageData(0, 0, image.width, image.height);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    });
  const after = await pixels();
  await dialog.getByRole('button', { name: 'Avant', exact: true }).click();
  assert.notDeepEqual(await pixels(), after);
  await dialog.getByRole('button', { name: 'Voir le maquillage' }).click();
  assert.deepEqual(await pixels(), after);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Enregistrer l’image' }).click(),
  ]);
  assert.equal(download.suggestedFilename(), 'makeup-lab-essayage.png');
  await download.saveAs(join(out, download.suggestedFilename()));
  assert.deepEqual(errors, []);
  assert.deepEqual(externalWrites, []);
  console.log(
    JSON.stringify({
      pixels: await canvas.evaluate(image => [image.width, image.height]),
      externalWrites,
      blockedConnections: await page.evaluate(() => window.blockedConnections),
      erreurs: errors,
    }),
  );
} finally {
  await browser.close();
}
