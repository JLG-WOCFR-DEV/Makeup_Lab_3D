// Ouvre tous les exemples de styles dans des onglets isolés, puis vérifie édition, export et étude d’origine.
// MOBILE=1 : téléphone. ONLY=clean-girl,smoky : quelques styles. HALF=1|2 : une moitié, pour deux exécutions en parallèle.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { DESKTOP, MOBILE, address, compareTo, goToStep, interactive, launchStudio } from './studio-ui.mjs';

const EXAMPLES = new URL('../apps/web-studio/src/assets/style-examples/', import.meta.url);
const browser = await launchStudio();
const errors = [];
const mobile = process.env.MOBILE === '1';
try {
  const context = await browser.newContext({
    ...(mobile ? MOBILE : DESKTOP),
    reducedMotion: 'reduce',
  });
  context.on('page', page => page.on('pageerror', e => errors.push(String(e))));
  const source = await context.newPage();
  await source.goto(address('?step=styles'));
  await interactive(source);
  const links = source.locator('.style-example-link');
  // Le panneau Styles est chargé à la demande : attendre ses liens avant de les compter.
  await links.first().waitFor({ timeout: 180000 });
  // Chaque journal du dossier a son lien, et chaque lien son journal.
  const expected = (await readdir(EXAMPLES)).map(file => file.replace('.look.json', '')).sort(),
    ids = await links.evaluateAll(all => all.map(a => new URL(a.href).searchParams.get('example')));
  assert.deepEqual([...ids].sort(), expected);
  const only = process.env.ONLY?.split(','),
    half = Number(process.env.HALF ?? 0),
    kept = ids.filter((id, i) => (!only || only.includes(id)) && (!half || i % 2 === half - 1));
  const originalUrl = source.url();
  for (const id of kept) {
    const link = links.nth(ids.indexOf(id)),
      look = JSON.parse(await readFile(new URL(`${id}.look.json`, EXAMPLES)));
    const started = Date.now();
    const [demo] = await Promise.all([context.waitForEvent('page'), link.click()]);
    const strokes = () => demo.evaluate(() => window.__makeupLab.strokeCount);
    const waitForPaint = async () => {
      await demo.waitForFunction(
        total => {
          const error = document.querySelector('.stage-message.error');
          if (error) throw Error(error.textContent);
          const studio = window.__makeupLab;
          return studio?.strokeCount === total && studio.diagnostics().interactive;
        },
        look.strokes.length,
        { timeout: 180000 },
      );
    };
    await waitForPaint();
    const openMs = Date.now() - started;
    for (const [side, before] of [
      ['Avant', true],
      ['Après', false],
    ]) {
      await compareTo(demo, side);
      await demo.waitForFunction(value => !!window.__makeupLab.options.before === value, before, { timeout: 10000 });
    }
    if (id === 'clean-girl') {
      await demo.getByRole('button', { name: 'Annuler la dernière action', exact: true }).click();
      await demo.waitForFunction(
        total => window.__makeupLab.strokeCount < total && window.__makeupLab.diagnostics().interactive,
        look.strokes.length,
        { timeout: 120000 },
      );
      await demo.getByRole('button', { name: 'Rétablir la dernière action', exact: true }).click();
      await waitForPaint();
      // Sur mobile, la carte de rejeu (style-replay-v1) recouvre le visage : la masquer avant de retoucher.
      const hide = demo.locator('.style-replay').getByRole('button', { name: /^Masquer/ });
      if (mobile && (await hide.count())) await hide.first().click();
      // Une étape de maquillage équipe son pinceau ; réglages refermés, le visage reprend sa place.
      await goToStep(demo, 'Teint');
      await demo.waitForFunction(() => window.__makeupLab.options.tool === 'deposit', null, { timeout: 30000 });
      if (mobile) await demo.getByRole('button', { name: 'Fermer les réglages' }).click();
      else await demo.keyboard.press('Escape');
      await demo.waitForFunction(
        () => {
          const { inset, target } = window.__makeupLab.viewState();
          return window.__makeupLab.diagnostics().interactive && JSON.stringify(inset) === JSON.stringify(target);
        },
        null,
        { timeout: 30000 },
      );
      const point = await demo.evaluate(() => {
        const r = document.querySelector('.stage canvas').getBoundingClientRect();
        for (let v = 0.4; v < 0.7; v += 0.02)
          for (let u = 0.52; u < 0.82; u += 0.02) {
            const [x, y] = [r.left + r.width * u, r.top + r.height * v];
            if (/Cheek/.test(window.__makeupLab.regionAtScreen(x, y)?.region ?? '')) return [x, y];
          }
        return null;
      });
      assert.ok(point, 'joue introuvable à l’écran');
      if (mobile) await demo.touchscreen.tap(...point);
      else await demo.mouse.click(...point);
      await demo.waitForFunction(total => window.__makeupLab.strokeCount > total, look.strokes.length, {
        timeout: 60000,
      });
      const download = demo.waitForEvent('download', { timeout: 120000 });
      await demo.getByRole('button', { name: 'Enregistrer une copie .makeup' }).click();
      const project = await download;
      assert.equal(await project.failure(), null);
      assert.equal(project.suggestedFilename(), 'clean-girl.makeup');
    }
    console.log(JSON.stringify({ id, strokes: await strokes(), openMs, mobile }));
    await demo.close();
    assert.equal(source.url(), originalUrl);
    assert.equal(await source.evaluate(() => window.__makeupLab.strokeCount), 0);
  }
  assert.deepEqual(errors, []);
  console.log(`${kept.length} exemples sur ${ids.length} : OK`);
} finally {
  await browser.close();
}
