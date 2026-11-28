// Lot 5.1 : rejeu pas à pas d'un exemple, badges de carnation du nuancier, bilan de trousse et coaching guidé.
// Bundle figé (perf-qualification.vite.config.mjs) servi par perf-static-serve.mjs via Portly ; Chrome for Testing
// sans écran, profil jetable, aucune étude de l'utilisateur. Usage : node scripts/lot5-guidance-drive.mjs http://127.0.0.1:5252/
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:5252/', out = process.env.OUT ?? 'output/lot5-guidance'; await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
const report = {}, errors = [];
const open = async (query, face) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  // Visage choisi comme par la galerie : la préférence locale du profil jetable.
  if (face) await page.addInitScript(face => localStorage.setItem('makeup-lab.face.v1', face), face);
  page.on('pageerror', e => errors.push(String(e).slice(0, 300))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  await page.goto(new URL(query, base).href);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive, null, { timeout: 240000 });
  return page;
};
const idle = page => page.waitForFunction(() => window.__makeupLab.canMutate() && !window.__makeupLab.snapshot.busy, null, { timeout: 240000 });
const strokes = page => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
try {
  // 1. Rejeu pas à pas.
  let page = await open('?step=styles&example=soft-glam');
  await page.waitForSelector('.style-replay', { timeout: 120000 }); await idle(page);
  report.complet = await strokes(page);
  report.chapitres = await page.locator('.replay-chapters li').allTextContents();
  await page.getByRole('button', { name: 'Recommencer depuis le visage nu' }).click(); await page.waitForTimeout(300); await idle(page);
  report.recommencer = { gestes: await strokes(page), statut: await page.locator('.replay-status').textContent() };
  report.suivantes = [];
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Suivante', exact: true }).click(); await page.waitForTimeout(300); await idle(page);
    await page.waitForFunction(() => !document.querySelector('.replay-status')?.textContent?.includes('cours'), null, { timeout: 120000 });
    report.suivantes.push({ gestes: await strokes(page), statut: await page.locator('.replay-status').textContent() });
  }
  await page.screenshot({ path: `${out}/rejeu-etape-3.png` });
  await page.getByRole('button', { name: 'Précédente', exact: true }).click(); await page.waitForTimeout(300); await idle(page);
  await page.waitForFunction(() => !document.querySelector('.replay-status')?.textContent?.includes('cours'), null, { timeout: 120000 });
  report.precedente = await strokes(page);
  await page.context().close();
  // 2. Badges, coaching, bilan (visage foncé : Asha).
  page = await open('?step=complexion', 'asha'); await idle(page);
  report.badges = { adapte: await page.locator('.collection-swatches .shade-fit.is-fit').count(), autre: await page.locator('.collection-swatches .shade-fit.is-other').count() };
  // Une teinte au pinceau, pour que le coaching de l'étape apparaisse.
  await page.locator('.collection-swatches button').first().click(); await page.waitForTimeout(1500); await idle(page);
  report.conseil = await page.locator('.shade-advice').first().textContent().catch(() => null);
  const coach = page.locator('.coach-open');
  report.coachVisible = await coach.count();
  if (report.coachVisible) {
    const before = await page.evaluate(() => window.__makeupLab.options.zoneOutlines ?? 'off');
    await coach.click(); await page.waitForTimeout(800);
    report.coach = { pointillesAvant: before, pointillesPendant: await page.evaluate(() => window.__makeupLab.options.zoneOutlines) };
    const box = await page.locator('.stage canvas').first().boundingBox();
    const x = box.x + box.width * .4, y = box.y + box.height * .55;
    await page.mouse.move(x, y); await page.waitForTimeout(400); await page.mouse.down();
    for (let i = 1; i <= 16; i++) { await page.mouse.move(x - i * 3, y + i * 1.5); await page.waitForTimeout(20); }
    await page.mouse.up(); await page.waitForTimeout(1500);
    report.coach.gestes = await strokes(page);
    report.coach.statut = await page.locator('.coach-status').textContent();
    // coach-goals-v2 : second objectif de l'étape (estomper), validé par un geste à l'estompeur.
    await page.keyboard.press('s'); await page.waitForTimeout(600);
    await page.mouse.move(x - 40, y + 20); await page.waitForTimeout(300); await page.mouse.down();
    for (let i = 1; i <= 16; i++) { await page.mouse.move(x - 40 + i * 2, y + 20 - i); await page.waitForTimeout(20); }
    await page.mouse.up(); await page.waitForTimeout(1500);
    report.coach.gestesEstompe = await strokes(page);
    report.coach.objectifs = await page.locator('.coach-objectives li').evaluateAll(items => items.map(item => `${item.className || 'à faire'} : ${item.textContent}`));
    report.coach.statutFinal = await page.locator('.coach-status').textContent();
    await page.screenshot({ path: `${out}/coaching.png` });
    await page.getByRole('button', { name: 'Fermer', exact: true }).click(); await page.waitForTimeout(500);
    report.coach.pointillesApres = await page.evaluate(() => window.__makeupLab.options.zoneOutlines ?? 'off');
  }
  report.zoneSurvolee = await page.evaluate(() => window.__makeupLab.snapshot.hover?.label ?? null);
  await page.context().close();
  page = await open('?step=styles', 'zuri'); await idle(page);
  await page.getByRole('button', { name: 'Bilan des teintes de ma trousse' }).click();
  report.bilan = await page.locator('#kit-advice').textContent();
  await page.screenshot({ path: `${out}/bilan.png` });
} catch (e) { report.échec = String(e).slice(0, 400); }
report.erreurs = errors;
console.log(JSON.stringify(report, null, 1));
await browser.close();
