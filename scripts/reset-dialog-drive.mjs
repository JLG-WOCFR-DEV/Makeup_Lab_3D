// Bouton « Tout effacer… » en bas à droite : avertissement, annulation (Échap, bouton, fond) puis confirmation.
// Profil vierge, sans Enregistrer. Usage (via Portly) : PROOF_OUT=<dossier> node scripts/reset-dialog-drive.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = process.env.PROOF_OUT ?? 'output/reset-dialog';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = {};
try {
  for (const profile of [
    { name: 'bureau', viewport: { width: 1440, height: 900 } },
    { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
  ]) {
    const context = await browser.newContext(profile);
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto((process.env.PROOF_URL ?? 'http://127.0.0.1:5194/') + '?step=makeup');
    await page.waitForFunction(
      () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
      null,
      { timeout: 180000 },
    );
    await page.waitForTimeout(2500);
    const strokes = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    // Un geste réel à la souris sur la joue, avec le premier produit de la trousse.
    await page.evaluate(() => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, tool: 'deposit', productId: lab.getProducts()[0].id });
    });
    const a = await page.evaluate(() => window.__makeupLab.screenPoint({ u: 0.3, v: 0.52 }, 'skin')),
      b = await page.evaluate(() => window.__makeupLab.screenPoint({ u: 0.26, v: 0.55 }, 'skin'));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForFunction(
      () => window.__makeupLab.exportLook().strokes.length > 0 && window.__makeupLab.diagnostics().interactive,
      null,
      { timeout: 60000 },
    );
    const painted = await strokes();
    const button = page.getByRole('button', { name: 'Tout effacer…' });
    await button.waitFor({ state: 'visible' });
    await page.waitForFunction(() => !document.querySelector('[aria-label="Tout effacer…"]')?.disabled, null, {
      timeout: 30000,
    });
    const box = await button.boundingBox(),
      stage = await page.locator('.viewport-section').boundingBox();
    const position = {
      right: Math.round(stage.x + stage.width - (box.x + box.width)),
      bottom: Math.round(stage.y + stage.height - (box.y + box.height)),
      width: box.width,
      height: box.height,
    };
    const dialog = page.getByRole('dialog', { name: 'Tout effacer ?' });
    // 1. Échap ferme sans effacer.
    await button.click();
    await dialog.waitFor({ state: 'visible' });
    const text = await dialog.textContent();
    await page.screenshot({ path: `${out}/${profile.name}-avertissement.png` });
    const focused = await page.evaluate(() => document.activeElement?.textContent);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    const afterEscape = await strokes();
    // 2. « Garder mon maquillage ».
    await button.click();
    await dialog.waitFor({ state: 'visible' });
    await dialog.getByRole('button', { name: 'Garder mon maquillage' }).click();
    await dialog.waitFor({ state: 'hidden' });
    const afterKeep = await strokes(),
      focusBack = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    // 3. Clic sur le fond.
    await button.click();
    await dialog.waitFor({ state: 'visible' });
    await page.mouse.click(4, 4);
    await dialog.waitFor({ state: 'hidden' });
    const afterBackdrop = await strokes();
    // 4. Confirmation.
    await button.click();
    await dialog.waitFor({ state: 'visible' });
    await dialog.getByRole('button', { name: 'Tout effacer' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => window.__makeupLab.exportLook().strokes.length === 0, null, { timeout: 30000 });
    // L'instantané du studio se rafraîchit à l'image suivante.
    const disabledAfter = await page
      .waitForFunction(() => document.querySelector('[aria-label="Tout effacer…"]')?.disabled, null, { timeout: 10000 })
      .then(
        () => true,
        () => false,
      );
    await page.screenshot({ path: `${out}/${profile.name}-apres.png` });
    report[profile.name] = {
      painted,
      position,
      focused,
      focusBack,
      afterEscape,
      afterKeep,
      afterBackdrop,
      cleared: await strokes(),
      disabledAfter,
      warns: /ne peut pas être annulée/.test(text),
      errors,
    };
    assert.ok(painted > 0);
    assert.equal(afterEscape, painted);
    assert.equal(afterKeep, painted);
    assert.equal(afterBackdrop, painted);
    assert.equal(focused, 'Garder mon maquillage');
    assert.equal(focusBack, 'Tout effacer…', 'focus rendu au bouton');
    assert.ok(report[profile.name].warns);
    assert.ok(disabledAfter);
    assert.ok(box.width >= 44 && box.height >= 44, 'cible de 44 px');
    assert.ok(position.right < 80 && position.bottom < 200, 'bouton en bas à droite');
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
  console.log(JSON.stringify(report, null, 1));
}
