import { selectEngines } from './proof-engines.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  for (const backend of selectEngines(['gpu', 'webgl'], '', b => b)) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto((process.env.PROOF_URL ?? 'http://127.0.0.1:5521/') + '?step=lips&backend=' + backend);
    await page.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 120000 });
    const panel = page.locator('#studio-inspector');
    if (!(await panel.isVisible())) await page.locator('.inspector-toggle').click();
    const shade = panel.locator('.collection-swatches button').nth(1);
    await shade.waitFor();
    await page.evaluate(() => {
      const s = window.__makeupLab;
      s.pinFaceMotion(s.faceDirector.rest());
      s.view('front');
    });
    const study = () => page.evaluate(() => JSON.stringify(window.__makeupLab.exportLook()));
    const pixels = () =>
      page.evaluate(async () => {
        const s = window.__makeupLab;
        s.renderHairShadow();
        s.lighting.render();
        const c = new OffscreenCanvas(s.renderer.domElement.width, s.renderer.domElement.height),
          ctx = c.getContext('2d');
        ctx.drawImage(s.renderer.domElement, 0, 0);
        return Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', ctx.getImageData(0, 0, c.width, c.height).data)),
        );
      });
    const visible = () => page.evaluate(() => !!window.__makeupLab.shadePreview?.mesh.visible);
    const original = await study();
    await page.waitForTimeout(1000);
    const photo = () =>
      page.evaluate(async () => {
        const canvas = await window.__makeupLab.captureLookImages('photo');
        const bytes = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
      });
    const basePhoto = await photo();
    const before = await pixels();
    await shade.hover();
    assert.equal(await visible(), true);
    assert.notDeepEqual(await pixels(), before);
    assert.equal(await study(), original);
    await page.mouse.move(1, 1);
    assert.equal(await visible(), false);
    assert.deepEqual(await pixels(), before);
    await page.keyboard.press('Tab');
    await shade.focus();
    assert.equal(await visible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await visible(), false);
    assert.equal(await study(), original);
    await shade.blur();
    await shade.focus();
    assert.equal(await visible(), true);
    assert.deepEqual(await photo(), basePhoto);
    assert.equal(await visible(), false);
    await shade.blur();
    await shade.focus();
    assert.equal(await visible(), true);
    const shadowExcluded = await page.evaluate(() => {
      const s = window.__makeupLab,
        mesh = s.shadePreview.mesh;
      s.setOptions({ ...s.options, before: true });
      return !mesh.castShadow && mesh.userData.skipAOPrepass && !mesh.visible;
    });
    assert.equal(shadowExcluded, true);
    await page.evaluate(() => {
      const s = window.__makeupLab;
      s.setOptions({ ...s.options, before: false });
    });
    // Appui prolongé puis clic de compatibilité : la teinte reste extérieure à l'étude.
    await shade.dispatchEvent('pointerdown', { pointerType: 'touch' });
    await page.waitForTimeout(450);
    assert.equal(await visible(), true);
    await shade.dispatchEvent('pointerup', { pointerType: 'touch' });
    await shade.dispatchEvent('click', { detail: 1 });
    assert.equal(await study(), original);
    assert.equal(await visible(), false);
    await shade.click();
    assert.notEqual(await study(), original);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        backend: await page.evaluate(() => window.__makeupLab.snapshot.backend),
        pixelsRestaures: true,
        lookInchange: true,
      }),
    );
    await page.close();
  }
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  await mobile.goto((process.env.PROOF_URL ?? 'http://127.0.0.1:5521/') + '?step=lips');
  await mobile.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 120000 });
  await mobile.locator('.mobile-nav').getByRole('button', { name: 'Maquillage' }).tap();
  const button = mobile.locator('#studio-inspector .collection-swatches button').nth(1);
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  const cdp = await mobile.context().newCDPSession(mobile);
  const old = await mobile.evaluate(() => JSON.stringify(window.__makeupLab.exportLook()));
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  await mobile.waitForFunction(() => window.__makeupLab.shadePreview?.mesh.visible);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.waitForTimeout(300);
  assert.equal(await mobile.evaluate(() => !!window.__makeupLab.shadePreview.mesh.visible), false);
  assert.equal(await mobile.evaluate(() => JSON.stringify(window.__makeupLab.exportLook())), old);
  await button.tap();
  await mobile.waitForFunction(old => JSON.stringify(window.__makeupLab.exportLook()) !== old, old);
  console.log('Appui long et toucher bref validés en émulation tactile.');
  await mobile.close();
} finally {
  await browser.close();
}
