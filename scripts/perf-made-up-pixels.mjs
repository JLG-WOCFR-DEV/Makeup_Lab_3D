// Écart d'image entre deux bundles figés sur un visage maquillé, pose et mouvements figés, boucle arrêtée.
// La première variante est capturée deux fois (pages distinctes) : son propre écart sert de plancher.
// Usage : EXAMPLE=soft-glam node scripts/perf-made-up-pixels.mjs reference=url variante=url …
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = process.env.OUT ?? 'output/perf-made-up/pixels',
  example = process.env.EXAMPLE ?? 'soft-glam';
await mkdir(out, { recursive: true });
const list = process.argv.slice(2).map(t => {
  const i = t.indexOf('=');
  return { name: t.slice(0, i), url: t.slice(i + 1) };
});
const runs = [list[0], { ...list[0], name: list[0].name + '-bis' }, ...list.slice(1)];
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
// Un journal figé permet de comparer deux rendus du même geste sans rejouer le pointeur à l'horloge réelle.
const look = process.env.LOOK_FILE ? JSON.parse(await readFile(process.env.LOOK_FILE, 'utf8')) : null;
const shots = {};
for (const run of runs) {
  const page = await (
    await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 })
  ).newPage();
  page.on('console', m => {
    if (m.type() === 'error') console.error(run.name, m.text().slice(0, 300));
  });
  const address = new URL(run.url);
  address.searchParams.set('example', example);
  address.searchParams.set('step', 'makeup');
  await page.goto(address.href);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      window.__makeupLab.exportLook().strokes.length > 10,
    null,
    { timeout: 240000 },
  );
  if (look) {
    await page.evaluate(async saved => {
      await window.__makeupLab.load(saved);
    }, look);
    await page.waitForFunction(
      () => {
        const studio = window.__makeupLab,
          status = studio.diagnostics();
        return studio.canMutate() && !status.gpuInspectionPending && !status.fiberContactsPending;
      },
      null,
      { timeout: 240000 },
    );
  }
  shots[run.name] = await page.evaluate(
    async extra => {
      const lab = window.__makeupLab,
        wait = ms => new Promise(r => setTimeout(r, ms));
      // Aucun mouvement ni tirage aléatoire : pose neutre figée, cheveux et bijoux arrêtés, filtre temporel des cheveux hors jeu.
      // React peut réappliquer ses options après la nôtre : redemander jusqu'à ce que l'état affiché soit le bon.
      const { hairPhase, ...requested } = extra,
        options = { hairMotion: false, jewelryMotion: false, tool: 'orbit', hairStyle: 'none', ...requested };
      await wait(4000);
      for (let i = 0; i < 20; i++) {
        lab.setOptions({ ...lab.options, ...options });
        await wait(1000);
        if (i > 3 && lab.snapshot.hairShown === options.hairStyle && !lab.snapshot.hairLoading && lab.canMutate())
          break;
      }
      if (lab.snapshot.hairShown !== options.hairStyle)
        throw new Error('Coiffure non appliquée : ' + lab.snapshot.hairShown);
      lab.pinFaceMotion(lab.faceDirector.rest());
      // Avec une coiffure, la phase des mèches à l'arrêt dépend de l'heure de chargement : HAIR_PHASE la fixe (secondes).
      if (extra.hairPhase !== undefined) lab.hairClock.seconds = extra.hairPhase;
      await wait(1500);
      lab.renderer.setAnimationLoop(null);
      await wait(300);
      const result = {};
      let time = performance.now();
      for (const view of ['front', 'eyes']) {
        lab.view(view);
        for (let i = 0; i < 20; i++) {
          time += 17;
          lab.frame(time);
          await (lab.renderer.backend.device?.queue.onSubmittedWorkDone() ?? wait(40));
        }
        result[view] = lab.screenshot();
      }
      return result;
    },
    {
      ...JSON.parse(process.env.OPTIONS ?? '{}'),
      ...(process.env.HAIR_PHASE !== undefined && { hairPhase: +process.env.HAIR_PHASE }),
    },
  );
  for (const [view, png] of Object.entries(shots[run.name]))
    await writeFile(`${out}/${run.name}-${view}.png`, Buffer.from(png.split(',')[1], 'base64'));
  await page.close();
}
const page = await browser.newPage(),
  report = {};
for (const run of runs.slice(1))
  for (const view of ['front', 'eyes'])
    (report[run.name] ??= {})[view] = await page.evaluate(
      async ([a, b]) => {
        const load = async src => {
          const i = new Image();
          i.src = src;
          await i.decode();
          const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
          c.drawImage(i, 0, 0);
          return c.getImageData(0, 0, i.width, i.height).data;
        };
        const x = await load(a),
          y = await load(b);
        const hist = {};
        let max = 0,
          sum = 0,
          n = 0;
        for (let i = 0; i < x.length; i += 4) {
          const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
          max = Math.max(max, d);
          sum += d;
          n++;
          for (const t of [1, 2, 4, 8]) if (d >= t) hist['>=' + t] = (hist['>=' + t] ?? 0) + 1;
        }
        return { max, mean: +(sum / n).toFixed(4), pixels: n, ...hist };
      },
      [shots[runs[0].name][view], shots[run.name][view]],
    );
await browser.close();
await writeFile(`${out}/ecarts.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
