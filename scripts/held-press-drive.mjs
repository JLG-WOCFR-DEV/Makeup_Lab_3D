// Deux appuis rapides pendant la préparation d'un calque : ils doivent rester deux gestes distincts,
// sans trait qui les relie. Profil vierge, sans Enregistrer. Serveur du studio via Portly.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [];
let report;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 160));
  });
  await page.goto(process.env.PROOF_URL ?? 'http://127.0.0.1:5194/');
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
      timeout: 180000,
    });
  await ready();
  await page.waitForTimeout(3000);
  await page.locator('.step-button', { hasText: 'Teint' }).click();
  await page.waitForTimeout(800);
  await page.locator('.collection-swatches button').nth(0).click();
  await page.waitForTimeout(1500);
  await ready();
  const box = await page.locator('.stage canvas').first().boundingBox(),
    cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const before = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  // Le survol de la joue lance la réservation ; les deux appuis tombent pendant qu'elle est en cours.
  const a = [cx - 70, cy + 40],
    b = [cx + 70, cy + 40];
  await page.mouse.move(...a);
  await page.waitForFunction(() => !!window.__makeupLab.layerJob, null, { timeout: 3000 }).catch(() => {});
  const during = await page.evaluate(() => !!window.__makeupLab.layerJob);
  await page.mouse.down();
  await page.mouse.move(a[0] + 4, a[1] + 2);
  await page.mouse.up();
  await page.mouse.move(...b);
  await page.mouse.down();
  await page.mouse.move(b[0] + 4, b[1] + 2);
  await page.mouse.up();
  const stillHeld = await page.evaluate(() => !!window.__makeupLab.layerJob);
  await page.waitForFunction(() => !window.__makeupLab.layerJob && window.__makeupLab.diagnostics().interactive, null, {
    timeout: 180000,
  });
  await page.waitForTimeout(800);
  const look = await page.evaluate(() => window.__makeupLab.exportLook());
  const strokes = look.strokes.slice(before).map(s => ({
    samples: s.samples.length,
    span: s.samples.length ? Math.max(...s.samples.map(p => p.uv.u)) - Math.min(...s.samples.map(p => p.uv.u)) : 0,
  }));
  // Un trait reliant les deux appuis traverse une large plage de u ; chaque appui seul n'en couvre qu'une petite.
  const maxSpan = Math.max(0, ...strokes.map(s => s.span));
  report = {
    allocationDuringPresses: during,
    allocationStillPendingAfterPresses: stillHeld,
    newStrokes: strokes.length,
    maxSpanU: maxSpan,
    strokes,
    passed: !errors.length && strokes.length >= 2 && maxSpan < 0.05,
  };
} finally {
  await browser.close();
}
console.log(JSON.stringify({ ...report, errors: errors.slice(0, 8) }, null, 2));
if (!report?.passed) process.exitCode = 1;
