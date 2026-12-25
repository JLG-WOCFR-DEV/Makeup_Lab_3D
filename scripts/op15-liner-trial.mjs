// OP-15 · essai simulé du trait de liner à main levée, avec les aides actuelles. Chrome sans fenêtre, nombres seulement.
// Une main n'est pas mesurée ici : elle est remplacée par un tremblement synthétique, déclaré ci-dessous (HANDS).
// Même trait voulu, même tremblement (graine), au pointeur réel (page.mouse), pour chaque stabilisateur ;
// l'écart est la distance entre les échantillons enregistrés et le trait voulu, en mm sur la peau ;
// « missed » est la plus grande distance d'un point du trait voulu au tracé obtenu (bout coupé, courbe raccourcie).
// node scripts/op15-liner-trial.mjs   (PROOF_URL : serveur Vite via Portly ; LINE=aile|paupière ; SPEED=px/s ; OUT=fichier)
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { openStudio } from './op15-studio.mjs';

// Hypothèses : dérive lente (0,5 à 2 Hz) et tremblement (8 à 11 Hz), écart-type en pixels CSS, à 160 px/s.
const HANDS = { souris: { drift: 1.6, tremor: 0.5 }, doigt: { drift: 3.2, tremor: 0.8 } };
const MODES = ['off', 'soft', 'steady'],
  SEEDS = [1, 2, 3, 4];
const PX_PER_S = +(process.env.SPEED ?? 160);
/** Aile seule, œil ouvert : du bord externe de la paupière vers la queue du sourcil. */
const WING = [
  { u: 0.296, v: 0.6375 },
  { u: 0.281, v: 0.6345 },
  { u: 0.268, v: 0.6385 },
  { u: 0.25, v: 0.6465 },
];
/** Ras de cils supérieur, du milieu de l'œil au coin externe : la peau y est très étirée dans l'atlas. */
const LID = [
  { u: 0.366, v: 0.6478 },
  { u: 0.3434, v: 0.6484 },
  { u: 0.3188, v: 0.6455 },
  { u: 0.3014, v: 0.6406 },
  { u: 0.2897, v: 0.6355 },
];
const PATHS = { aile: WING, paupière: LID },
  LINE = PATHS[process.env.LINE ?? 'aile'],
  OUT = process.env.OUT ?? 'output/op15/trial.json';
const random = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Somme de sinus à phases tirées : même tremblement pour chaque stabilisateur. */
function hand({ drift, tremor }, seed) {
  const next = random(seed * 7919),
    waves = [];
  for (const [sigma, from, to] of [
    [drift, 0.5, 2],
    [tremor, 8, 11],
  ])
    for (let i = 0; i < 4; i++)
      for (const axis of [0, 1])
        waves.push({ axis, amp: sigma / Math.SQRT2, hz: from + (to - from) * next(), phase: next() * 2 * Math.PI });
  return t =>
    [0, 1].map(axis =>
      waves
        .filter(wave => wave.axis === axis)
        .reduce((sum, wave) => sum + wave.amp * Math.sin(2 * Math.PI * wave.hz * t + wave.phase), 0),
    );
}

const { page, close, errors } = await openStudio({ product: 'eyeliner-creme-noir' });
const report = { model: 'op15-liner-trial-v1', hands: HANDS, seeds: SEEDS, load: loadavg()[0], results: {} };
try {
  report.pxPerMm = await page.evaluate(points => window.__op15.scale(points), LINE);
  for (const [name, spec] of Object.entries(HANDS)) {
    for (const mode of MODES) {
      const runs = [];
      for (const seed of SEEDS) {
        const track = await page.evaluate(
          ([points, stab, speed]) => window.__op15.begin(points, stab, speed),
          [LINE, mode, PX_PER_S],
        );
        const shake = hand(spec, seed),
          at = i => {
            const [dx, dy] = shake(i / 60);
            return [track[i].x + dx, track[i].y + dy];
          };
        await page.mouse.move(...at(0));
        await page.mouse.down();
        for (let i = 1; i < track.length; i++) await page.mouse.move(...at(i));
        await page.mouse.up();
        runs.push(await page.evaluate(points => window.__op15.deviation(points), LINE));
      }
      const mean = key => runs.reduce((sum, run) => sum + run[key], 0) / runs.length;
      report.results[`${name} · ${mode}`] = {
        samples: runs.map(run => run.samples),
        busy: runs.map(run => run.busy),
        meanMm: +mean('mean').toFixed(2),
        p95Mm: +mean('p95').toFixed(2),
        tipMm: +mean('tip').toFixed(2),
        missedMm: +mean('missed').toFixed(2),
      };
      console.log(name.padEnd(7), mode.padEnd(7), JSON.stringify(report.results[`${name} · ${mode}`]));
    }
  }
  report.errors = errors;
  assert.deepEqual(errors, []);
  assert.ok(
    Object.values(report.results).every(entry => entry.samples.every(count => count >= 8)),
    'un trait est vide',
  );
  await mkdir('output/op15', { recursive: true });
  await writeFile(OUT, JSON.stringify(report, null, 2));
} finally {
  await close();
}
