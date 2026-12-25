import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const rows = [];
try {
  for (const port of [5483, 5484])
    for (const width of [1440, 390]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 900 },
        isMobile: width === 390,
        hasTouch: width === 390,
      });
      page.setDefaultTimeout(15000);
      await page.goto('http://127.0.0.1:' + port + '/?step=face');
      await page.waitForFunction(
        () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
        null,
        { timeout: 120000 },
      );
      const welcome = page.getByRole('button', { name: 'Fermer l’accueil' });
      if (await welcome.isVisible()) await welcome.click();
      if (width === 390) await page.locator('.mobile-nav').getByRole('button', { name: 'Personnage' }).click();
      rows.push({
        port,
        width,
        ...(await page
          .locator('#studio-inspector')
          .evaluate(el => ({ hauteur: el.scrollHeight, visible: el.checkVisibility() }))),
      });
      if (port === 5484) {
        if (width === 390) await page.getByRole('button', { name: 'Fermer les réglages' }).click();
        await page.getByRole('button', { name: 'Guide', exact: true }).click();
        await page
          .locator('#studio-help')
          .getByRole('button', { name: /Tutoriel de/ })
          .click();
        await page.locator('dialog[open]').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('#studio-help').getByRole('button', { name: 'Raccourcis' }).click();
        await page.getByRole('button', { name: 'Fermer l’aide' }).click();
        await page.keyboard.press('Control+k');
        await page.getByRole('searchbox').fill('Vue · Lèvres');
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#studio-help').count(), 0, 'Le Guide reste fermé après Entrée');
        await page.getByRole('button', { name: 'Essayer', exact: true }).click();
        await page.getByRole('button', { name: 'Caméra', exact: true }).click();
        await page.getByRole('button', { name: 'Activer la caméra' }).waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('combobox', { name: 'Affichage du maquillage' }).selectOption('before');
        await page.waitForFunction(() => window.__makeupLab.options.before);
        if (width === 1440) {
          await page.keyboard.press('Control+k');
          const search = page.getByRole('searchbox');
          await search.fill('Teinte ·');
          await search.press('Enter');
          await page.waitForFunction(() => window.__makeupLab.options.tool === 'deposit');
          const start = await page.evaluate(() => {
            const s = window.__makeupLab;
            return { r: s.options.radius, p: s.options.pressure, d: s.camera.position.distanceTo(s.controls.target) };
          });
          await page
            .locator('.stage canvas')
            .first()
            .dispatchEvent('wheel', { deltaY: -100, altKey: true, cancelable: true, bubbles: true });
          await page.waitForFunction(r => window.__makeupLab.options.radius > r, start.r);
          await page
            .locator('.stage canvas')
            .first()
            .dispatchEvent('wheel', { deltaY: 100, shiftKey: true, cancelable: true, bubbles: true });
          await page.waitForFunction(p => window.__makeupLab.options.pressure < p, start.p);
          const distance = await page.evaluate(() => {
            const s = window.__makeupLab;
            return s.camera.position.distanceTo(s.controls.target);
          });
          assert.ok(Math.abs(distance - start.d) < 0.00001, 'La molette modifiée conserve le zoom');
          await page.goto('http://127.0.0.1:5484/?example=soft-glam&step=makeup');
          await page.waitForFunction(
            () => window.__makeupLab?.canMutate() && window.__makeupLab.getLayers().length > 0,
            null,
            { timeout: 150000 },
          );
          const inspector = page.locator('#studio-inspector');
          if (!(await inspector.isVisible())) await page.locator('.inspector-toggle').click();
          const layers = inspector.locator('.layers-section');
          await layers.locator('summary').first().click();
          await layers.locator('.layer-group > summary').first().click();
          await layers.locator('.layer-row').first().click({ button: 'right' });
          assert.equal(await page.locator('.layer-actions:popover-open').count(), 1);
          await page.keyboard.press('Escape');
        }
      }
      await page.close();
    }
  console.log(rows);
  await writeFile('output/lot23/panels.json', JSON.stringify(rows, null, 2));
} finally {
  await browser.close();
}
