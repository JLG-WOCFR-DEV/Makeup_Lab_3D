// Coût par image de tous les effets éteints par défaut, chacun seul puis réunis. Chrome sans fenêtre, nombres seulement.
// Gros plan 1080p, WebGPU. Éteint, allumé, éteint, dans un ordre qui alterne : l'écart entre les deux « éteint » donne le
// bruit, et un coût plus petit que ce bruit n'est pas annoncé.
// La mesure compte si le Mac est calme : charge sous 4, et carte graphique libre avant et après (un autre projet la prend
// parfois à lui seul, sans charger le processeur). WAIT=60 : attend ce calme, 60 minutes au plus, avant d'ouvrir le studio.
// SCENE=eyes,smile,skin,ears,shadow,pearl,turn,budget,close  FACE=makeup-neutral
import { execFileSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';

const names = (process.env.SCENE ?? 'eyes,smile,skin,ears,shadow,pearl,turn,budget,close').split(','),
  face = process.env.FACE ?? 'makeup-neutral',
  MOST = 4,
  /** Occupation de la carte graphique, en %, sur trois relevés : le système la donne sans droit particulier. */
  busy = async () => {
    const seen = [];
    for (let i = 0; i < 3; i++) {
      const text = execFileSync('ioreg', ['-r', '-d1', '-c', 'IOAccelerator'], { encoding: 'utf8' });
      seen.push(+(/"Device Utilization %"=(\d+)/.exec(text)?.[1] ?? 100));
      await new Promise(done => setTimeout(done, 700));
    }
    return Math.max(...seen);
  },
  calm = async () => {
    const load = loadavg()[0],
      gpu = load < MOST ? await busy() : NaN;
    return { load, gpu, ok: load < MOST && gpu < 20 };
  },
  EFFECTS = {
    eyePupil: ['pupilles', 'eye-pupil-v1'],
    eyeCaustics: ['caustiques', 'eye-caustics-v1'],
    lashShadow: ['ombre des cils', 'lash-shadow-v1'],
    toothEnamel: ['émail des dents', 'tooth-enamel-v1'],
    lipMicrofold: ['plis des lèvres', 'lip-microfold-v1'],
    powderGrain: ['poudre sur le grain', 'powder-grain-v1'],
    earLight: ['oreilles', 'ear-light-v1'],
    skinSebum: ['zone T', 'skin-sebum-v2'],
    glintShadow: ['paillettes à l’ombre', 'glint-shadow-v1'],
    pearlLuster: ['nacre', 'pearl-luster-v1'],
  },
  SCENES = {
    eyes: { view: 'eyes', effects: ['eyePupil', 'eyeCaustics', 'lashShadow'] },
    smile: { view: 'mouth-front', smile: true, effects: ['toothEnamel', 'lipMicrofold'] },
    skin: {
      view: 'cheek',
      look: 'old-hollywood',
      set: { lighting: 'raking' },
      effects: ['powderGrain', 'skinSebum'],
    },
    ears: { view: 'front', set: { lighting: 'backlight' }, effects: ['earLight'] },
    shadow: { view: 'front', set: { lighting: 'sun', faceShadow: 'face-shadow-v1' }, effects: ['glintShadow'] },
    pearl: { view: 'front', pearls: true, effects: ['pearlLuster'] },
    // Regard et tête vers la caméra : la caméra tourne, tout le chemin d'une image compte, processeur compris.
    turn: { view: 'front', turn: true, effects: ['follow'] },
    budget: {
      view: 'front',
      look: 'old-hollywood',
      smile: true,
      pearls: true,
      set: { lighting: 'sun', faceShadow: 'face-shadow-v1' },
      effects: [Object.keys(EFFECTS)],
    },
    close: {
      view: 'cheek',
      look: 'old-hollywood',
      set: { lighting: 'raking', faceShadow: 'face-shadow-v1' },
      effects: [Object.keys(EFFECTS)],
    },
  };
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const until = Date.now() + (process.env.WAIT ?? 0) * 60_000;
let before = await calm();
while (!before.ok && Date.now() < until) {
  await new Promise(done => setTimeout(done, 15_000));
  before = await calm();
}
if (process.env.WAIT && !before.ok) {
  console.log(`non exécuté : Mac resté occupé (charge ${before.load.toFixed(1)}, carte graphique ${before.gpu} %)`);
  process.exit(3);
}
const browser = await launchStudio(),
  rows = [];
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', line => line.type() === 'error' && errors.push(line.text().slice(0, 300)));
  await page.addInitScript(face => {
    localStorage.setItem('makeup-lab.welcome.v1', 'closed');
    localStorage.setItem('makeup-lab.face.v1', face);
    localStorage.setItem('makeup-lab-hair-v1', 'none');
  }, face);
  await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
  await interactive(page);
  await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
  await page.evaluate(async () => {
    const lab = window.__makeupLab,
      motion = await import('/src/face-motion.ts'),
      frames = n => new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())),
      JOBS = ['enamelJob', 'pupilJob', 'earJob', 'eyeCausticsJob', 'pearlJob'];
    window.__set = async patch => {
      lab.setOptions({ ...lab.options, ...patch });
      await frames(3);
      while (JOBS.some(job => lab[job]) || lab.needsShaderPreparation || lab.snapshot.preparingShaders) await frames(2);
      await frames(3);
    };
    const canvas = lab.renderer.domElement,
      flat = document.createElement('canvas');
    window.__grab = async () => {
      flat.width = canvas.width;
      flat.height = canvas.height;
      const context = flat.getContext('2d', { willReadFrequently: true });
      await frames(2);
      return new Promise(done =>
        requestAnimationFrame(now => {
          lab.renderRequested = true;
          lab.frame(now);
          context.drawImage(canvas, 0, 0);
          done(context.getImageData(0, 0, flat.width, flat.height).data);
        }),
      );
    };
    window.__pose = pose => lab.pinFaceMotion(pose && Float32Array.from(motion.FACE_CHANNELS, name => pose[name] ?? 0));
    window.__stage = async ({ view, look = 'larmes-de-verre', smile, pearls, set, turn }) => {
      if (window.__look !== look) {
        for (let i = 0; i < 3000 && (!lab.canMutate() || lab.layerJob); i++) await frames(1);
        await lab.load(await (await fetch(`/src/assets/style-examples/${look}.look.json`)).json());
        window.__look = look;
      }
      const slots = pearls ? { rightLobe1: 'atelier-pearl-chain', leftLobe1: 'atelier-pearl-chain' } : {};
      window.__pose(turn ? null : smile ? { openSmile: 1, softSquint: 0.4 } : {});
      await __set({
        lighting: 'softbox',
        faceShadow: 'off',
        hairMotion: false,
        jewelryMotion: false,
        tool: 'orbit',
        jewelry: { model: 'face-jewelry-v2', metal: 'gold', size: 1, slots },
        ...set,
      });
      while (lab.faceShadowOn !== (lab.options.faceShadow === 'face-shadow-v1')) await frames(2);
      lab.view(view === 'cheek' ? 'front' : view);
      await new Promise(done => setTimeout(done, 700));
      if (view === 'cheek') {
        // La joue de trois quarts, au plus près que permet la molette.
        const point = lab.surface.paintWorldPoint({ u: 0.29, v: 0.5 }, 'skin'),
          way = point.clone().set(Math.sign(point.x) * 0.55, 0, 0.83);
        lab.controls.target.copy(point);
        lab.camera.position.copy(point).addScaledVector(way, 14);
        lab.controls.update();
        await frames(8);
      }
    };
  });
  for (const name of names) {
    const scene = SCENES[name];
    await page.evaluate(scene => __stage(scene), scene);
    for (const effect of scene.effects) {
      const row = await page.evaluate(
        async ([effect, EFFECTS, turn]) => {
          const lab = window.__makeupLab,
            { queue } = lab.renderer.backend.device,
            mid = list => list.toSorted((a, b) => a - b)[list.length >> 1],
            keys = [effect].flat(),
            patch = on =>
              turn
                ? { faceMotion: { ...lab.options.faceMotion, eyeContact: on } }
                : Object.fromEntries(keys.map(key => [key, on ? EFFECTS[key][1] : 'off'])),
            N = 10,
            run = async () => {
              await queue.onSubmittedWorkDone();
              const home = lab.camera.position.clone(),
                from = performance.now();
              for (let i = 0; i < N; i++) {
                lab.renderRequested = true;
                if (turn) {
                  // Va-et-vient de quelques degrés, au pas d'un écran à 60 images par seconde.
                  const a = Math.sin((i / N) * 2 * Math.PI) * 0.12,
                    { target } = lab.controls,
                    way = home.clone().sub(target);
                  lab.camera.position.set(
                    target.x + way.x * Math.cos(a) + way.z * Math.sin(a),
                    home.y,
                    target.z - way.x * Math.sin(a) + way.z * Math.cos(a),
                  );
                  lab.controls.update();
                  lab.frame(from + i * 16.7);
                } else lab.lighting.render();
              }
              await queue.onSubmittedWorkDone();
              const spent = (performance.now() - from) / N;
              lab.camera.position.copy(home);
              lab.controls.update();
              return spent;
            },
            off = [],
            on = [],
            again = [];
          // Premier passage à blanc : programmes préparés, textures chargées, et effet bien visible dans cette vue.
          const plain = await __grab();
          await __set(patch(true));
          // Les pupilles et la tête mettent un instant à bouger.
          await new Promise(done => setTimeout(done, 1200));
          const shown = await __grab();
          let seen = 0;
          for (let i = 0; i < plain.length; i += 4)
            if (Math.max(...[0, 1, 2].map(k => Math.abs(plain[i + k] - shown[i + k]))) > 2) seen++;
          await run();
          for (let i = 0; i < 7; i++)
            for (const list of i % 2 ? [again, on, off] : [off, on, again]) {
              await __set(patch(list === on));
              list.push(await run());
            }
          await __set(patch(false));
          return {
            seen,
            off: mid(off),
            gap: mid(on.map((v, i) => v - (off[i] + again[i]) / 2)),
            noise: mid(again.map((v, i) => Math.abs(v - off[i]))),
          };
        },
        [effect, EFFECTS, !!scene.turn],
      );
      const title =
        effect === 'follow'
          ? 'regard et tête qui suivent'
          : Array.isArray(effect)
            ? `TOUS RÉUNIS, ${name === 'close' ? 'joue' : 'face'}`
            : EFFECTS[effect][0];
      rows.push({ title, ...row });
      // De face, un visage déjà tourné vers la caméra n'a rien à suivre : seul le chemin de calcul compte.
      if (!scene.turn) say(row.seen > 50, `${title} : visible pendant la mesure, ${row.seen} pixels`);
    }
  }
  await page.close();
  say(!errors.length, `aucune erreur ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
} finally {
  await browser.close();
}
// La charge compte aussi ce banc : seule une montée nette vient d'ailleurs. La carte graphique, elle, est relue studio fermé.
await new Promise(done => setTimeout(done, 1500));
const load = loadavg()[0],
  gpu = await busy(),
  valid = before.ok && load < MOST && gpu < 20;
console.log(
  `${face} · charge ${before.load.toFixed(1)} → ${load.toFixed(1)}, carte graphique ${before.gpu} → ${gpu} % : ${valid ? 'mesure valable' : 'INDICATIF, ne compte pas'}`,
);
for (const { title, off, gap, noise } of rows) {
  const text = `${title} : ${gap >= 0 ? '+' : ''}${gap.toFixed(2)} ms sur ${off.toFixed(2)}, bruit ${noise.toFixed(2)}`;
  if (valid) say(gap <= 0.8, text);
  else console.log(' ', text);
}
if (!valid) process.exitCode = 3;
else process.exitCode = failed ? 1 : 0;
