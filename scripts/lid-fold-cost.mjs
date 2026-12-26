// Coût GPU de lid-fold-v1 : le shader de peau d'avant (texte remplacé à la volée) contre l'actuel, option éteinte puis active.
// Gros plan 1080p, œil clos, deux studios ouverts, mesures alternées. Nombres seulement. Valable si la charge est sous 4.
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';

const FRAMES = 60,
  ROUNDS = 12,
  LIMIT = 0.3,
  /** Remet le relief et la fermeture d'œil comme avant ce lot. */
  BEFORE = [
    ['if (!this.lidMask) return this.normalScale;', 'return this.normalScale;'],
    [
      'return select(this.coordinates.x.greaterThan(.5), this.lidClosure.left',
      'return this.lidClosure.left; select(this.coordinates.x.greaterThan(.5), this.lidClosure.left',
    ],
  ];
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const browser = await launchStudio(),
  open = async before => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    let replaced = 0;
    if (before)
      await page.route(/\/avatar-surface\.ts/, async route => {
        const response = await route.fetch();
        let body = await response.text();
        for (const [now, then] of BEFORE)
          if (body.includes(now)) {
            body = body.replace(now, then);
            replaced++;
          }
        await route.fulfill({ response, body });
      });
    await page.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
    await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    if (before && replaced !== BEFORE.length) throw Error(`Shader d'avant introuvable : ${replaced} remplacements.`);
    await page.evaluate(() => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      lab.camera.position.sub(lab.controls.target).multiplyScalar(0.5).add(lab.controls.target);
      lab.controls.update();
      lab.pinFaceMotion(new Float32Array(16).fill(1, 0, 4));
    });
    await page.waitForTimeout(1500);
    return page;
  },
  fold = (page, on) =>
    page.evaluate(async on => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, lidFold: on ? 'lid-fold-v1' : 'off' });
      for (let i = 0; i < 200 && lab.surface.lidFold.shown !== on; i++) await new Promise(requestAnimationFrame);
      if (lab.surface.lidFold.shown !== on) throw Error('option sans effet');
    }, on),
  /** Temps moyen d'une image : une série soumise d'un trait, attendue jusqu'à la fin du travail de la carte graphique. */
  time = page =>
    page.evaluate(async frames => {
      const lab = window.__makeupLab,
        { queue } = lab.renderer.backend.device;
      await queue.onSubmittedWorkDone();
      const at = performance.now();
      for (let i = 0; i < frames; i++) {
        lab.renderRequested = true;
        lab.frame(performance.now());
      }
      await queue.onSubmittedWorkDone();
      return (performance.now() - at) / frames;
    }, FRAMES);
try {
  const load = loadavg()[0],
    then = await open(true),
    now = await open(false),
    off = [],
    on = [],
    base = [];
  for (let i = 0; i < ROUNDS; i++) {
    const run = [
      async () => base.push(await time(then)),
      async () => (await fold(now, false), off.push(await time(now))),
      async () => (await fold(now, true), on.push(await time(now))),
    ];
    for (const step of i % 2 ? run.reverse() : run) await step();
  }
  // Écart de chaque tour, pour que la charge du moment pèse sur les deux.
  const gap = list => list.map((ms, i) => ms - base[i]),
    show = list => `${median(list).toFixed(2)} ms (${Math.min(...list).toFixed(2)} à ${Math.max(...list).toFixed(2)})`,
    ok = median(gap(off)) <= LIMIT && median(gap(on)) <= LIMIT;
  console.log(`avant ${show(base)}\nécart, option éteinte ${show(gap(off))}\nécart, option active ${show(gap(on))}`);
  console.log(
    `${ok ? '✓' : '✗'} au plus ${LIMIT} ms · charge ${load.toFixed(1)} au départ, ${loadavg()[0].toFixed(1)} à la fin${load < 4 ? '' : ' : INDICATIF'}`,
  );
  process.exitCode = ok ? 0 : 1;
} finally {
  await browser.close();
}
