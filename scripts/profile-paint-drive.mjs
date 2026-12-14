// Peindre les deux lobes et le bas du cou sur le site réellement servi, en profil isolé.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = new URL(process.env.PROOF_URL ?? 'http://127.0.0.1:5194');
url.searchParams.set('step', 'makeup');
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(() => {
    localStorage.setItem('makeup-lab-hair-v1', 'none');
    localStorage.setItem('makeup-lab.face-motion.v1', JSON.stringify({ enabled: false }));
    localStorage.setItem('makeup-lab.kit.v1', JSON.stringify(['eyeliner-creme-noir']));
  });
  const withExample = url.searchParams.get('example') === 'old-hollywood';
  const sourceLook =
    withExample &&
    JSON.parse(
      await readFile(
        new URL('../apps/web-studio/src/assets/style-examples/old-hollywood.look.json', import.meta.url),
        'utf8',
      ),
    );
  await page.goto(url.href);
  if (sourceLook) {
    await page.waitForFunction(
      n =>
        parseInt(document.querySelector('.status-details > span')?.textContent) === n &&
        !document.querySelector('.compare-button').disabled,
      sourceLook.strokes.length,
      { timeout: 180000 },
    );
    await page.locator('.step-rail').getByRole('button', { name: 'Yeux', exact: true }).click();
  }
  await page.locator('.product').filter({ hasText: 'Eyeliner' }).click({ timeout: 180000 });
  const compare = page.locator('.compare-button').first();
  const gestureCount = () =>
    page
      .locator('.status-details > span')
      .first()
      .textContent()
      .then(value => parseInt(value));
  for (const [angle, height] of [
    ['left-ear', 0.5],
    ['right-ear', 0.5],
    ['neck', 0.8],
    ['under-chin', 0.5],
  ]) {
    const labels = {
      neck: 'Cou',
      'left-ear': 'Oreille gauche',
      'right-ear': 'Oreille droite',
      'under-chin': 'Sous le menton',
    };
    await page.locator('.view-menu-trigger').click();
    await page.getByRole('menuitemradio', { name: labels[angle], exact: true }).click();
    const box = await page.locator('.stage canvas').first().boundingBox();
    const x = Math.round(box.x + box.width / 2),
      y = Math.round(box.y + box.height * height);
    const previous = await gestureCount();
    assert.equal(
      await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.matches('.stage canvas'), { x, y }),
      true,
      'Le point de test doit toucher le canevas',
    );
    // Plusieurs passages du pigment sombre rendent le témoin optique lisible.
    for (let pass = 0; pass < 4; pass++) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 14; i++) {
        await page.mouse.move(x + i, y);
        await page.waitForTimeout(25);
      }
      await page.mouse.up();
      await page.waitForFunction(() => !document.querySelector('.compare-button').disabled);
    }
    await page.waitForFunction(
      prev =>
        parseInt(document.querySelector('.status-details > span').textContent) > prev &&
        !document.querySelector('.compare-button').disabled,
      previous,
      { timeout: 30000 },
    );
    await page.mouse.move(1, 1);
    const crop = { x: x - 5, y: y - 5, width: 24, height: 12 };
    const frame = async () => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return (await page.screenshot({ clip: crop })).toString('base64');
    };
    const painted = await frame();
    await compare.click();
    const bare = await frame();
    const changed = await page.evaluate(
      async ({ painted, bare }) => {
        async function pixels(base64) {
          const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob());
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bitmap, 0, 0);
          return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        }
        const a = await pixels(painted),
          b = await pixels(bare);
        let count = 0;
        for (let i = 0; i < a.length; i += 4)
          if (Math.max(...[0, 1, 2].map(c => Math.abs(a[i + c] - b[i + c]))) >= 3) count++;
        return count;
      },
      { painted, bare },
    );
    console.log(JSON.stringify({ angle, strokes: await gestureCount(), changed }));
    assert.ok(changed >= 8, angle + ' : le pigment doit être visible au point touché');
    await compare.click();
  }
  const expected = await gestureCount();
  await page.getByRole('button', { name: 'Exporter', exact: true }).click();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: /Gestes JSON/ }).click();
  const download = await downloadEvent;
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const buffer = Buffer.concat(chunks),
    look = JSON.parse(buffer.toString());
  // Une étude neuve part en v0.21 (setKit) ; un exemple v0.18 retouché passe en v0.20, un v0.19 garde son format.
  assert.equal(
    look.schemaVersion,
    process.env.EXPECTED_SCHEMA ??
      (sourceLook ? (sourceLook.schemaVersion === '0.19.0' ? '0.19.0' : '0.20.0') : '0.21.0'),
  );
  if (sourceLook) assert.deepEqual(look.strokes.slice(0, sourceLook.strokes.length), sourceLook.strokes);
  assert.ok(look.layers.some(layer => layer.region === 'outerSkin'));
  await page
    .getByLabel('Fichier de look à importer')
    .setInputFiles({ name: 'profil.json', mimeType: 'application/json', buffer });
  await page.locator('dialog.import-preview-dialog').getByRole('button', { name: 'Importer ce projet' }).click();
  await page.waitForFunction(() => document.querySelector('.statusbar')?.textContent.includes('importé'), null, {
    timeout: 90000,
  });
  assert.equal(await gestureCount(), expected);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
