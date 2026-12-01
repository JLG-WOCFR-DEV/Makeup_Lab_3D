// Forme des yeux mesurée sur chaque visage, yeux ouverts, dans le vrai Studio (harness look-templates, profil vierge).
// Pour trois verticales de la paupière (tiers interne, pupille, tiers externe), on remonte de la racine des cils vers le
// sourcil en coordonnées canoniques : un point est « visible » si le rayon de la caméra frontale le retrouve (même UV à
// 0,004 près). La part visible de la hauteur racine → sourcil distingue une paupière dégagée d'une paupière couverte par
// le repli. La profondeur le long de la même verticale (paintWorldPoint) révèle un pli : un creux entre deux reliefs.
// Usage : FACES=makeup-neutral,zuri node scripts/eye-shape-drive.mjs > sortie.json (serveur du harness sur 5359).
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5359/?step=makeup';
const faces = (process.env.FACES ?? 'makeup-neutral').split(',');
// Repères canoniques de l'œil droit (v vers le haut) : racine des cils à la verticale de chaque colonne, puis bas du sourcil.
const COLUMNS = [
  { name: 'interne', u: 0.39, root: 0.642, brow: 0.705 },
  { name: 'pupille', u: 0.343, root: 0.6446, brow: 0.717 },
  { name: 'externe', u: 0.3, root: 0.638, brow: 0.695 },
];
const STEPS = 24;
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const results = [];
try {
  for (const face of faces) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await context.addInitScript(id => localStorage.setItem('makeup-lab.face.v1', id), face);
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(
      () => window.__makeupLab?.canMutate() && window.__lookTemplateModules?.inspectPoint,
      null,
      { timeout: 180000, polling: 100 },
    );
    const measure = await page.evaluate(
      async ({ columns, steps }) => {
        const lab = window.__makeupLab,
          modules = window.__lookTemplateModules;
        lab.setOptions({ ...lab.options, hairMotion: false, jewelryMotion: false, view: 'material' });
        modules.pinPose(lab, 'open');
        await new Promise(resolve => setTimeout(resolve, 600));
        const out = {};
        for (const column of columns) {
          const samples = [];
          for (let i = 0; i <= steps; i++) {
            const t = i / steps,
              uv = { u: column.u, v: column.root + (column.brow - column.root) * t };
            const screen = lab.screenPoint(uv, 'skin'),
              world = lab.surface?.paintWorldPoint?.(uv, 'skin');
            const hit = screen && modules.inspectPoint(lab, screen);
            const visible = !!hit?.uv && hit.surface === 'skin' && Math.hypot(hit.uv.u - uv.u, hit.uv.v - uv.v) < 0.004;
            samples.push({ t, visible, y: screen?.y ?? null, z: world?.z ?? null });
          }
          out[column.name] = samples;
        }
        return out;
      },
      { columns: COLUMNS, steps: STEPS },
    );
    const columns = {};
    for (const [name, samples] of Object.entries(measure)) {
      // Part visible depuis la racine : premier point caché qui suit un point visible.
      const firstVisible = samples.findIndex(sample => sample.visible);
      const hiddenAfter = samples.findIndex((sample, i) => i > firstVisible && !sample.visible);
      const visibleSpan = samples.filter(sample => sample.visible).length / samples.length;
      const hiddenLow =
        samples.slice(0, Math.ceil(samples.length / 2)).filter(sample => !sample.visible).length /
        Math.ceil(samples.length / 2);
      // Pli : la profondeur (z vers la caméra) descend puis remonte entre la racine et le sourcil (creux d'au moins 0,4 mm).
      const z = samples.map(sample => sample.z).filter(value => value !== null);
      let crease = 0;
      for (let i = 1; i < z.length - 1; i++) {
        const before = Math.max(...z.slice(0, i)),
          after = Math.max(...z.slice(i + 1));
        crease = Math.max(crease, Math.min(before, after) - z[i]);
      }
      const height = samples.at(-1).y !== null && samples[0].y !== null ? samples[0].y - samples.at(-1).y : null;
      // Part de la hauteur écran racine → sourcil occupée par la paupière mobile (premiers 35 % en v) : elle chute si le repli la recouvre.
      const lid = samples[Math.round(samples.length * 0.35)];
      const lidShare = height && lid.y !== null ? +((samples[0].y - lid.y) / height / lid.t).toFixed(2) : null;
      columns[name] = {
        lidShare,
        visibleSpan: +visibleSpan.toFixed(3),
        hiddenLowerHalf: +hiddenLow.toFixed(3),
        firstHidden: hiddenAfter < 0 ? null : samples[hiddenAfter].t,
        creaseDepthMm: +(crease * 10).toFixed(2),
        heightPx: height && +height.toFixed(1),
        profile: samples.map(sample => (sample.visible ? 1 : 0)).join(''),
      };
    }
    results.push({ face, columns });
    console.error(
      face,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(columns).map(([k, v]) => [k, `${v.profile} pli ${v.creaseDepthMm} mm part ${v.lidShare}`]),
        ),
      ),
    );
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(results, null, 1));
