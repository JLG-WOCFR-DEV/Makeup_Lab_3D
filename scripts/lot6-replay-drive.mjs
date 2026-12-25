// Lot 6 · carte « Rejouer » d'un exemple de style : compacte et hors du visage sur mobile, inchangée sur bureau.
// Prérequis (via Portly) : bundle `output/lot6/dist` servi par node scripts/perf-static-serve.mjs 5473 output/lot6/dist apps/web-studio/public.
// Onglet `?example=` jetable : ce n'est pas l'étude de l'utilisateur, rien n'est enregistré.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5473/';
const STYLE = process.env.STYLE ?? 'soft-glam';
const out = 'output/lot6/replay';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const report = { url: URL, style: STYLE, runs: [] },
  errors = [];
const box = locator => locator.evaluate(el => el.getBoundingClientRect().toJSON());
try {
  for (const mobile of [true, false]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(new globalThis.URL(`?example=${STYLE}`, URL).href, { waitUntil: 'domcontentloaded' });
    const card = page.locator('.style-replay');
    await card.waitFor();
    await page.waitForFunction(
      () => window.__makeupLab?.diagnostics().interactive === true && !window.__makeupLab.arriving,
    );
    const stage = await box(page.locator('.stage')),
      rect = await box(card);
    const run = {
      mobile,
      card: { top: Math.round(rect.top - stage.top), height: Math.round(rect.height), width: Math.round(rect.width) },
      stageHeight: Math.round(stage.height),
    };
    if (mobile) {
      assert.equal(await card.evaluate(el => el.classList.contains('is-compact')), true, 'barre compacte sur mobile');
      // Zone du visage : les deux tiers supérieurs de la scène restent libres tant que les détails sont repliés.
      assert.ok(
        rect.top >= stage.top + stage.height * 0.66,
        `barre sous le visage (${Math.round(((rect.top - stage.top) / stage.height) * 100)} %)`,
      );
      const centre = await page.evaluate(() => {
        const r = document.querySelector('.stage').getBoundingClientRect();
        return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height * 0.4)?.closest('.style-replay');
      });
      assert.equal(centre, false, 'centre du visage libre');
      const toggle = card.getByRole('button', { name: 'Détails' });
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'détails repliés par défaut');
      assert.equal(await card.locator('.replay-chapters').isVisible(), false);
      for (const button of await card.locator('.replay-compact-row button').all()) {
        const b = await button.boundingBox();
        assert.ok(Math.min(b.width, b.height) >= 44, 'cibles de 44 px');
      }
      await page.screenshot({ path: `${out}/mobile-replie.png` });
      // Étape précédente puis suivante : le rejeu fonctionne depuis la barre.
      const status = card.locator('.replay-status');
      const before = await status.innerText();
      await card.getByRole('button', { name: 'Étape précédente' }).click();
      await page.waitForFunction(
        text =>
          document.querySelector('.style-replay .replay-status')?.innerText !== text &&
          !/rejeu…/.test(document.querySelector('.style-replay .replay-status')?.innerText ?? ''),
        before,
      );
      run.previous = await status.innerText();
      await card.getByRole('button', { name: 'Étape suivante' }).click();
      await page.waitForFunction(
        text => document.querySelector('.style-replay .replay-status')?.innerText === text,
        before,
      );
      await toggle.click();
      assert.equal(await card.getByRole('button', { name: 'Moins' }).getAttribute('aria-expanded'), 'true');
      await card.locator('.replay-chapters').waitFor();
      run.expandedTop = Math.round((await box(card)).top - stage.top);
      await page.screenshot({ path: `${out}/mobile-details.png` });
      await card.getByRole('button', { name: 'Masquer le rejeu' }).click();
      const reopen = page.locator('.style-replay-reopen');
      const r = await box(reopen);
      assert.ok(r.top >= stage.top + stage.height * 0.66, 'bouton de réouverture sous le visage');
      await reopen.click();
      await card.waitFor();
    } else {
      assert.equal(await card.evaluate(el => el.classList.contains('is-compact')), false, 'carte complète sur bureau');
      assert.ok(
        Math.abs(rect.top - stage.top - 64) <= 2 && Math.abs(rect.left - stage.left - 16) <= 2,
        'position historique (16 px, 64 px)',
      );
      await card.locator('.replay-chapters').waitFor();
      assert.ok(
        (await card.getByRole('button', { name: /Suivante/ }).count()) === 1 &&
          (await card.getByRole('button', { name: 'Masquer' }).count()) === 1,
      );
      await page.screenshot({ path: `${out}/bureau.png` });
    }
    report.runs.push(run);
    console.log(JSON.stringify(run));
    await context.close();
  }
  assert.deepEqual(errors, [], 'aucune erreur de page');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = String(error?.stack ?? error);
  report.errors = errors;
  throw error;
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log('rejeu mobile et bureau : OK');
