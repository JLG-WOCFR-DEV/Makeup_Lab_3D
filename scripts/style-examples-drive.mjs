// Ouvre les six exemples dans des onglets isolés, puis vérifie édition, export et étude d’origine.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { readFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const origin = process.env.PROOF_URL ?? 'http://127.0.0.1:5194';
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [];
const mobile = process.env.MOBILE === '1';
try {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'reduce',
  });
  context.on('page', page => page.on('pageerror', e => errors.push(String(e))));
  const source = await context.newPage();
  await source.goto(new URL('?step=styles', origin).href);
  if (mobile) await source.locator('.mobile-nav').getByRole('button', { name: 'Maquillage', exact: true }).click();
  const links = source.locator('.style-example-link');
  // Le panneau Styles est chargé à la demande : attendre ses liens avant de les compter.
  await links.first().waitFor({ timeout: 180000 });
  assert.equal(await links.count(), 6);
  const originalUrl = source.url();
  for (const link of await links.all()) {
    const { searchParams } = new URL(await link.getAttribute('href'), origin);
    const id = searchParams.get('example');
    const look = JSON.parse(
      await readFile(new URL(`../apps/web-studio/src/assets/style-examples/${id}.look.json`, import.meta.url)),
    );
    const started = Date.now();
    const [demo] = await Promise.all([context.waitForEvent('page'), link.click()]);
    const waitForPaint = () =>
      demo.waitForFunction(
        expected => {
          const error = document.querySelector('.stage-message.error');
          if (error) throw Error(error.textContent);
          return (
            document.querySelector('.compare-button')?.disabled === false &&
            parseInt(document.querySelector('.status-details > span')?.textContent) === expected
          );
        },
        look.strokes.length,
        { timeout: 180000 },
      );
    await waitForPaint();
    const openMs = Date.now() - started;
    const toggle = demo.locator('.compare-button').first();
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    await toggle.click();
    if (id === 'clean-girl') {
      await demo.getByRole('button', { name: 'Annuler la dernière action', exact: true }).click();
      await demo.waitForFunction(
        total =>
          parseInt(document.querySelector('.status-details > span')?.textContent) < total &&
          document.querySelector('.compare-button')?.disabled === false,
        look.strokes.length,
        { timeout: 120000 },
      );
      await demo.getByRole('button', { name: 'Rétablir la dernière action', exact: true }).click();
      await waitForPaint();
      // Sur mobile, la carte de rejeu (style-replay-v1) recouvre le visage : la masquer avant de retoucher.
      const hide = demo.locator('.style-replay').getByRole('button', { name: 'Masquer', exact: true });
      if (mobile && (await hide.count())) await hide.click();
      const box = await demo.locator('.stage canvas').first().boundingBox();
      assert.ok(box);
      const x = box.x + box.width / 2 + box.width * 0.07,
        y = box.y + box.height * 0.54;
      if (mobile) await demo.touchscreen.tap(x, y);
      else await demo.mouse.click(x, y);
      await demo.waitForFunction(
        total => parseInt(document.querySelector('.status-details > span')?.textContent) > total,
        look.strokes.length,
        { timeout: 60000 },
      );
      const download = demo.waitForEvent('download', { timeout: 120000 });
      await demo.getByRole('button', { name: 'Enregistrer une copie .makeup' }).click();
      const project = await download;
      assert.equal(await project.failure(), null);
      assert.equal(project.suggestedFilename(), 'clean-girl.makeup');
    }
    console.log(JSON.stringify({ id, strokes: look.strokes.length, openMs, mobile }));
    await demo.close();
    assert.equal(source.url(), originalUrl);
    assert.equal(parseInt(await source.locator('.status-details > span').first().textContent()), 0);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
