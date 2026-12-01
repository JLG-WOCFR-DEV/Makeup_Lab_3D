// Recette sur le studio local ou publié, avec une trousse isolée et sans sauvegarde.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = new URL('/?step=complexion', process.env.PROOF_URL ?? 'http://127.0.0.1:5194');
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [];
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: 'reduce',
    });
    await context.addInitScript(() => localStorage.setItem('makeup-lab.kit.v1', JSON.stringify(['rouge-nude'])));
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(String(error)));
    const ready = () =>
      page.waitForFunction(() => document.querySelector('.compare-button')?.disabled === false, null, {
        timeout: 180000,
      });
    await page.goto(url.href);
    await ready();
    if (mobile) {
      assert.equal(
        await page.getByLabel('Geste tactile').isVisible(),
        false,
        'Le pinceau doit attendre le choix d’une teinte',
      );
      await page.getByRole('button', { name: 'Choisir une teinte', exact: true }).click();
      await page.locator('.empty-kit-note').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Outils', exact: true }).isVisible(), false);
      await page.getByLabel('Étape du maquillage').selectOption('lips');
      await page.getByRole('button', { name: 'Fermer les réglages' }).click();
      await ready();
      await page.getByLabel('Geste tactile').selectOption('orbit');
      await page.locator('.mobile-nav').getByRole('button', { name: 'Maquillage' }).click();
    } else {
      await page.getByRole('button', { name: 'Lèvres', exact: true }).filter({ visible: true }).first().click();
      await page.getByRole('button', { name: 'Rotation', exact: true }).click();
    }
    const swatch = page.locator('.collection-swatches button').filter({ hasText: /nude/i });
    await swatch.click();
    const gesture = mobile
      ? await page.getByLabel('Geste tactile').inputValue()
      : await page.getByRole('button', { name: 'Déposer', exact: true }).getAttribute('aria-pressed');
    assert.equal(gesture, mobile ? 'deposit' : 'true', 'Reprendre sa teinte après Rotation doit réactiver le pinceau');
    assert.equal(await page.locator('.collection-use').isDisabled(), true);
    assert.equal(await page.locator('.products-panel .product').count(), 1);
    if (mobile) {
      await page.getByLabel('Étape du maquillage').selectOption('complexion');
      await page.locator('.collection-swatches button').first().click();
      await page.getByRole('button', { name: 'Outils', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Fermer les réglages' }).click();
      assert.equal(await page.getByLabel('Geste tactile').inputValue(), 'deposit');
    }
    await context.close();
    console.log(mobile ? 'Parcours mobile réussi.' : 'Parcours ordinateur réussi.');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
