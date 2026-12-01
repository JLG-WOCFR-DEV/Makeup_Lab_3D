// Recette ordinateur, étude d’exemple dans un contexte Chromium vierge.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
const example = JSON.parse(
  await readFile(new URL('../apps/web-studio/src/assets/style-examples/clean-girl.look.json', import.meta.url), 'utf8'),
);
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = process.env.OUT ?? 'output/lot3-timelapse';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(180000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = new URL(process.argv[2] ?? 'http://127.0.0.1:55685/');
  url.searchParams.set('step', 'styles');
  url.searchParams.set('example', 'clean-girl');
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const count = page.locator('.status-details').getByText(`${example.strokes.length} gestes`, { exact: true });
  await count.waitFor();
  const open = async name => {
    const menu = page.locator('#export-options');
    await menu.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Exporter', exact: true }).click();
    await menu.getByRole('button', { name }).click();
    await menu.waitFor({ state: 'hidden' });
  };
  const archive = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), open(/Projet .makeup/)]);
    const data = unzipSync(await readFile(await download.path()));
    return Object.fromEntries(
      Object.entries(data).map(([name, bytes]) => [name, createHash('sha256').update(bytes).digest('hex')]),
    );
  };
  const before = await archive();
  assert.deepEqual(Object.keys(before).sort(), ['look.json', 'manifest.json', 'paint.bin', 'paint.json']);
  const modal = page.getByRole('dialog', { name: 'Timelapse du maquillage' });
  await open(/Timelapse WebM/);
  await modal.waitFor();
  await modal
    .getByRole('status')
    .filter({ hasText: /Image [2-9]/ })
    .waitFor();
  await modal.getByRole('button', { name: 'Annuler l’export' }).click();
  await modal.waitFor({ state: 'detached' });
  await count.waitFor();
  await open(/Timelapse WebM/);
  await modal.waitFor();
  await page.exposeFunction('recordProgress', message => console.log(message));
  await modal.getByRole('status').evaluate(el =>
    new MutationObserver(() => window.recordProgress(el.textContent)).observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    }),
  );
  const file = page.waitForEvent('download', { timeout: 300000 });
  const failure = modal
    .getByRole('button', { name: 'Fermer', exact: true })
    .waitFor({ timeout: 300000 })
    .then(async () => {
      throw new Error(await modal.getByRole('status').textContent());
    });
  const download = await Promise.race([file, failure]);
  assert.equal(download.suggestedFilename(), 'makeup-lab-timelapse.webm');
  await download.saveAs(join(out, 'look.webm'));
  await modal.waitFor({ state: 'detached' });
  await count.waitFor();
  assert.deepEqual(await archive(), before);
  // Capacité manquante sur ordinateur : le dialogue doit expliquer l’échec et rendre le focus.
  await page.addInitScript(() => {
    if (location.pathname === '/timelapse.html') Object.defineProperty(window, 'MediaRecorder', { value: undefined });
  });
  await open(/Timelapse WebM/);
  await modal.getByRole('status').filter({ hasText: 'Ce navigateur ne peut pas exporter de vidéo WebM.' }).waitFor();
  await modal.getByRole('button', { name: 'Fermer' }).click();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Exporter');
  await count.waitFor();
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      gestes: example.strokes.length,
      fichier: download.suggestedFilename(),
      etudeIdentique: Object.keys(before),
      erreurs: errors,
    }),
  );
} finally {
  await browser.close();
}
