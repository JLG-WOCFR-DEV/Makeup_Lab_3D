// face-smile-v1 dans le studio réel : clic sur Sourire, puis Garder le sourire, par l'interface DialKit. Sans écran, profil vierge,
// rien n'est peint ni enregistré. SMILE_URL=http://127.0.0.1:3020/ node scripts/face-smile-ui-drive.mjs
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const url = process.env.SMILE_URL ?? 'http://127.0.0.1:3020/', out = resolve(process.env.SMILE_OUTPUT ?? 'output/face-smile-ui');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
const report = { url, checks: [] }, check = (ok, label) => { report.checks.push({ ok, label }); if (!ok) throw new Error(label); };
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(url);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && window.__makeupLab.snapshot.hairShown, null, { timeout: 240000 });
  check(await page.evaluate(() => window.__makeupLab.snapshot.faceSmileAvailable), 'Visage cuit en face-motion-v2');
  const smile = () => page.evaluate(() => window.__makeupLab.faceDirector.weights[16]);
  const face = page.locator('canvas').first();
  await page.getByRole('button', { name: 'Visage vivant' }).click();
  await page.getByRole('button', { name: 'Sourire', exact: true }).scrollIntoViewIfNeeded();
  await face.screenshot({ path: resolve(out, 'neutre.png') });
  await page.getByRole('button', { name: 'Sourire', exact: true }).click();
  await page.waitForTimeout(900); report.played = await smile();
  await face.screenshot({ path: resolve(out, 'sourire-joue.png') });
  check(report.played > .9, 'Le bouton Sourire monte le grand sourire');
  await page.waitForTimeout(3500); report.after = await smile();
  check(report.after < .01, 'Le sourire joué revient au neutre');
  await page.getByRole('radiogroup', { name: 'Garder le sourire' }).getByRole('radio', { name: 'On' }).click();
  await page.waitForTimeout(4500); report.held = await smile();
  report.heldOption = await page.evaluate(() => window.__makeupLab.options.faceSmile);
  await face.screenshot({ path: resolve(out, 'sourire-garde.png') });
  check(report.heldOption === true && report.held > .99, 'Garder le sourire le maintient');
  report.stored = await page.evaluate(() => Object.keys(localStorage).filter(key => /smile/i.test(key) || /smile/i.test(localStorage.getItem(key) ?? '')));
  check(report.stored.length === 0, 'Le sourire maintenu n’est pas mémorisé');
  report.error = await page.evaluate(() => window.__makeupLab.snapshot.error);
  check(!report.error, 'Aucune erreur du studio');
} finally { await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 1)); await browser.close(); }
console.log(JSON.stringify(report, null, 1));
