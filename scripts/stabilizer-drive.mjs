// Stabilisateur « Doux » / « Précis » dans le vrai studio : fin de trait, calque en attente, symétrie, geste rapide,
// sortie de la peau, touche, appui annulé. Chrome sans fenêtre, nombres seulement, aucune image.
// node scripts/stabilizer-drive.mjs   (PROOF_URL : serveur Vite via Portly ; CPU=1 ; PROFILE=mobile : doigt)
import { openStudio } from './op15-studio.mjs';

const mobile = process.env.PROFILE === 'mobile',
  cpu = process.env.CPU === '1';
const WING = [
  { u: 0.296, v: 0.6375 },
  { u: 0.281, v: 0.6345 },
  { u: 0.268, v: 0.6385 },
  { u: 0.25, v: 0.6465 },
];
const { page, close, errors } = await openStudio({
  product: 'eyeliner-creme-noir',
  cpu,
  ...(mobile ? { mobile, viewport: { width: 390, height: 844 } } : {}),
});
let failed = 0;
const check = (name, ok, value = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}`, typeof value === 'string' ? value : JSON.stringify(value));
};
const client = mobile ? await page.context().newCDPSession(page) : null;
const touch = (type, points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
/** Un appui le long du trajet ; `cancel` le fait annuler par le navigateur au lieu de le relâcher. */
async function press(track, { pause = 0, cancel = false } = {}) {
  const wait = () => (pause ? page.waitForTimeout(pause) : null);
  if (mobile) {
    await touch('touchStart', [track[0]]);
    for (const at of track.slice(1)) {
      await touch('touchMove', [at]);
      await wait();
    }
    await touch(cancel ? 'touchCancel' : 'touchEnd', []);
  } else {
    await page.mouse.move(track[0].x, track[0].y);
    await page.mouse.down();
    for (const at of track.slice(1)) {
      await page.mouse.move(at.x, at.y);
      await wait();
    }
    if (cancel)
      await page.evaluate(() => {
        const { lab } = window.__op15;
        lab.renderer.domElement.dispatchEvent(
          new PointerEvent('pointercancel', { pointerId: lab.pointerId, pointerType: 'mouse', bubbles: true }),
        );
      });
    await page.mouse.up();
  }
}
const read = () =>
  page.evaluate(async () => {
    const { lab, calm, wait } = window.__op15;
    await wait(400);
    await calm();
    const strokes = lab.exportLook().strokes;
    return {
      strokes: strokes.map(stroke => stroke.samples.map(({ uv, tMs }) => ({ ...uv, tMs }))),
      presses: new Set(strokes.map(stroke => lab.pressOf.get(stroke.id))).size,
    };
  });
const begin = (points, mode, speed) =>
  page.evaluate(([p, m, s]) => window.__op15.begin(p, m, s), [points, mode, speed ?? 160]);
const gap = (a, b) =>
  page.evaluate(([p, q]) => window.__op15.mm(window.__op15.world(p), window.__op15.world(q)), [a, b]);
/** Plus grand recul le long du trait, en UV : l'aile va toujours vers les u décroissants. */
const retreat = samples => Math.max(0, ...samples.slice(1).map((sample, i) => sample.u - samples[i].u));

try {
  for (const mode of ['soft', 'steady']) {
    await press(await begin(WING, mode));
    const { strokes, presses } = await read(),
      flat = strokes.flat(),
      tip = await gap(flat.at(-1), WING.at(-1));
    check(`${mode} : le trait finit sous le pointeur`, tip < 0.5 && presses === 1, `${tip.toFixed(2)} mm`);
    check(
      `${mode} : heures croissantes`,
      strokes.every(samples => samples.every((sample, i) => !i || sample.tMs >= samples[i - 1].tMs)),
    );
    const left = await page.evaluate(async () => {
      const { lab, calm } = window.__op15;
      await lab.undo();
      await calm();
      return lab.exportLook().strokes.length;
    });
    check(`${mode} : un seul Annuler`, left === 0, `${left} geste(s) restant(s)`);
  }

  // Geste rapide : ni recul, ni saut plus long que l'avance du pointeur.
  const fast = await begin(WING, 'steady', 900);
  await press(fast, { pause: 16 });
  const quick = (await read()).strokes.flat(),
    quickTip = await gap(quick.at(-1), WING.at(-1));
  check('rapide : complet et sans recul', quickTip < 0.5 && retreat(quick) < 0.0005, `${quickTip.toFixed(2)} mm`);

  // Long trait avec recharges automatiques : le pinceau reste posé, le lissage continue d'un geste à l'autre.
  const LONG = [
      { u: 0.24, v: 0.52 },
      { u: 0.32, v: 0.48 },
      { u: 0.39, v: 0.49 },
    ],
    sweep = await begin(LONG, 'steady', 420),
    redips = await page.evaluate(() => {
      const { lab, wanted } = window.__op15;
      window.__kept = { ...wanted };
      Object.assign(wanted, {
        brushUnlimited: true,
        radius: 0.05,
        flow: 1,
        pressure: 1,
        brushLoad: 0.3,
        brush: 'kabuki',
      });
      lab.setOptions({ ...lab.options, ...wanted });
      return lab.redipCount;
    });
  // Un Mac surchargé retarde l'envoi des mouvements : un doigt vraiment resté 520 ms sur place ouvre la pipette, à
  // raison. Lu sur l'heure des événements, cet appui n'est pas le trait voulu : il est refait, le contrôle reste entier.
  let slow = 0;
  for (; slow < 5; slow++) {
    await page.evaluate(() => {
      const kept = (window.__finger = { from: null, still: 0 });
      const read = e => {
        if (e.type === 'pointerdown') kept.from = e;
        else if (kept.from && Math.hypot(e.clientX - kept.from.clientX, e.clientY - kept.from.clientY) <= 10) return;
        else {
          kept.still = e.timeStamp - (kept.from?.timeStamp ?? e.timeStamp);
          removeEventListener('pointerdown', read, true);
          removeEventListener('pointermove', read, true);
        }
      };
      addEventListener('pointerdown', read, true);
      addEventListener('pointermove', read, true);
    });
    await press(sweep, { pause: 4 });
    if (!mobile || (await page.evaluate(() => window.__finger.still)) < 480) break;
    await page.evaluate(() => window.__op15.clear());
  }
  if (slow) console.log(`      ${slow} appui(s) refait(s) : doigt retardé par la charge du Mac`);
  const long = await read(),
    path = long.strokes.flat(),
    span = (a, b) => Math.hypot(a.u - b.u, a.v - b.v),
    pointerStep = LONG.slice(1).reduce((sum, point, i) => sum + span(point, LONG[i]), 0) / (sweep.length - 1),
    longest = Math.max(...path.slice(1).map((sample, i) => span(sample, path[i]))) / pointerStep,
    refills =
      (await page.evaluate(() => {
        Object.assign(window.__op15.wanted, { brushLoad: 0.65 }, window.__kept);
        return window.__op15.lab.redipCount;
      })) - redips;
  check(
    'recharges en cours d’appui : aucun recalage',
    refills > 0 && long.presses === 1 && longest < 2.2,
    `${refills} recharges, plus grand pas ${longest.toFixed(1)} fois celui du pointeur`,
  );

  // Calque demandé pendant l'appui : étude neuve, préchauffage au survol coupé.
  await page.evaluate(async () => {
    const { lab, calm, clear } = window.__op15;
    await clear();
    await lab.setKit([lab.exportLook().products.find(entry => entry.id === window.__op15.product)]);
    await calm();
    lab.prewarmZones = () => {};
    const hold = lab.intake.hold;
    window.__held = 0;
    lab.intake.hold = function (...args) {
      window.__held++;
      return hold.apply(this, args);
    };
  });
  const track = await begin(WING, 'steady');
  const layers = await page.evaluate(() => window.__op15.lab.exportLook().layers.length);
  await press(track, { pause: 8 });
  const held = await read(),
    all = held.strokes.flat(),
    heldTip = await gap(all.at(-1), WING.at(-1)),
    waited = await page.evaluate(() => window.__held);
  check(
    'calque en attente : trait complet, sans retour en arrière',
    layers === 0 && (cpu || waited > 0) && heldTip < 0.5 && retreat(all) < 0.0005 && held.presses === 1,
    `${waited} échantillons retenus, ${layers} calque avant, ${heldTip.toFixed(2)} mm, ${all.length} points`,
  );
  await page.evaluate(() => {
    delete window.__op15.lab.prewarmZones;
    delete window.__op15.lab.intake.hold;
  });

  // Symétrie : le miroir finit au même endroit.
  await begin(WING, 'steady');
  await page.evaluate(() => {
    const { lab, wanted } = window.__op15;
    wanted.brushSymmetry = true;
    lab.setOptions({ ...lab.options, ...wanted });
  });
  await press(track);
  const both = (await read()).strokes,
    right = both.filter(samples => samples[0].u < 0.5).flat(),
    left = both.filter(samples => samples[0].u > 0.5).flat();
  check(
    'symétrie : même fin des deux côtés',
    left.length > 0 && Math.hypot(1 - left.at(-1).u - right.at(-1).u, left.at(-1).v - right.at(-1).v) < 1e-6,
    `${right.length} et ${left.length} points`,
  );

  // Sortie de la peau : le trait va jusqu'au même bord qu'à main libre.
  const ends = {};
  for (const mode of ['off', 'steady']) {
    const [start] = await begin(WING, mode);
    const width = page.viewportSize().width;
    // Assez vite au doigt pour ne pas être lu comme un appui long (pipette).
    const count = mobile ? 12 : 60,
      out = Array.from({ length: count + 1 }, (_, i) => ({ x: start.x + ((4 - start.x) * i) / count, y: start.y }));
    await press(start.x < width / 2 ? out : out.map(at => ({ x: 2 * start.x - at.x, y: at.y })), { pause: 4 });
    const found = (await read()).strokes;
    if (!found.length) throw new Error(`sortie de la peau, ${mode} : rien de posé`);
    ends[mode] = found.flat().at(-1);
  }
  const edge = await gap(ends.off, ends.steady);
  check('sortie de la peau : même bord qu’à main libre', edge < 1, `${edge.toFixed(2)} mm`);

  // Brouillon automatique pendant l'appui : lecture ralentie, appui commencé avant ou pendant, relâché ou non.
  await page.evaluate(() => {
    const engine = window.__op15.lab.gpu ?? window.__op15.lab.atlas,
      { checkpoint } = engine;
    window.__slow = ms => {
      const { lab } = window.__op15,
        capture = lab.captureProject;
      lab.captureProject = async function () {
        lab.captureProject = capture;
        return this.withProjectIO(async () => {
          await new Promise(resolve => setTimeout(resolve, ms));
          return checkpoint.call(engine, lab.exportLook());
        });
      };
      window.__draft = lab.captureDraft().then(project => !!project);
    };
  });
  for (const [name, ms] of [
    ['fini pendant la lecture', 1500],
    ['fini après la lecture', 150],
  ]) {
    const path = await begin(WING, 'steady');
    await page.evaluate(wait => window.__slow(wait), ms);
    await press(path, { pause: 8 });
    const read_ = await page.evaluate(() => window.__draft),
      { strokes, presses } = await read(),
      flat = strokes.flat(),
      far = flat.length ? await gap(flat.at(-1), WING.at(-1)) : Infinity,
      near = flat.length ? await gap(flat[0], WING[0]) : Infinity;
    check(
      `brouillon, appui ${name} : trait entier`,
      read_ && presses === 1 && far < 0.5 && near < 0.5 && retreat(flat) < 0.0005,
      `${flat.length} points, fin à ${far.toFixed(2)} mm`,
    );
  }
  const refused = await page.evaluate(async () => {
    const { lab } = window.__op15;
    lab.intake.pointerId = 99;
    const project = await lab.captureDraft();
    lab.intake.pointerId = null;
    return project === null && lab.ioLocks === 0;
  });
  check('brouillon refusé pendant un appui', refused);

  // Au doigt : une tape, puis un trait qui repart aussitôt du même endroit. La tape garée ne doit pas effacer son début.
  if (mobile) {
    const again = await begin(WING, 'off');
    await touch('touchStart', [again[0]]);
    await touch('touchEnd', []);
    await page.waitForTimeout(60);
    await press(again, { pause: 8 });
    const kept = await read(),
      drag = kept.strokes.filter(samples => samples.length > 2),
      start = drag.length ? await gap(drag[0][0], WING[0]) : Infinity;
    check(
      'tape puis trait au même endroit : les deux restent',
      kept.presses === 2 && start < 0.5,
      `${kept.presses} appuis, début à ${start.toFixed(2)} mm`,
    );
  }

  // Une touche reste une touche ; un appui annulé n'est pas prolongé.
  const [at] = await begin(WING, 'steady');
  await press([at, { x: at.x + 0.5, y: at.y }]);
  await page.waitForTimeout(400);
  const dab = (await read()).strokes.flat().length;
  check('touche : un seul point', dab === 1, `${dab} point(s)`);
  await press(await begin(WING, 'steady'), { cancel: true });
  const stopped = (await read()).strokes.flat(),
    short = stopped.length ? await gap(stopped.at(-1), WING.at(-1)) : Infinity;
  check('appui annulé : non prolongé', short > 1.5, `${short.toFixed(1)} mm avant la fin`);
  check('aucune erreur', !errors.length, errors.slice(0, 4));
} catch (error) {
  failed++;
  console.log('ÉCHEC', String(error.stack).split('\n').slice(0, 3).join(' '));
} finally {
  await close();
}
console.log(`${mobile ? 'mobile' : 'bureau'} · ${cpu ? 'CPU' : 'GPU'} : ${failed} échec(s)`);
process.exit(failed ? 1 : 0);
