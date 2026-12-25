// Lot 5.1 : rejeu pas à pas d'un exemple, badges de carnation du nuancier, bilan de trousse et coaching guidé.
// Bundle figé (perf-qualification.vite.config.mjs) servi par perf-static-serve.mjs via Portly ; Chrome for Testing
// sans écran, profil jetable, aucune étude de l'utilisateur. Usage : node scripts/lot5-guidance-drive.mjs http://127.0.0.1:5252/
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.argv[2] ?? 'http://127.0.0.1:5252/',
  out = process.env.OUT ?? 'output/lot5-guidance';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = {},
  errors = [];
const open = async (query, face) => {
  const page = await (
    await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  ).newPage();
  // Visage choisi comme par la galerie : la préférence locale du profil jetable.
  if (face) await page.addInitScript(face => localStorage.setItem('makeup-lab.face.v1', face), face);
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300));
  });
  const url = new URL(base);
  for (const [key, value] of new URLSearchParams(query)) url.searchParams.set(key, value);
  await page.goto(url.href);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.arriving, null, {
    timeout: 240000,
  });
  return page;
};
const idle = page =>
  page.waitForFunction(() => window.__makeupLab.canMutate() && !window.__makeupLab.snapshot.busy, null, {
    timeout: 240000,
  });
const strokes = page => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
try {
  // 1. Rejeu pas à pas.
  let page = await open('?step=styles&example=soft-glam');
  await page.waitForSelector('.style-replay', { timeout: 120000 });
  await idle(page);
  report.complet = await strokes(page);
  report.chapitres = await page.locator('.replay-chapters li').allTextContents();
  await page.getByRole('button', { name: 'Recommencer depuis le visage nu' }).click();
  await page.waitForTimeout(300);
  await idle(page);
  report.recommencer = { gestes: await strokes(page), statut: await page.locator('.replay-status').textContent() };
  report.suivantes = [];
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Suivante', exact: true }).click();
    await page.waitForTimeout(300);
    await idle(page);
    await page.waitForFunction(() => !document.querySelector('.replay-status')?.textContent?.includes('cours'), null, {
      timeout: 120000,
    });
    report.suivantes.push({ gestes: await strokes(page), statut: await page.locator('.replay-status').textContent() });
  }
  await page.screenshot({ path: `${out}/rejeu-etape-3.png` });
  await page.getByRole('button', { name: 'Précédente', exact: true }).click();
  await page.waitForTimeout(300);
  await idle(page);
  await page.waitForFunction(() => !document.querySelector('.replay-status')?.textContent?.includes('cours'), null, {
    timeout: 120000,
  });
  report.precedente = await strokes(page);
  const cached = await page.evaluate(() => window.__makeupLab.diagnostics().replay.last);
  assert.ok(cached.fromBoundary > 0, 'Le chapitre déjà visité doit reprendre un checkpoint');
  report.reprise = await page.evaluate(async cached => {
    const studio = window.__makeupLab;
    const digest = async () => {
      const { checkpoint } = await studio.captureProject();
      return Promise.all(
        [checkpoint.scalar, checkpoint.material, checkpoint.brush?.values]
          .filter(Boolean)
          .map(async field => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', field))).join('.')),
      );
    };
    const warm = await digest(),
      look = studio.exportLook();
    await studio.loadProject({ look });
    const full = studio.diagnostics().replay.last;
    return {
      identique: JSON.stringify(warm) === JSON.stringify(await digest()),
      gestesRejoues: [full.replayedStrokes, cached.replayedStrokes],
      ms: [full.ms, cached.ms],
    };
  }, cached);
  assert.equal(report.reprise.identique, true);
  await page.getByRole('button', { name: /^Aller au chapitre 1 ·/ }).click();
  await idle(page);
  await page.waitForFunction(() => document.querySelector('.replay-status')?.textContent.includes('Étape 1 sur'));
  await page.context().close();
  // 2. Badges, coaching, bilan (visage foncé : Asha).
  page = await open('?step=complexion', 'asha');
  await idle(page);
  await page.locator('.inspector-toggle').click();
  report.badges = {
    adapte: await page.locator('.collection-swatches .shade-fit.is-fit').count(),
    autre: await page.locator('.collection-swatches .shade-fit.is-other').count(),
  };
  // Une teinte au pinceau, pour que le coaching de l'étape apparaisse.
  await page.locator('.collection-swatches button').first().click();
  await page.waitForTimeout(1500);
  await idle(page);
  report.conseil = await page
    .locator('.shade-advice')
    .first()
    .textContent()
    .catch(() => null);
  await page.keyboard.press('Escape');
  const coach = page.locator('.coach-open');
  report.coachVisible = await coach.count();
  if (report.coachVisible) {
    const before = await page.evaluate(() => window.__makeupLab.options.zoneOutlines ?? 'off');
    await coach.click();
    await page.waitForTimeout(800);
    report.coach = {
      pointillesAvant: before,
      pointillesPendant: await page.evaluate(() => window.__makeupLab.options.zoneOutlines),
    };
    const dragUV = async (start, end) => {
      const [a, b] = await page.evaluate(
        points => points.map(([u, v]) => window.__makeupLab.screenPoint({ u, v }, 'skin')),
        [start, end],
      );
      assert.ok(a && b);
      await page.mouse.move(a.x, a.y);
      await page.waitForTimeout(250);
      await page.mouse.down();
      for (let i = 1; i <= 14; i++) {
        await page.mouse.move(a.x + ((b.x - a.x) * i) / 14, a.y + ((b.y - a.y) * i) / 14);
        await page.waitForTimeout(20);
      }
      await page.mouse.up();
      await page.waitForTimeout(550);
      await idle(page);
    };
    await dragUV([0.36, 0.545], [0.305, 0.545]);
    report.coach.gestes = await strokes(page);
    report.coach.statut = await page.locator('.coach-status').textContent();
    // coach-goals-v2 : second objectif de l'étape (estomper), validé par un geste à l'estompeur.
    await page.keyboard.press('s');
    await page.waitForTimeout(600);
    await dragUV([0.35, 0.545], [0.32, 0.545]);
    assert.match(await page.locator('.coach-status').textContent(), /Objectif 2 sur 2/);
    const radius = await page.evaluate(
      () => window.__makeupLab.exportLook().strokes.find(s => s.mode === 'deposit').radiusUV,
    );
    await dragUV([0.35, 0.545 + radius * 0.72], [0.32, 0.545 + radius * 0.72]);
    report.coach.gestesEstompe = await strokes(page);
    report.coach.objectifs = await page
      .locator('.coach-objectives li')
      .evaluateAll(items => items.map(item => `${item.className || 'à faire'} : ${item.textContent}`));
    report.coach.statutFinal = await page.locator('.coach-status').textContent();
    if (!report.coach.statutFinal.includes('Étape réussie')) {
      report.coach.journal = await page.evaluate(() => {
        const look = window.__makeupLab.exportLook();
        return look.strokes.map(s => ({
          mode: s.mode,
          region: look.layers.find(l => l.id === s.layerId)?.region,
          points: s.samples.length,
        }));
      });
    }
    assert.match(report.coach.statutFinal, /Étape réussie/);
    const undo = page.getByRole('button', { name: 'Annuler la dernière action' });
    await undo.click();
    await idle(page);
    await page.waitForFunction(() =>
      document.querySelector('.coach-status')?.textContent?.includes('Objectif 2 sur 2'),
    );
    await page.getByRole('button', { name: 'Rétablir la dernière action' }).click();
    await idle(page);
    await page.waitForFunction(() => document.querySelector('.coach-status')?.textContent?.includes('Étape réussie'));
    report.coach.historique = true;
    await page.screenshot({ path: `${out}/coaching.png` });
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.waitForTimeout(500);
    report.coach.pointillesApres = await page.evaluate(() => window.__makeupLab.options.zoneOutlines ?? 'off');
  }
  await page.getByRole('button', { name: 'Styles', exact: true }).click();
  await page.getByRole('button', { name: 'Bilan des teintes de ma trousse' }).click();
  await page.getByRole('button', { name: 'Mesurer la couleur des pommettes' }).click();
  const measurement = page.getByRole('region', { name: 'Couleur des pommettes' });
  await measurement.getByText(/Joue droite/).waitFor();
  report.couleur = await measurement.innerText();
  assert.match(report.couleur, /Joue droite[^\n]*ΔE (?!0 ·)\d/);
  assert.match(report.couleur, /Joue gauche[^\n]*ΔE 0 · ΔL\* 0/);
  report.zoneSurvolee = await page.evaluate(() => window.__makeupLab.snapshot.hover?.label ?? null);
  await page.context().close();
  page = await open('?step=styles', 'zuri');
  await idle(page);
  await page.getByRole('button', { name: 'Bilan des teintes de ma trousse' }).click();
  report.bilan = await page.locator('#kit-advice').textContent();
  await page.getByRole('button', { name: 'Mesurer la couleur des pommettes' }).click();
  const bare = page.getByRole('region', { name: 'Couleur des pommettes' });
  await bare.getByText(/Joue droite/).waitFor();
  const bareText = await bare.innerText();
  assert.equal([...bareText.matchAll(/ΔE 0 · ΔL\* 0/g)].length, 2);
  await page.screenshot({ path: `${out}/bilan.png` });
} catch (e) {
  report.échec = String(e).slice(0, 400);
}
report.erreurs = errors;
console.log(JSON.stringify(report, null, 1));
await browser.close();
if (report.échec || errors.length || !report.coach?.historique) process.exitCode = 1;
