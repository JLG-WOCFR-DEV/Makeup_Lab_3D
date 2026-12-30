// OP-22 : trois réglages de peau éteints par défaut (plis des lèvres, brillance de la zone T, ombre des cils), mesurés en
// gros plan. Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// effect : visage par visage, trois lumières : surface changée, ampleur, égalité des deux côtés, retour exact.
// looks  : les mêmes écarts sur des styles peints (poudre, rouge mat, gloss) ; la matière doit moduler l'effet.
// vellus : duvet en vrais poils, écart en gros plan et de loin, retour exact.
// wrinkles : plis et rougeurs d'expression d'Epic (skin-wrinkles-v1) : identité au repos, effet par expression, asymétrie clin d'œil.
// caustics : caustiques de la cornée sur l'iris (eye-caustics-v1) : croissant lumineux opposé à la lumière, retour exact.
// cost   : durée d'une image 1080p en gros plan, coiffure affichée. Valable charge du Mac sous 4.
// PART=effect,looks,vellus,wrinkles,caustics,cost  FACES=makeup-neutral,zuri  PAINT=cpu : repli sur processeur.
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';
const parts = (process.env.PART ?? 'effect').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral,vivian,tuya,asha,zuri,ada,aera,aoi,lani').split(','),
  LOOKS = (process.env.LOOKS ?? 'old-hollywood').split(','),
  LIGHTS = ['softbox', 'raking', 'phoneflash'],
  OPTIONS = [
    { key: 'lipMicrofold', on: 'lip-microfold-v1', name: 'plis des lèvres', view: 'mouth-front' },
    { key: 'skinSebum', on: 'skin-sebum-v2', name: 'zone T', view: 'front' },
    { key: 'lashShadow', on: 'lash-shadow-v1', name: 'ombre des cils', view: 'eyes' },
  ],
  // COST=vellus, COST=wrinkles ou COST=caustics : coût d'un réglage seul, au lieu des trois réglages.
  VELLUS = process.env.COST === 'vellus',
  WRINKLES = process.env.COST === 'wrinkles',
  CAUSTICS = process.env.COST === 'caustics',
  COSTED = VELLUS
    ? [{ key: 'skinVellus', on: 1, off: 0 }]
    : WRINKLES
      ? [{ key: 'skinWrinkles', on: 'skin-wrinkles-v1', off: 'off' }]
      : CAUSTICS
        ? [{ key: 'eyeCaustics', on: 'eye-caustics-v1', off: 'off' }]
        : OPTIONS;
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const browser = await launchStudio();
const open = async face => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  // Three signale un pipeline refusé dans la console, sans exception : sans cette ligne, le contrôle ne le voyait pas.
  page.on('console', line => line.type() === 'error' && errors.push(line.text().slice(0, 400)));
  await page.addInitScript(face => {
    localStorage.setItem('makeup-lab.welcome.v1', 'closed');
    localStorage.setItem('makeup-lab.face.v1', face);
  }, face);
  await page.goto(address(`?step=makeup${process.env.PAINT === 'cpu' ? '&paint=cpu' : ''}`), { waitUntil: 'commit' });
  await interactive(page);
  await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const lab = window.__makeupLab,
      canvas = lab.renderer.domElement,
      { device } = lab.renderer.backend,
      flat = document.createElement('canvas');
    window.__made = 0;
    for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
      const make = device[name].bind(device);
      device[name] = (...a) => (window.__made++, make(...a));
    }
    window.__frames = n => new Promise(done => (n ? requestAnimationFrame(() => __frames(n - 1).then(done)) : done()));
    lab.pinFaceMotion(new Float32Array(16));
    window.__set = async patch => {
      lab.setOptions({ ...lab.options, ...patch });
      await __frames(4);
      while (lab.needsShaderPreparation || lab.snapshot.preparingShaders) await __frames(2);
      await __frames(4);
    };
    // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
    window.__grab = async () => {
      flat.width = canvas.width;
      flat.height = canvas.height;
      const context = flat.getContext('2d', { willReadFrequently: true });
      await __frames(2);
      return new Promise(done =>
        requestAnimationFrame(now => {
          lab.renderRequested = true;
          lab.frame(now);
          context.drawImage(canvas, 0, 0);
          done(context.getImageData(0, 0, flat.width, flat.height).data);
        }),
      );
    };
    // Sur un Mac chargé, une image isolée diffère parfois de quelques valeurs, tout éteint compris. Une égalité au bit
    // près se juge donc sur une image vue deux fois, sans aucune tolérance.
    window.__still = async () => {
      const seen = [];
      while (seen.length < 8) {
        const now = await __grab();
        if (seen.some(old => old.every((v, i) => v === now[i]))) return now;
        seen.push(now);
      }
      throw new Error('Aucune image identique en huit prises.');
    };
    /** Écart entre deux images : part changée, écart moyen et haut (niveaux sur 255), sens, égalité gauche-droite. */
    window.__effect = (a, b) => {
      // Milieu du visage à l'écran : le panneau décale la vue.
      const box = canvas.getBoundingClientRect(),
        middle = ((lab.screenPoint({ u: 0.5, v: 0.5 }, 'skin').x - box.left) / box.width) * flat.width,
        wide = flat.width,
        moves = [],
        side = [0, 0];
      let sum = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = 0.2126 * (b[i] - a[i]) + 0.7152 * (b[i + 1] - a[i + 1]) + 0.0722 * (b[i + 2] - a[i + 2]);
        if (Math.abs(d) < 1) continue;
        moves.push(Math.abs(d));
        sum += d;
        side[(i / 4) % wide < middle ? 0 : 1] += Math.abs(d);
      }
      moves.sort((x, y) => x - y);
      return {
        share: (moves.length / (a.length / 4)) * 100,
        mean: moves.reduce((s, v) => s + v, 0) / (moves.length || 1),
        high: moves[Math.floor(moves.length * 0.95)] ?? 0,
        sign: sum / (moves.length || 1),
        even: Math.min(...side) / Math.max(...side, 1e-6),
      };
    };
    window.__apart = (a, b) => {
      let most = 0;
      for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
      return most;
    };
  });
  return { page, errors };
};
const measure = (page, lights) =>
  page.evaluate(
    async ([OPTIONS, lights]) => {
      const lab = window.__makeupLab,
        off = Object.fromEntries(OPTIONS.map(({ key }) => [key, 'off'])),
        rows = [];
      await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit', ...off });
      for (const lighting of lights) {
        await __set({ lighting });
        for (const { key, on, name, view } of OPTIONS) {
          lab.view(view);
          await new Promise(done => setTimeout(done, 500));
          await __frames(4);
          const base = await __grab(),
            made = window.__made;
          await __set({ [key]: on });
          const shown = await __grab();
          await __set({ [key]: 'off' });
          const back = await __grab();
          rows.push({
            name,
            lighting,
            ...__effect(base, shown),
            back: __apart(base, back),
            made: window.__made - made,
          });
        }
      }
      return rows;
    },
    [OPTIONS, lights],
  );
const line = row =>
  `${row.name.padEnd(16)} ${row.lighting.padEnd(10)} ${row.share.toFixed(2).padStart(5)} % changé · moyen ${row.mean.toFixed(1)} · haut ${row.high.toFixed(0)} · sens ${row.sign > 0 ? '+' : ''}${row.sign.toFixed(1)} · côtés ${(row.even * 100).toFixed(0)} %`;
try {
  if (parts.includes('effect'))
    for (const face of faces) {
      const { page, errors } = await open(face),
        rows = await measure(page, LIGHTS);
      console.log(`— ${face}`);
      for (const row of rows) console.log(' ', line(row));
      say(
        rows.every(row => row.back === 0),
        `${face} · éteint : image d'origine au bit près (écart ${Math.max(...rows.map(row => row.back))})`,
      );
      say(
        rows.every(row => row.made === 0) && !errors.length,
        `${face} · aucun shader créé, aucune erreur ${errors.join(' | ')}`,
      );
      await page.close();
    }
  if (parts.includes('looks')) {
    const { page, errors } = await open(faces[0]);
    for (const look of LOOKS) {
      await page.evaluate(async id => {
        const lab = window.__makeupLab;
        await lab.load(await (await fetch(`/src/assets/style-examples/${id}.look.json`)).json());
        for (let i = 0; i < 1500 && (!lab.canMutate() || lab.layerJob); i++) await new Promise(r => setTimeout(r, 20));
      }, look);
      console.log(`— ${faces[0]}, style ${look}`);
      for (const row of await measure(page, ['softbox'])) console.log(' ', line(row));
    }
    // Une matière à la fois : la poudre doit éteindre la zone T, le gloss lisser les plis, le mat les marquer.
    const only = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        source = await (await fetch('/src/assets/style-examples/old-hollywood.look.json')).json(),
        wait = async () => {
          for (let i = 0; i < 1500 && (!lab.canMutate() || lab.layerJob); i++)
            await new Promise(r => setTimeout(r, 20));
        },
        /** Les gestes d'un produit seul, `times` fois ; `as` change la matière sans changer le trajet. */
        keep = (id, times, as = id) => {
          const layers = source.layers.filter(layer => layer.productId === id),
            ids = new Set(layers.map(layer => layer.id)),
            strokes = source.strokes.filter(stroke => ids.has(stroke.layerId));
          return {
            ...source,
            checkpoints: [],
            layers: layers.map(layer => ({ ...layer, productId: as })),
            strokes: Array.from({ length: times }, (_, k) =>
              strokes.map(stroke => ({ ...stroke, id: crypto.randomUUID(), seed: stroke.seed + k })),
            ).flat(),
          };
        },
        effect = async (key, on, view) => {
          await __set({ lighting: 'softbox', hairStyle: 'none', tool: 'orbit', [key]: 'off' });
          lab.view(view);
          await new Promise(done => setTimeout(done, 500));
          await __frames(4);
          const base = await __grab();
          await __set({ [key]: on });
          const shown = await __grab();
          await __set({ [key]: 'off' });
          const { share, mean, high } = __effect(base, shown);
          return { total: share * mean, share, mean, high };
        },
        out = [];
      for (const [name, look, args] of [
        ...['skin-sebum-v1', 'skin-sebum-v2'].flatMap(model => [
          [`${model}, front nu`, null, ['skinSebum', model, 'front']],
          [`${model}, une couche`, keep('poudre-libre-transparente-free', 1), ['skinSebum', model, 'front']],
          [`${model}, six couches`, keep('poudre-libre-transparente-free', 6), ['skinSebum', model, 'front']],
        ]),
        ['lèvres nues', null, ['lipMicrofold', 'lip-microfold-v1', 'mouth-front']],
        ['rouge', keep('lipstick-carmin-free', 1), ['lipMicrofold', 'lip-microfold-v1', 'mouth-front']],
        [
          'gloss',
          keep('lipstick-carmin-free', 1, 'gloss-clear-free'),
          ['lipMicrofold', 'lip-microfold-v1', 'mouth-front'],
        ],
      ]) {
        try {
          await wait();
          if (look) await lab.load(look);
          else lab.clear();
          await wait();
          await __frames(10);
          out.push({ name, strokes: lab.strokeCount, ...(await effect(...args)) });
        } catch (error) {
          out.push({ name, error: String(error.message).slice(0, 200) });
        }
      }
      return out;
    });
    console.log('— une matière à la fois');
    for (const row of only)
      console.log(
        ' ',
        row.error
          ? `${row.name} : ${row.error}`
          : `${row.name.padEnd(28)} ${row.strokes} gestes · ${row.share.toFixed(2)} % changé · moyen ${row.mean.toFixed(1)} · haut ${row.high.toFixed(0)} · total ${row.total.toFixed(2)}`,
      );
    const total = name => only.find(row => row.name === name)?.total ?? NaN,
      left = (name, bare) => total(name) / total(bare);
    say(
      total('skin-sebum-v2, front nu') === total('skin-sebum-v1, front nu'),
      'zone T : sans poudre, v2 rend la même image que v1',
    );
    say(
      left('skin-sebum-v2, une couche', 'skin-sebum-v2, front nu') <= 0.3,
      `zone T v2 : une couche de poudre éteint au moins 70 % de la brillance (reste ${(left('skin-sebum-v2, une couche', 'skin-sebum-v2, front nu') * 100).toFixed(0)} %, v1 ${(left('skin-sebum-v1, une couche', 'skin-sebum-v1, front nu') * 100).toFixed(0)} %)`,
    );
    say(
      left('gloss', 'lèvres nues') < 0.5 && left('rouge', 'lèvres nues') > 1,
      `plis : le gloss les lisse (${(left('gloss', 'lèvres nues') * 100).toFixed(0)} %), le rouge les marque (${(left('rouge', 'lèvres nues') * 100).toFixed(0)} %)`,
    );
    say(!errors.length, `styles peints, aucune erreur ${errors.join(' | ')}`);
    await page.close();
  }
  if (parts.includes('vellus'))
    for (const face of faces) {
      const { page, errors } = await open(face);
      const { rows, made, back, count, built, skin, smiling, shaped } = await page.evaluate(async root => {
        const lab = window.__makeupLab,
          rows = [],
          ready = async () => {
            for (let i = 0; i < 1500 && (lab.vellusJob || !lab.vellus); i++) await new Promise(r => setTimeout(r, 20));
            await __frames(4);
          };
        await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit', skinVellus: 0 });
        const from = performance.now();
        await __set({ skinVellus: 0.5 });
        await ready();
        const built = performance.now() - from;
        await __set({ skinVellus: 0 });
        const back = [];
        let made = 0;
        for (const lighting of ['softbox', 'raking'])
          for (const view of ['mouth-front', 'front', 'eyes']) {
            // Une lumière neuve recrée le shader de chaque matériau affiché : le duvet l'est aussi à ce moment-là.
            await __set({ lighting, skinVellus: 0.5 });
            lab.view(view);
            await __set({ skinVellus: 0 });
            await new Promise(done => setTimeout(done, 500));
            const base = await __grab(),
              before = window.__made;
            for (const amount of [0.5, 1]) {
              await __set({ skinVellus: amount });
              rows.push({ name: `${view} ${amount * 100} %`, lighting, ...__effect(base, await __grab()) });
            }
            await __set({ skinVellus: 0 });
            back.push(__apart(base, await __grab()));
            made += window.__made - before;
          }
        // Racines affichées contre la peau affichée, en millimètres : expression forte, puis visage reformé.
        const V = lab.camera.position.constructor,
          apart = () => {
            const { vellus } = lab,
              { roots, arrays, moves, channels } = vellus,
              { data } = moves.image,
              held = vellus.weights.array,
              skin = lab.mesh,
              unit = 1000 / (lab.surface.root.getWorldScale(new V()).x / skin.getWorldScale(new V()).x),
              base = skin.geometry.getAttribute('position'),
              { position } = skin.geometry.morphAttributes;
            let most = 0,
              travel = 0;
            for (let i = 0; i < roots.count; i += 5) {
              const shown = [0, 1, 2].map(c => {
                  let value = arrays.root[i * 4 + c];
                  for (let m = 0; m < channels; m++) value += data[(i * channels + m) * 4 + c] * held[m];
                  return value;
                }),
                real = [0, 1, 2].map(c => {
                  let value = 0;
                  for (let k = 0; k < 3; k++) {
                    const id = roots.corners[i * 3 + k];
                    let at = base.array[id * 3 + c];
                    for (let m = 0; m < channels; m++)
                      at += position[m].array[id * 3 + c] * skin.morphTargetInfluences[m];
                    value += at * roots.weights[i * 3 + k];
                  }
                  return value;
                });
              most = Math.max(most, Math.hypot(...shown.map((v, c) => v - real[c])) * unit);
              travel = Math.max(travel, Math.hypot(...shown.map((v, c) => v - arrays.root[i * 4 + c])) * unit);
            }
            return { most, travel };
          };
        await __set({ skinVellus: 1 });
        const pose = new Float32Array(16);
        pose[9] = pose[12] = pose[15] = 1;
        lab.pinFaceMotion(pose);
        await __frames(6);
        const smiling = apart(),
          domain = await import('/@fs' + root + '/packages/domain/src/face-profile.ts');
        lab.pinFaceMotion(new Float32Array(16));
        const profile = [
            ['mouthWidth', 0.8],
            ['headWidth', 0.6],
          ].reduce((shape, [id, value]) => domain.withFaceParameter(shape, id, value), lab.faceProfile),
          reshaped = lab.setFaceProfile(profile);
        await __frames(6);
        const shaped = { ...apart(), reshaped };
        return { rows, back, built, made, smiling, shaped, count: lab.vellus.roots.count, skin: lab.vellus.lightness };
      }, process.cwd());
      console.log(`— ${face}, ${count} poils, clarté de peau ${skin?.toFixed(2)}, prêts en ${built.toFixed(0)} ms`);
      for (const row of rows) console.log(' ', line(row));
      say(
        back.every(v => v === 0) && !made,
        `${face} · duvet éteint : image d'origine au bit près (écart ${Math.max(...back)}), aucun shader (${made})`,
      );
      say(rows[0].share > 0.2 && count > 3000, `${face} · duvet visible en gros plan de la bouche`);
      say(
        smiling.travel > 0.5 && smiling.most < 0.01 && shaped.reshaped && shaped.most < 0.01,
        `${face} · racines sur la peau : expression (déplacées de ${smiling.travel.toFixed(1)} mm, écart ${smiling.most.toFixed(4)} mm), visage reformé ${shaped.reshaped} (écart ${shaped.most.toFixed(4)} mm)`,
      );
      say(!errors.length, `${face} · duvet, aucune erreur ${errors.join(' | ')}`);
      await page.close();
    }
  if (parts.includes('wrinkles'))
    for (const face of faces) {
      const { page, errors } = await open(face);
      const report = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          waitWrinkles = async () => {
            for (let i = 0; i < 1500 && (lab.skinWrinklesJob || !lab.skinWrinkles); i++)
              await new Promise(r => setTimeout(r, 20));
            await __frames(4);
          };
        await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit', skinWrinkles: 'off' });
        lab.pinFaceMotion(new Float32Array(16));
        lab.view('front');
        await new Promise(done => setTimeout(done, 500));
        const restBase = await __still();
        // Un shader déjà en cache se prépare trop vite pour qu'une image du studio s'intercale : l'attente est allongée,
        // pour que ce cas arrive à chaque fois. Rien ne doit alors se dessiner dans la cible des plis.
        const { device } = lab.renderer.backend,
          prepare = device.createRenderPipelineAsync;
        device.createRenderPipelineAsync = async (...a) => {
          // Three vide la description dès le retour de l'appel : le nom se lit avant d'attendre.
          const slow = a[0].label?.includes('skin-wrinkles'),
            made = await prepare(...a);
          if (slow) await new Promise(done => setTimeout(done, 300));
          return made;
        };
        const draw = lab.lighting.onBeforeRender;
        let between = 0;
        lab.lighting.onBeforeRender = () => {
          if (lab.skinWrinklesJob) between++;
          draw();
        };
        const redraw = setInterval(() => (lab.renderRequested = true), 10);
        const from = performance.now();
        await __set({ skinWrinkles: 'skin-wrinkles-v1' });
        await waitWrinkles();
        const built = performance.now() - from;
        clearInterval(redraw);
        device.createRenderPipelineAsync = prepare;
        lab.lighting.onBeforeRender = draw;
        const restOn = await __still();
        // Vérifie l'identité du compositeur GPU (orientation UV, espace sRGB, normale) en forçant une passe à poids nuls.
        // C'est la première passe : le shader préparé doit lui servir, sans en créer un autre pendant l'image.
        const prepared = window.__made,
          forced = lab.skinWrinkles.update(lab.renderer, new Float32Array(16), true),
          late = window.__made - prepared;
        lab.surface.setSkinMaps(forced.color, forced.normal);
        const restForced = await new Promise(done =>
          requestAnimationFrame(() => {
            const canvas = lab.renderer.domElement,
              flat = document.createElement('canvas');
            flat.width = canvas.width;
            flat.height = canvas.height;
            const ctx = flat.getContext('2d', { willReadFrequently: true });
            const saved = lab.lighting.onBeforeRender;
            lab.lighting.onBeforeRender = null;
            lab.lighting.render();
            lab.lighting.onBeforeRender = saved;
            ctx.drawImage(canvas, 0, 0);
            done(ctx.getImageData(0, 0, flat.width, flat.height).data);
          }),
        );
        lab.surface.setSkinMaps(null, null);
        const identityApart = __apart(restBase, restForced);
        const restApart = __apart(restBase, restOn);

        const pose = entries => {
          const w = new Float32Array(16);
          for (const [idx, val] of entries) w[idx] = val;
          return w;
        };
        const POSES = [
          { name: 'sourcils levés', view: 'front', weights: pose([[11, 1]]) },
          {
            name: 'sourire franc',
            view: 'front',
            weights: pose([
              [12, 1],
              [14, 0.45],
            ]),
          },
          { name: 'moue', view: 'mouth-front', weights: pose([[9, 1]]) },
          {
            name: 'clin d’œil droit',
            view: 'eyes',
            weights: pose([
              [2, 1],
              [3, 1],
            ]),
          },
          {
            name: 'yeux fermés',
            view: 'eyes',
            weights: pose([
              [0, 1],
              [1, 1],
              [2, 1],
              [3, 1],
            ]),
          },
        ];
        const rows = [],
          backs = [];
        let made = 0;
        for (const lighting of ['softbox', 'raking']) {
          await __set({ lighting });
          for (const p of POSES) {
            lab.pinFaceMotion(p.weights);
            lab.view(p.view);
            await __set({ skinWrinkles: 'off' });
            await new Promise(done => setTimeout(done, 450));
            const base = await __still(),
              before = window.__made;
            await __set({ skinWrinkles: 'skin-wrinkles-v1' });
            const shown = await __grab(),
              passesBeforeIdle = lab.skinWrinkles.passes;
            await __frames(4);
            const passesAfterIdle = lab.skinWrinkles.passes;
            await __set({ skinWrinkles: 'off' });
            const back = await __still();
            backs.push(__apart(base, back));
            made += window.__made - before;
            // Mesure gauche / droite du visage à l'écran pour contrôler le clin d'œil droit.
            const box = lab.renderer.domElement.getBoundingClientRect(),
              canvas = lab.renderer.domElement,
              middle = ((lab.screenPoint({ u: 0.5, v: 0.5 }, 'skin').x - box.left) / box.width) * canvas.width;
            let leftSum = 0,
              rightSum = 0;
            for (let i = 0; i < base.length; i += 4) {
              const d = Math.abs(
                0.2126 * (shown[i] - base[i]) +
                  0.7152 * (shown[i + 1] - base[i + 1]) +
                  0.0722 * (shown[i + 2] - base[i + 2]),
              );
              if (d < 1) continue;
              if ((i / 4) % canvas.width < middle) leftSum += d;
              else rightSum += d;
            }
            rows.push({
              name: p.name,
              lighting,
              ...__effect(base, shown),
              leftSum,
              rightSum,
              idleExtraPasses: passesAfterIdle - passesBeforeIdle,
            });
          }
        }
        return { built, late, between, restApart, identityApart, backs, made, rows };
      });
      console.log(
        `— ${face}, plis/rougeurs prêts en ${report.built.toFixed(0)} ms · repos ${report.restApart}/255 · identité compositeur ${report.identityApart}/255`,
      );
      for (const row of report.rows)
        console.log(
          ' ',
          line(row),
          `· écran G=${row.leftSum.toFixed(0)} D=${row.rightSum.toFixed(0)} · passes repos +${row.idleExtraPasses}`,
        );
      say(report.between > 3, `${face} · studio affiché pendant la préparation des plis (${report.between} images)`);
      say(
        report.late === 0,
        `${face} · première passe des plis : shader déjà prêt (${report.late} créé en pleine image)`,
      );
      say(report.restApart === 0, `${face} · au repos : image d'origine au bit près (écart ${report.restApart})`);
      say(
        report.identityApart <= 4,
        `${face} · compositeur GPU à poids nuls fidèle aux originaux (écart ${report.identityApart}/255)`,
      );
      say(
        report.backs.every(v => v === 0) && report.made === 0,
        `${face} · éteint : image d'origine au bit près (écart ${Math.max(...report.backs)}), aucun shader peau (${report.made})`,
      );
      const wink = report.rows.find(r => r.name === 'clin d’œil droit' && r.lighting === 'softbox');
      const brows = report.rows.find(r => r.name === 'sourcils levés' && r.lighting === 'raking');
      const smile = report.rows.find(r => r.name === 'sourire franc' && r.lighting === 'raking');
      const pout = report.rows.find(r => r.name === 'moue' && r.lighting === 'raking');
      // À l'écran, l'œil droit du personnage est à gauche (x < middle).
      say(
        !!wink && wink.leftSum > wink.rightSum * 4 && wink.share > 0.2,
        `${face} · clin d'œil droit asymétrique sur le bon œil (écran G=${wink?.leftSum.toFixed(0)} vs D=${wink?.rightSum.toFixed(0)})`,
      );
      say(
        !!brows && brows.share > 0.2 && brows.high >= 4 && !!smile && smile.share > 0.2 && !!pout && pout.share > 0.2,
        `${face} · plis visibles sur sourcils (${brows?.share.toFixed(2)} %, haut ${brows?.high.toFixed(0)}), sourire (${smile?.share.toFixed(2)} %, haut ${smile?.high.toFixed(0)}), moue (${pout?.share.toFixed(2)} %, haut ${pout?.high.toFixed(0)})`,
      );
      say(
        report.rows.every(r => r.idleExtraPasses === 0),
        `${face} · pose figée : 0 passe GPU inutile`,
      );
      say(!errors.length, `${face} · plis/rougeurs, aucune erreur ${errors.join(' | ')}`);
      await page.close();
    }
  if (parts.includes('caustics'))
    for (const face of faces) {
      const { page, errors } = await open(face);
      const report = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          waitCaustics = async () => {
            for (let i = 0; i < 1500 && (lab.eyeCausticsJob || !lab.eyeCausticsTex); i++)
              await new Promise(r => setTimeout(r, 20));
            while (lab.needsShaderPreparation || lab.snapshot.preparingShaders) await __frames(2);
            await __frames(4);
          };
        await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit', eyeCaustics: 'off' });
        lab.view('eyes');
        await new Promise(done => setTimeout(done, 450));
        const offBeforeLoad = await __grab();
        const from = performance.now();
        await __set({ eyeCaustics: 'eye-caustics-v1' });
        await waitCaustics();
        const built = performance.now() - from;
        await __set({ eyeCaustics: 'off' });
        const offAfterLoad = await __grab();
        const initApart = __apart(offBeforeLoad, offAfterLoad);
        const rows = [],
          backs = [];
        let made = 0;
        for (const lighting of ['softbox', 'raking', 'side-light']) {
          await __set({ lighting, eyeCaustics: 'off' });
          await new Promise(done => setTimeout(done, 350));
          const base = await __grab(),
            before = window.__made;
          await __set({ eyeCaustics: 'eye-caustics-v1' });
          const shown = await __grab();
          await __set({ eyeCaustics: 'off' });
          const back = await __grab();
          backs.push(__apart(base, back));
          made += window.__made - before;
          let maxPos = 0,
            maxNeg = 0;
          for (let i = 0; i < base.length; i += 4) {
            const d =
              0.2126 * (shown[i] - base[i]) +
              0.7152 * (shown[i + 1] - base[i + 1]) +
              0.0722 * (shown[i + 2] - base[i + 2]);
            if (d > maxPos) maxPos = d;
            if (d < maxNeg) maxNeg = d;
          }
          rows.push({ name: 'iris caustiques', lighting, ...__effect(base, shown), maxPos, maxNeg });
        }
        return { built, initApart, backs, made, rows };
      });
      console.log(
        `— ${face}, caustiques prêtes en ${report.built.toFixed(0)} ms · retour après chargement ${report.initApart}/255`,
      );
      for (const row of report.rows)
        console.log(' ', line(row), `· max +${row.maxPos.toFixed(0)} / ${row.maxNeg.toFixed(0)}`);
      say(
        report.initApart === 0 && report.backs.every(v => v === 0) && report.made === 0,
        `${face} · caustiques éteintes : image d'origine au bit près (écart ${Math.max(report.initApart, ...report.backs)}), aucun shader (${report.made})`,
      );
      const side = report.rows.find(r => r.lighting === 'side-light') ?? report.rows.find(r => r.lighting === 'raking');
      say(
        !!side && side.maxPos >= 4 && side.maxNeg <= -2 && side.share > 0.05 && side.share < 5,
        `${face} · caustiques visibles sur l'iris seul (${side?.share.toFixed(2)} %, +${side?.maxPos.toFixed(0)} / ${side?.maxNeg.toFixed(0)})`,
      );
      say(!errors.length, `${face} · caustiques, aucune erreur ${errors.join(' | ')}`);
      await page.close();
    }
  if (parts.includes('cost')) {
    const load = loadavg()[0],
      { page, errors } = await open(faces[0]);
    const rows = await page.evaluate(
      async ([COSTED, WRINKLES, CAUSTICS]) => {
        const lab = window.__makeupLab,
          { queue } = lab.renderer.backend.device,
          mid = list => list.toSorted((a, b) => a - b)[list.length >> 1],
          poseA = new Float32Array(16),
          poseB = new Float32Array(16);
        poseA[11] = 0.7;
        poseA[12] = 0.8;
        poseB[11] = 0.75;
        poseB[12] = 0.85;
        let flip = 0;
        const run = async (animate = false) => {
            const list = [];
            for (let k = 0; k < 5; k++) {
              await queue.onSubmittedWorkDone();
              const from = performance.now();
              for (let i = 0; i < 8; i++) {
                if (animate) lab.surface.animateFace(++flip % 2 ? poseA : poseB, 0);
                lab.renderRequested = true;
                lab.lighting.render();
              }
              await queue.onSubmittedWorkDone();
              list.push((performance.now() - from) / 8);
            }
            return mid(list);
          },
          all = on => Object.fromEntries(COSTED.map(option => [option.key, on ? option.on : (option.off ?? 'off')])),
          rows = [];
        await __set({ lighting: 'softbox', hairMotion: false, jewelryMotion: false, tool: 'orbit', ...all(false) });
        if (WRINKLES) {
          await __set(all(true));
          for (let i = 0; i < 1500 && (lab.skinWrinklesJob || !lab.skinWrinkles); i++)
            await new Promise(r => setTimeout(r, 20));
          await __set(all(false));
          lab.pinFaceMotion(poseA);
        }
        if (CAUSTICS) {
          await __set(all(true));
          for (let i = 0; i < 1500 && (lab.eyeCausticsJob || !lab.eyeCausticsTex); i++)
            await new Promise(r => setTimeout(r, 20));
          while (lab.needsShaderPreparation || lab.snapshot.preparingShaders) await __frames(2);
          await __set(all(false));
        }
        for (const view of ['mouth-front', 'front', 'eyes']) {
          lab.view(view);
          await new Promise(done => setTimeout(done, 500));
          // Éteint, allumé, éteint : le second « éteint » sert de témoin, il donne le bruit de la mesure.
          const off = [],
            on = [],
            again = [];
          for (let i = 0; i < 9; i++)
            for (const list of i % 2 ? [again, on, off] : [off, on, again]) {
              await __set(all(list === on));
              list.push(await run(WRINKLES));
            }
          rows.push({
            view,
            off: mid(off),
            gap: mid(on.map((v, i) => v - (off[i] + again[i]) / 2)),
            noise: mid(again.map((v, i) => Math.abs(v - off[i]))),
          });
        }
        return rows;
      },
      [COSTED, WRINKLES, CAUSTICS],
    );
    for (const { view, off, gap, noise } of rows)
      say(
        gap <= 0.8 && !errors.length,
        `coût, vue ${view}, ${VELLUS ? 'duvet à 100 %' : WRINKLES ? 'plis animés chaque image' : CAUSTICS ? 'caustiques cornée' : 'les trois ensemble'} : ${off.toFixed(2)} ms, écart ${gap >= 0 ? '+' : ''}${gap.toFixed(2)} ms · bruit du témoin ${noise.toFixed(2)} ms · charge ${load.toFixed(1)} → ${loadavg()[0].toFixed(1)}${load < 4 ? '' : ' : INDICATIF'}`,
      );
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `gros plan : ${failed} en échec` : 'gros plan : OK');
process.exitCode = failed ? 1 : 0;
