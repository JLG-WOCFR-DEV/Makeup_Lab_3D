// OP-32 · Paillettes dans l'ombre (glint-shadow-v1). Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// La lumière ajoutée par les paillettes se lit seule, en valeurs linéaires, dans une cible à virgule flottante.
// PART=effect : lampe seule puis décor seul, paillettes, duochrome et fards nacrés ; halo ; carte d'ombre ; retour exact.
// PART=start  : options gardées d'une visite à l'autre, puis aller et retour sur l'autre personnage.
// PART=cost   : durée d'une image 1080p en gros plan. Valable charge du Mac sous 4.
// ONLY='^paillettes$' : une seule matière. RAW=1 : toutes les valeurs relevées.
// FACES=makeup-neutral,zuri  LIGHTS=butterfly,sun,rembrandt  PAINT=cpu : repli sur processeur.
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';

const parts = (process.env.PART ?? 'effect').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral').split(','),
  lights = (process.env.LIGHTS ?? 'butterfly,sun,rembrandt').split(','),
  only = process.env.ONLY ?? '.',
  paint = process.env.PAINT === 'cpu' ? 'cpu' : 'gpu',
  GLITTER = 'paillettes-festival-or-free',
  DUOCHROME = 'highlighter-glass-irise-free',
  PEARL = 'highlighter-dore-free';
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const browser = await launchStudio();
try {
  for (const face of faces) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
    await page.addInitScript(face => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab-hair-v1', 'none');
      localStorage.setItem('makeup-lab.face.v1', face);
    }, face);
    await page.goto(address(`?step=makeup${paint === 'cpu' ? '&paint=cpu' : ''}`), { waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    await page.evaluate(async () => {
      const lab = window.__makeupLab,
        canvas = lab.renderer.domElement,
        { device } = lab.renderer.backend,
        flat = document.createElement('canvas'),
        style = async name => (await fetch(`/src/assets/style-examples/${name}.look.json`)).json(),
        [tears, shards, plain] = [
          await style('euphoria-glitter-tears'),
          await style('eclats-de-verre'),
          await style('old-hollywood'),
        ],
        // Three tel que le studio l'a chargé : une seconde copie ne saurait pas rendre dans son moteur.
        served = await (await fetch('/src/face-shadow.ts')).text(),
        THREE = await import(/from "([^"]*three_webgpu[^"]*)"/.exec(served)[1]);
      window.__made = 0;
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
        const make = device[name].bind(device);
        device[name] = (...a) => (window.__made++, make(...a));
      }
      const frames = (window.__frames = n =>
        new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())));
      const free = async () => {
        for (let i = 0; i < 3000 && (!lab.canMutate() || lab.layerJob); i++) await new Promise(r => setTimeout(r, 20));
      };
      lab.pinFaceMotion(new Float32Array(16));
      window.__set = async patch => {
        lab.setOptions({ ...lab.options, ...patch });
        await frames(6);
        const busy = () =>
          lab.needsShaderPreparation ||
          lab.snapshot.preparingShaders ||
          lab.snapshot.hairLoading ||
          // Le filtre d'ombre se charge au premier usage : une machine occupée peut y mettre plusieurs images.
          lab.faceShadowOn !== (lab.options.faceShadow === 'face-shadow-v1') ||
          lab.surface.hairStyle !== lab.options.hairStyle;
        while (busy()) await frames(2);
        await frames(6);
      };
      /** Un seul produit sur tout le visage : il emprunte le trajet de la poudre d'un style. */
      window.__wear = async product => {
        await free();
        const products = [...tears.products, ...shards.products.filter(p => !tears.products.some(q => q.id === p.id))],
          path = 'poudre-libre-transparente-free',
          own = plain.layers.filter(layer => layer.productId === path),
          named = new Map(own.map(layer => [layer.id, `${product}-${layer.region}`]));
        await lab.load({
          ...tears,
          products,
          checkpoints: [],
          faceGems: [],
          brushReserves: plain.brushReserves,
          toolCleanEvents: [],
          layers: own.map(layer => ({ ...layer, id: named.get(layer.id), productId: product, order: 0 })),
          strokes: plain.strokes
            .filter(stroke => named.has(stroke.layerId))
            .map(stroke => ({
              ...stroke,
              id: crypto.randomUUID(),
              layerId: named.get(stroke.layerId),
              surface: { ...stroke.surface, layerIds: stroke.surface.layerIds.map(id => named.get(id)) },
            })),
        });
        await free();
        await frames(20);
        while (lab.needsShaderPreparation || lab.snapshot.preparingShaders) await frames(2);
        await frames(6);
        return lab.strokeCount;
      };
      /** De face, cadré sous le nez : la joue, la lèvre et le menton remplissent l'image. */
      window.__near = async away => {
        const point = lab.surface.paintWorldPoint({ u: 0.5, v: 0.5 }, 'skin');
        lab.controls.target.copy(point);
        lab.camera.position.copy(point).add(new THREE.Vector3(0, 0, away));
        lab.controls.update();
        lab.renderRequested = true;
        await frames(8);
      };
      // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
      window.__grab = async before => {
        flat.width = canvas.width;
        flat.height = canvas.height;
        const context = flat.getContext('2d', { willReadFrequently: true });
        await frames(2);
        return new Promise(done =>
          requestAnimationFrame(now => {
            before?.();
            lab.renderRequested = true;
            lab.frame(now);
            context.drawImage(canvas, 0, 0);
            done(context.getImageData(0, 0, flat.width, flat.height).data);
          }),
        );
      };
      window.__apart = (a, b) => {
        let most = 0;
        for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
        return most;
      };
      const targets = [1, 2].map(k => new THREE.RenderTarget(960 * k, 540 * k, { type: THREE.FloatType, samples: 0 }));
      /**
       * Lumière linéaire d'une couche de la scène, sans fond. `lamp: false` éteint la lampe vue par les paillettes,
       * `room: false` le décor. `only` : seuls ces maillages restent visibles. `half` : à la taille du halo.
       * `shadow: false` : aucune ombre portée, la référence de la peau.
       */
      window.__light = async ({ lamp = true, room = true, only, half = false, shadow = true }) => {
        const { scene, renderer, sparkleLight } = lab,
          camera = lab.camera.clone(),
          target = targets[half ? 0 : 1],
          radiance = sparkleLight.radiance.value.clone(),
          // Lumière de salle du duochrome : une fraction de la lampe, comptée avec le décor.
          ambient = lab.fxOverlay?.ambient,
          salle = ambient?.value,
          hidden = [],
          kept = [scene.backgroundNode, scene.background, scene.environmentIntensity];
        await frames(1);
        scene.traverse(object => {
          const away = object.isMesh ? !only.includes(object) : object.isLight && object !== lab.keyLight;
          if (!away || !object.visible) return;
          // Un maillage masqué cacherait aussi ses enfants : une couche vide le retire seul.
          hidden.push([object, object.layers.mask]);
          object.layers.mask = 1 << 28;
        });
        // Une lampe secondaire se coupe par son intensité : la retirer recompilerait tout.
        const others = [];
        scene.traverse(object => {
          if (object.isLight && object !== lab.keyLight) others.push([object, object.intensity]);
        });
        for (const [light, mask] of hidden) if (light.isLight) light.layers.mask = mask;
        for (const [light] of others) light.intensity = 0;
        scene.backgroundNode = null;
        scene.background = null;
        const strength = lab.keyLight.shadow.intensity;
        if (!shadow) lab.keyLight.shadow.intensity = 0;
        if (!lamp) sparkleLight.radiance.value.setRGB(0, 0, 0);
        if (!room) {
          scene.environmentIntensity = 0;
          if (ambient) ambient.value = 0;
        }
        const from = renderer.getRenderTarget(),
          alpha = renderer.getClearAlpha(),
          clear = renderer.getClearColor(new THREE.Color());
        try {
          renderer.setClearColor(0x000000, 0);
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
        } finally {
          renderer.setRenderTarget(from);
          renderer.setClearColor(clear, alpha);
          [scene.backgroundNode, scene.background, scene.environmentIntensity] = kept;
          sparkleLight.radiance.value.copy(radiance);
          if (ambient) ambient.value = salle;
          lab.keyLight.shadow.intensity = strength;
          for (const [light, value] of others) light.intensity = value;
          for (const [object, mask] of hidden) object.layers.mask = mask;
        }
        const data = await renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height),
          out = new Float64Array(target.width * target.height);
        for (let i = 0; i < out.length; i++) out[i] = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2];
        return out;
      };
      /** Halo de la lampe seule, avant flou, dans la cible de la passe : une image sans le décor, puis la scène revient. */
      window.__halo = async () => {
        await __grab(() => (lab.scene.environmentIntensity = 0));
        lab.scene.environmentIntensity = 1;
        const { renderTarget } = lab.fxOverlay.halo.glow.pass,
          { width, height } = renderTarget,
          raw = await lab.renderer.readRenderTargetPixelsAsync(renderTarget, 0, 0, width, height),
          half = v => {
            const e = (v >> 10) & 31,
              f = v & 1023;
            return (v >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024));
          },
          read = raw instanceof Uint16Array ? half : v => v,
          stride = raw.length / height,
          out = new Float64Array(width * height);
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++)
            for (let k = 0; k < 3; k++) out[y * width + x] += read(raw[y * stride + x * 4 + k]);
        return out;
      };
    });

    if (parts.includes('effect')) {
      const rows = await page.evaluate(
        async ({ lights, products }) => {
          const lab = window.__makeupLab,
            rows = [];
          await __set({
            hairStyle: 'none',
            hairMotion: false,
            jewelryMotion: false,
            tool: 'orbit',
            faceShadow: 'off',
            sparkle: 'off',
          });
          const SHOWN = { faceShadow: 'face-shadow-v1', glintShadow: 'glint-shadow-v1' };
          for (const [name, product, sparkle, hairStyle] of products) {
            const strokes = await __wear(product);
            await __near(26);
            for (const lighting of lights) {
              await __set({ lighting, sparkle, hairStyle, ...SHOWN, faceShadow: 'off' });
              // Image posée : deux prises de suite identiques. Sur un Mac chargé, la première peut arriver trop tôt.
              let start = await __grab();
              for (let i = 0; i < 20; i++) {
                const next = await __grab();
                if (!__apart(start, next)) break;
                start = next;
              }
              await __set({ ...SHOWN, glintShadow: 'off' });
              const skin = [lab.mesh],
                overlay = sparkle === 'off',
                // Relu à chaque fois : la surimpression est reconstruite à la bascule.
                film = () => [lab.fxOverlay.mesh];
              // Part de lampe reçue par la peau elle-même : la référence, pixel par pixel.
              const on = await __light({ lamp: false, room: false, only: skin }),
                seen = () => (overlay ? [lab.mesh, ...film()] : skin),
                // Leur part visible : l'écart avec et sans lampe pour elles, la peau cachant ce qui est derrière elle.
                lampOf = async () => {
                  const all = await __light({ room: false, only: seen() }),
                    without = await __light({ lamp: false, room: false, only: seen() });
                  return all.map((v, i) => v - without[i]);
                },
                roomOf = () => __light({ lamp: false, only: overlay ? film() : skin });
              const free = await lampOf(),
                freeRoom = await roomOf();
              const haloFree = overlay ? await __halo() : null;
              await __set(SHOWN);
              const shaded = await lampOf(),
                shadedRoom = await roomOf(),
                shown = await __grab(),
                haloShaded = overlay ? await __halo() : null;
              // La carte d'ombre refaite pendant cette image ne doit rien changer, halo compris.
              const redrawn = await __grab(() => (lab.keyLight.shadow.needsUpdate = true)),
                redrawn2 = await __grab();
              const small = await __light({ lamp: false, room: false, only: skin, half: true });
              const bare = await __light({ lamp: false, room: false, only: skin, shadow: false }),
                smallBare = await __light({ lamp: false, room: false, only: skin, half: true, shadow: false }),
                hair = lab.snapshot.hairShown;
              await __set({ faceShadow: 'off', glintShadow: 'glint-shadow-v1' });
              const back = await __grab();
              let umbra = 0,
                leak = 0,
                stray = 0,
                half = 0,
                apart = 0,
                open = 0,
                openApart = 0,
                freeUmbra = 0;
              const peak = free.reduce((m, v) => Math.max(m, v), 0);
              for (let i = 0; i < free.length; i++) {
                if (free[i] < 1e-3 || bare[i] < 5e-3) continue;
                const share = on[i] / bare[i],
                  own = shaded[i] / free[i];
                if (share < 1e-3) {
                  umbra++;
                  freeUmbra += free[i];
                  leak += shaded[i];
                  // En limite d'ombre, deux shaders arrondissent un peu autrement : un pixel sur mille au plus.
                  if (own > 0.01) stray++;
                } else if (share < 0.95) {
                  half++;
                  apart += Math.abs(own - share);
                } else {
                  open++;
                  openApart += Math.abs(own - share);
                }
              }
              // Halo : pixels en pleine ombre, voisins compris, car la passe a son propre bruit.
              const glow = [0, 0],
                all = [0, 0],
                dark = i => smallBare[i] > 5e-3 && small[i] / smallBare[i] < 1e-3;
              for (let i = 961; haloFree && i < small.length - 961; i++) {
                all[0] += haloFree[i];
                all[1] += haloShaded[i];
                if (![0, -1, 1, -960, 960, -961, -959, 959, 961].every(by => dark(i + by))) continue;
                glow[0] += haloFree[i];
                glow[1] += haloShaded[i];
              }
              let roomApart = 0,
                roomPeak = 0;
              for (let i = 0; i < freeRoom.length; i++) {
                roomApart = Math.max(roomApart, Math.abs(freeRoom[i] - shadedRoom[i]) / (freeRoom[i] + 1));
                roomPeak = Math.max(roomPeak, freeRoom[i]);
              }
              rows.push({
                name,
                hair,
                lighting,
                strokes,
                umbra,
                leak,
                stray,
                freeUmbra,
                peak,
                half,
                apart: apart / Math.max(1, half),
                open,
                openApart: openApart / Math.max(1, open),
                roomApart,
                roomPeak,
                glow,
                halo: all,
                redrawn: Math.max(__apart(shown, redrawn), __apart(shown, redrawn2)),
                back: __apart(start, back),
                moved: __apart(start, shown),
              });
            }
          }
          return rows;
        },
        {
          lights,
          products: [
            ['paillettes', GLITTER, 'off', 'none'],
            ['paillettes, carré', GLITTER, 'off', 'bob'],
            ['duochrome', DUOCHROME, 'off', 'none'],
            ['fard nacré', PEARL, 'makeup-sparkle-v1', 'none'],
          ].filter(([name]) => new RegExp(only).test(name)),
        },
      );
      console.log(`— ${face}, peinture ${paint}`);
      for (const r of rows) {
        const name = `${face} · ${r.name}, ${r.lighting}`;
        if (process.env.RAW) console.log(JSON.stringify(r));
        say(
          r.umbra >= 20 && r.freeUmbra > 0.1 && r.leak < r.freeUmbra * 1e-3 && r.stray <= r.umbra * 1e-3,
          `${name} : pleine ombre, ${r.umbra} pixels brillants, lampe ${r.freeUmbra.toFixed(2)} → ${r.leak.toFixed(5)}, ${r.stray} au-dessus de 1 %`,
        );
        say(
          r.half >= 20 && r.apart < 0.01 && r.openApart < 0.005,
          `${name} : pénombre, ${r.half} pixels, écart moyen à la part reçue par la peau ${r.apart.toFixed(4)} ; en pleine lumière ${r.openApart.toFixed(4)}`,
        );
        say(
          r.roomPeak > 0 && r.roomApart < 1e-3,
          `${name} : décor gardé, écart relatif ${r.roomApart.toExponential(1)}, éclat le plus fort ${r.roomPeak.toFixed(2)}`,
        );
        if (r.halo[0] > 0)
          say(
            r.glow[1] < 1e-3 && r.halo[1] < r.halo[0],
            `${name} : halo de la lampe, en pleine ombre ${r.glow[0].toFixed(2)} → ${r.glow[1].toFixed(3)}, en tout ${r.halo[0].toFixed(0)} → ${r.halo[1].toFixed(0)}`,
          );
        say(
          r.redrawn === 0 && r.back === 0,
          `${name} : carte d'ombre refaite pendant l'image, écart ${r.redrawn} · option éteinte, écart ${r.back}`,
        );
      }
    }
    if (parts.includes('start')) {
      await page.evaluate(() => {
        localStorage.setItem('makeup-lab.face-shadow.v1', 'face-shadow-v1');
        localStorage.setItem('makeup-lab.sparkle.v1', 'makeup-sparkle-v1');
      });
      await page.reload({ waitUntil: 'commit' });
      await interactive(page);
      const state = () =>
          page.evaluate(() => {
            const lab = window.__makeupLab;
            return {
              on: lab.faceShadowOn && !!lab.sparkleLight.shadow && !!lab.mesh.material.emissiveNode,
              error: lab.snapshot.error,
            };
          }),
        opened = await state();
      // Aller et retour sur l'autre personnage : il ne reçoit aucune ombre portée.
      const visited = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          calm = async () => {
            for (let i = 0; i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders); i++)
              await new Promise(r => setTimeout(r, 20));
            await new Promise(r => setTimeout(r, 300));
          },
          refusals = [];
        await calm();
        refusals.push(await lab.switchAvatar('canonical'));
        await calm();
        refusals.push(await lab.switchAvatar('metahuman'));
        await calm();
        return refusals.filter(Boolean);
      });
      const back = await state();
      say(
        opened.on && back.on && !opened.error && !back.error && !visited.length,
        `${face} · ouverture avec les options gardées ${opened.on}, autre personnage puis retour ${back.on} ${visited.join(' ')} ${opened.error ?? back.error ?? ''}`,
      );
    }
    if (parts.includes('cost')) {
      const from = loadavg()[0],
        rows = await page.evaluate(async product => {
          const lab = window.__makeupLab,
            { queue } = lab.renderer.backend.device,
            mid = list => list.toSorted((a, b) => a - b)[list.length >> 1],
            time = async () => {
              const list = [];
              for (let k = 0; k < 10; k++) {
                await queue.onSubmittedWorkDone();
                const start = performance.now();
                for (let i = 0; i < 10; i++) {
                  lab.renderRequested = true;
                  lab.lighting.render();
                }
                await queue.onSubmittedWorkDone();
                list.push((performance.now() - start) / 10);
              }
              return mid(list);
            },
            rows = [];
          await __set({
            hairStyle: 'none',
            hairMotion: false,
            jewelryMotion: false,
            tool: 'orbit',
            lighting: 'sun',
            sparkle: 'makeup-sparkle-v1',
            faceShadow: 'face-shadow-v1',
          });
          await __wear(product);
          await __near(26);
          for (let turn = 0; turn < 3; turn++)
            for (const glintShadow of ['off', 'glint-shadow-v1', 'off']) {
              await __set({ glintShadow });
              rows.push(await time());
            }
          return [0, 1, 2].map(k => mid(rows.filter((_, i) => i % 3 === k)));
        }, GLITTER),
        busy = Math.max(from, loadavg()[0]);
      console.log(
        `  coût, tout le visage pailleté · éteint ${rows[0].toFixed(2)} ms · allumé ${rows[1].toFixed(2)} ms · témoin éteint ${rows[2].toFixed(2)} ms · charge ${busy.toFixed(1)}`,
      );
      if (busy < 4) say(rows[1] - Math.max(rows[0], rows[2]) <= 1, `${face} · coût d'une milliseconde au plus`);
      else console.log('  coût non qualifié : charge du Mac au-dessus de 4');
    }
    say(!errors.length, `${face} · aucune erreur ${[...new Set(errors)].slice(0, 4).join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? 'ÉCHEC' : 'VALIDÉ', loadavg()[0].toFixed(1));
process.exitCode = failed ? 1 : 0;
