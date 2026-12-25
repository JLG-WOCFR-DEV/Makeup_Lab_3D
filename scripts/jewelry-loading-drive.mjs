// Bijoux à la demande, vrai studio, profil vierge : premier téléchargement sans géométrie, un fichier au choix, panne réseau
// puis nouvel essai, bijou mémorisé prêt dès l'ouverture. Usage : node scripts/jewelry-loading-drive.mjs <url>
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const b = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
mkdirSync('output/jewelry-loading', { recursive: true });
const context = await b.newContext({ viewport: { width: 1440, height: 900 } }),
  errors = [],
  model = u => /(atelier-|grab3d)[\w-]*\.(js|json)/.exec(u)?.[0],
  report = {};
const open = async () => {
  const page = await context.newPage(),
    seen = [];
  page.on('request', r => {
    const m = model(r.url());
    if (m) seen.push(m);
  });
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  await page.goto(process.argv[2] + '/?step=jewelry');
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      !window.__makeupLab.snapshot.preparingShaders,
    null,
    { timeout: 120000 },
  );
  await page.waitForTimeout(1500);
  return { page, seen };
};
const wear = (page, left) =>
  page.evaluate(async left => {
    const lab = window.__makeupLab;
    lab.setOptions({
      ...lab.options,
      jewelry: { model: 'face-jewelry-v2', slots: { leftLobe1: left }, metal: 'gold', size: 1, individual: {} },
    });
    const t = performance.now();
    while (performance.now() - t < 4000) {
      await new Promise(r => setTimeout(r, 20));
      const j = lab.surface.jewelry;
      if (j.error?.includes('chargé') || j.settings.slots.leftLobe1 === left) break;
    }
    const j = lab.surface.jewelry;
    return {
      ms: Math.round(performance.now() - t),
      shown: j.settings.slots.leftLobe1,
      pendants: j.pendantCount,
      error: j.error,
      tri: j.triangles,
    };
  }, left);
{
  const { page, seen } = await open();
  report.ouverture = [...seen];
  report.poire = await wear(page, 'atelier-pear');
  report.apresPoire = [...seen];
  await page.evaluate(() => window.__makeupLab.view('left-ear'));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'output/jewelry-loading/poire.png' });
  let cut = true;
  await page.route(/atelier-fan/, r => (cut ? r.abort() : r.continue()));
  report.panne = await wear(page, 'atelier-fan');
  cut = false;
  report.reprise = await wear(page, 'atelier-fan');
  report.tous = [];
  for (const s of [
    'grab3d-drop',
    'atelier-crossover',
    'atelier-links',
    'atelier-blossom',
    'atelier-twist',
    'atelier-pearl-chain',
    'stud',
  ]) {
    const r = await wear(page, s);
    report.tous.push([s, r.shown === s, r.ms, r.error]);
  }
  await page.evaluate(() =>
    localStorage.setItem(
      'makeup-lab.jewelry.v2',
      JSON.stringify({
        model: 'face-jewelry-v2',
        slots: { leftLobe1: 'atelier-twist' },
        metal: 'gold',
        size: 1,
        individual: {},
      }),
    ),
  );
  await page.close();
}
{
  const { page, seen } = await open();
  report.memorise = {
    seen: [...seen],
    ...(await page.evaluate(() => ({
      shown: window.__makeupLab.surface.jewelry.settings.slots.leftLobe1,
      pendants: window.__makeupLab.surface.jewelry.pendantCount,
    }))),
  };
}
console.log(JSON.stringify({ ...report, errors }, null, 1));
await b.close();
