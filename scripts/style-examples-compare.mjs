// Lot 6 : compare les exemples rejouables avant/après régénération, puis parcourt chaque nouvel exemple chapitre par
// chapitre (style-replay-v1). Deux bundles figés servis par Portly : l'ancien (exemples d'origine) et le nouveau.
// Profils jetables, aucune écriture dans l'étude courante. Captures et montages dans OUT (output/ par défaut).
// Usage : node scripts/style-examples-compare.mjs http://127.0.0.1:5462/ http://127.0.0.1:5463/
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const [before = 'http://127.0.0.1:5462/', after = 'http://127.0.0.1:5463/'] = process.argv.slice(2);
const out = process.env.OUT ?? 'output/lot6-exemples/comparaison';
await mkdir(out, { recursive: true });
const ids = (process.env.STYLES ?? 'clean-girl,smoky,old-hollywood,latte,soft-glam,douyin').split(',');
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = { charge: loadavg().map(v => +v.toFixed(1)), styles: {} },
  errors = [];
const idle = page =>
  page.waitForFunction(
    () =>
      window.__makeupLab.canMutate() &&
      !window.__makeupLab.snapshot.busy &&
      !document.querySelector('.replay-status')?.textContent?.includes('cours'),
    null,
    { timeout: 240000 },
  );
const strokes = page => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
async function open(base, id) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(`${id}: ${String(e).slice(0, 300)}`));
  await page.goto(new URL(`?step=styles&example=${id}`, base).href);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.arriving, null, {
    timeout: 240000,
  });
  await page.waitForSelector('.style-replay', { timeout: 240000 });
  await idle(page);
  return page;
}
async function capture(page, path) {
  await page.evaluate(() => {
    const lab = window.__makeupLab;
    lab.setOptions({ ...lab.options, before: false, view: 'material', tool: 'orbit' });
    lab.view('front');
  });
  await page.waitForTimeout(2500);
  await page.locator('.stage canvas').first().screenshot({ path });
}
try {
  for (const id of ids) {
    const entry = (report.styles[id] = {});
    const old = await open(before, id);
    entry.avant = {
      gestes: await strokes(old),
      version: await old.evaluate(() => window.__makeupLab.exportLook().schemaVersion),
    };
    await capture(old, `${out}/${id}-avant.png`);
    await old.context().close();
    const page = await open(after, id),
      total = await strokes(page);
    entry.après = { gestes: total, version: await page.evaluate(() => window.__makeupLab.exportLook().schemaVersion) };
    await capture(page, `${out}/${id}-apres.png`);
    // Chapitres : chaque chapitre ajoute des gestes, le dernier rend le journal complet.
    const chapters = await page.locator('.replay-chapters li button').count(),
      counts = [];
    for (let n = 1; n <= chapters; n++) {
      await page.getByRole('button', { name: new RegExp(`^Aller au chapitre ${n} ·`) }).click();
      await page.waitForTimeout(300);
      await idle(page);
      counts.push(await strokes(page));
    }
    entry.chapitres = counts;
    assert.ok(
      counts.every((count, i) => i === 0 || count > counts[i - 1]),
      `${id} : chapitres non croissants`,
    );
    assert.equal(counts.at(-1), total, `${id} : le dernier chapitre doit rendre le journal complet`);
    await page.context().close();
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      `${out}/${id}-avant.png`,
      '-i',
      `${out}/${id}-apres.png`,
      '-filter_complex',
      'hstack=2',
      `${out}/${id}-avant-apres.png`,
    ]);
    console.log(JSON.stringify({ id, ...entry }));
  }
} catch (error) {
  report.échec = String(error).slice(0, 500);
} finally {
  await browser.close();
}
report.erreurs = errors;
report.chargeFin = loadavg().map(v => +v.toFixed(1));
await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
