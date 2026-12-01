// Parcours ordinateur sur un profil vierge, utilisable aussi sur le Site publié.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(new URL('?step=lips', process.argv[2]).href, { waitUntil: 'domcontentloaded' });
  const stage = page.locator('.stage'),
    panel = page.locator('#studio-inspector'),
    toggle = page.locator('.inspector-toggle');
  const kit = page.locator('#studio-tools'),
    kitButton = page.locator('.canvas-kit-button');
  await toggle.waitFor();
  const before = await stage.boundingBox();
  assert.equal(before.width, 1440 - (await page.locator('.step-rail').boundingBox()).width);
  assert.equal(await panel.isVisible(), false);
  await kitButton.click();
  await kit.getByRole('button', { name: 'Voir les teintes de cette étape' }).click();
  await panel.waitFor();
  assert.equal(await kit.isVisible(), false);
  assert.equal(await panel.evaluate(e => e === document.activeElement), true);
  const shade = panel.locator('.collection-swatches button').nth(1);
  await shade.scrollIntoViewIfNeeded();
  const observation = await shade.evaluateHandle(button => {
    const panel = button.closest('#studio-inspector'),
      list = button.closest('.collection-swatches');
    const states = new Set(),
      events = [];
    const sample = () => {
      const bounds = panel.getBoundingClientRect();
      const visible = [panel, list, button].every(
        node => node.isConnected && node.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      );
      states.add([visible, bounds.x, bounds.y, bounds.width, bounds.height, getComputedStyle(panel).opacity].join('/'));
    };
    const controller = new AbortController();
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      button.addEventListener(
        type,
        () => {
          events.push(type);
          sample();
        },
        { capture: true, signal: controller.signal },
      );
    }
    let frame;
    const tick = () => {
      sample();
      frame = requestAnimationFrame(tick);
    };
    tick();
    return async () => {
      for (let i = 0; i < 24; i++) await new Promise(requestAnimationFrame);
      cancelAnimationFrame(frame);
      controller.abort();
      return { states: [...states], events };
    };
  });
  await shade.click();
  assert.equal(await shade.getAttribute('aria-pressed'), 'true');
  const { states, events } = await observation.evaluate(finish => finish());
  await observation.dispose();
  assert.deepEqual(events, ['pointerdown', 'pointerup', 'click']);
  assert.equal(states.length, 1, 'Le panneau et sa liste doivent rester stables pendant la sélection');
  assert.match(states[0], /^true\//);
  assert.deepEqual(await stage.boundingBox(), before);
  const zones = panel.getByRole('button', { name: /Contours en pointillés/ });
  await zones.click();
  const dropdown = page.locator('.dialkit-select-dropdown:visible');
  const option = dropdown.getByText('Zones du produit en main', { exact: true });
  await option.hover();
  const picker = await dropdown.elementHandle();
  const visibleWhileChoosing = await picker.evaluate(async list => {
    for (let i = 0; i < 24; i++) {
      await new Promise(requestAnimationFrame);
      if (!list.isConnected || !list.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    }
    return true;
  });
  assert.ok(visibleWhileChoosing, 'La liste Zones doit rester visible pendant le choix');
  await picker.dispose();
  await option.click();
  await dropdown.waitFor({ state: 'hidden' });
  await panel.getByRole('button', { name: /Contours en pointillés.*Zones du produit en main/ }).waitFor();
  assert.equal(await panel.isVisible(), true);
  assert.deepEqual(await stage.boundingBox(), before);
  await zones.press('Enter');
  await dropdown.waitFor();
  await page.keyboard.press('Escape');
  await dropdown.waitFor({ state: 'hidden' });
  assert.equal(await panel.isVisible(), true, 'Échap dans la liste doit fermer uniquement la liste');
  assert.equal(await zones.evaluate(button => button === document.activeElement), true);
  await page.keyboard.press('Shift+Escape');
  assert.equal(await panel.isVisible(), true);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await toggle.evaluate(e => e === document.activeElement), true);
  await page.keyboard.press('Enter');
  await panel.waitFor();
  assert.equal(await shade.getAttribute('aria-pressed'), 'true');
  await kitButton.click();
  await kit.waitFor();
  assert.equal(await panel.isVisible(), false);
  await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2);
  await kit.waitFor({ state: 'hidden' });
  await page.locator('.step-button').filter({ hasText: 'Teint' }).first().click();
  await panel.waitFor();
  await panel.locator('.collection-swatches button').first().click();
  await page.getByRole('button', { name: 'Teintes et calques', exact: true }).waitFor();
  assert.deepEqual(await stage.boundingBox(), before);
  await page.locator('.step-button').filter({ hasText: 'Rendu' }).click();
  // Étape Rendu en mode Simple (render-detail-v1, profil vierge) : la bascule remplace les vues techniques.
  await panel.getByRole('group', { name: 'Niveau des réglages' }).waitFor();
  const setupWidth = (await stage.boundingBox()).width;
  assert.ok(setupWidth < before.width);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      parcours: 'OK',
      sceneMaquillage: before.width,
      sceneAvecColonne: setupWidth,
      largeurGagnee: before.width - setupWidth,
    }),
  );
} finally {
  await browser.close();
}
