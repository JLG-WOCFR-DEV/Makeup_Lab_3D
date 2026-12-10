// Lot 30 — preuve headless de l'Atelier FX (makeup-fx-v1, glitter-brdf-v2, Club UV, face-gems-v1, pochoirs).
// 1. Étude NEUVE créée par le studio (v0.24, sans FX) : peinte au pointeur, aucune surimpression FX ni strass dans la
//    scène ; le journal est enregistré dans `<PROOF_OUT>/look-v024.json`.
// 2. Si REFERENCE_URL et VARIANT_URL désignent deux bundles figés (perf-qualification.vite.config.mjs), ce journal est
//    rendu par perf-made-up-pixels.mjs sur WebGPU, CPU sur WebGPU et WebGL2 : l'écart doit valoir 0/255.
// 3. Sur la même page : produits FX ajoutés (v0.25), paillettes et néon UV peints au pointeur, puis
//    scintillement des paillettes entre deux caméras à 5°, lueur Club UV, pochoir étoile, strass (souris, API, miroir),
//    suivi des strass sous expressions et morphologie, annuler/rétablir, rejeu du journal.
// Prérequis : serveur Vite de ce worktree via Portly (PROOF_URL ; modules du domaine importés par /@fs).
// Profils Chrome jetables, aucun accès à l'étude IndexedDB de l'utilisateur ; PROOF_OUT est ignoré par Git.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = process.env.PROOF_OUT ?? 'output/lot30-fx';
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5383/';
const profiles = [
  { name: 'gpu', query: '' },
  { name: 'cpu', query: '&paint=cpu' },
  { name: 'webgl', query: '&backend=webgl' },
];
const selected = profiles.filter(
  profile => !process.env.PROOF_PROFILE || process.env.PROOF_PROFILE.split(',').includes(profile.name),
);
assert.ok(selected.length, 'profil de recette');
await mkdir(output, { recursive: true });
const chrome =
  process.env.CHROME_PATH ??
  `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const browser = await chromium.launch({
  headless: true,
  executablePath: chrome,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const root = `/@fs${process.cwd()}`;
const report = {};
let failed = false;

async function open(context, query) {
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') console.error(message.text().slice(0, 300));
  });
  await page.goto(`${url}?step=makeup${query}`);
  await page.waitForFunction(
    () => {
      const lab = window.__makeupLab;
      return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
    },
    null,
    { timeout: 300_000 },
  );
  assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.error), null);
  await page.evaluate(() => {
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const lab = window.__makeupLab;
    const pixels = async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
      canvas.drawImage(image, 0, 0);
      return { data: canvas.getImageData(0, 0, image.width, image.height).data, width: image.width };
    };
    let time = performance.now();
    window.__lot30 = {
      wait,
      calm: async () => {
        for (
          let i = 0;
          i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders || lab.diagnostics().gpuInspectionPending);
          i++
        )
          await wait(20);
      },
      /** Pose neutre figée, sans coiffure ni mouvement, boucle de rendu arrêtée : images reproductibles. */
      freeze: async () => {
        const options = { hairMotion: false, jewelryMotion: false, tool: 'orbit', hairStyle: 'none' };
        for (let i = 0; i < 12; i++) {
          lab.setOptions({ ...lab.options, ...options });
          await wait(500);
          if (i > 2 && lab.snapshot.hairShown === 'none' && !lab.snapshot.hairLoading && lab.canMutate()) break;
        }
        lab.pinFaceMotion(lab.faceDirector.rest());
        await wait(800);
        lab.renderer.setAnimationLoop(null);
        await wait(200);
      },
      render: async (count = 12) => {
        for (let i = 0; i < count; i++) {
          time += 17;
          // Rendu à la demande : sans demande explicite, une image identique n'est pas présentée de nouveau.
          lab.renderRequested = true;
          lab.frame(time);
          await (lab.renderer.backend.device?.queue.onSubmittedWorkDone() ?? wait(40));
        }
      },
      /** Tourne la caméra autour de sa cible, autour de la verticale du monde. */
      orbit: degrees => {
        const camera = lab.camera,
          target = lab.controls.target,
          angle = (degrees * Math.PI) / 180;
        const x = camera.position.x - target.x,
          z = camera.position.z - target.z;
        camera.position.x = target.x + x * Math.cos(angle) + z * Math.sin(angle);
        camera.position.z = target.z - x * Math.sin(angle) + z * Math.cos(angle);
        camera.lookAt(target);
        lab.controls.update();
      },
      /** Gros plan : la caméra vise le point de peau à `distance` unités du monde, dans sa direction actuelle. */
      closeUp: (uv, distance) => {
        const point = lab.surface.paintWorldPoint(uv, 'skin'),
          camera = lab.camera,
          target = lab.controls.target;
        const direction = camera.position.clone().sub(target).normalize();
        lab.controls.minDistance = 1;
        target.copy(point);
        camera.position.copy(point).addScaledVector(direction, distance);
        camera.lookAt(target);
        lab.controls.update();
      },
      /** Image avec / sans la surimpression FX, même pose et même caméra. */
      overlayPair: async () => {
        const overlay = lab.fxOverlay;
        await window.__lot30.render();
        const withFx = lab.screenshot();
        const show = overlay.show;
        overlay.show = () => {};
        overlay.mesh.visible = false;
        await window.__lot30.render();
        const withoutFx = lab.screenshot();
        overlay.show = show;
        overlay.mesh.visible = true;
        await window.__lot30.render();
        return { withFx, withoutFx };
      },
      pixels,
      /** Pixels où la surimpression ajoute plus de `threshold` en luminance, dans une boîte en coordonnées client. */
      glints: async ({ withFx, withoutFx }, client, threshold = 24) => {
        const a = await pixels(withFx),
          b = await pixels(withoutFx);
        const rect = lab.renderer.domElement.getBoundingClientRect();
        const set = new Map(),
          scale = a.width / rect.width;
        // Boîte ramenée au canevas : les pixels de la capture commencent à son coin.
        const box = {
          x0: client.x0 - rect.left,
          x1: client.x1 - rect.left,
          y0: client.y0 - rect.top,
          y1: client.y1 - rect.top,
        };
        let sum = [0, 0, 0],
          n = 0;
        const height = a.data.length / 4 / a.width;
        for (let y = Math.max(0, Math.floor(box.y0 * scale)); y < Math.min(height, box.y1 * scale); y++)
          for (let x = Math.max(0, Math.floor(box.x0 * scale)); x < Math.min(a.width, box.x1 * scale); x++) {
            const i = (y * a.width + x) * 4;
            const d = [a.data[i] - b.data[i], a.data[i + 1] - b.data[i + 1], a.data[i + 2] - b.data[i + 2]];
            sum = sum.map((value, k) => value + d[k]);
            n++;
            {
              const added = 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2];
              if (added > threshold) set.set(`${x},${y}`, added);
            }
          }
        return { set, mean: sum.map(value => +(value / Math.max(n, 1)).toFixed(3)), pixels: n, scale };
      },
    };
  });
  return { page, errors };
}
const calm = page => page.evaluate(() => window.__lot30.calm());
const step = (profile, text) => console.error(`[${profile}] ${new Date().toISOString().slice(11, 19)} ${text}`);
const exported = page => page.evaluate(() => window.__makeupLab.exportLook());

async function drag(page, uvs) {
  const points = await page.evaluate(
    uvs => uvs.map(uv => window.__makeupLab.screenPoint(uv, 'skin')).filter(Boolean),
    uvs,
  );
  assert.ok(points.length >= uvs.length - 2, `points écran ${points.length}/${uvs.length}`);
  await page.mouse.move(points[0].x, points[0].y);
  await page.waitForTimeout(120);
  await page.mouse.down();
  for (const point of points.slice(1)) {
    await page.mouse.move(point.x, point.y, { steps: 3 });
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  await calm(page);
}
const line = (u0, v, du = 0.006, count = 8) => Array.from({ length: count }, (_, i) => ({ u: u0 + i * du, v }));

async function selectProduct(page, catalogId, extra = {}) {
  const id = await page.evaluate(
    async ({ root, catalogId, extra }) => {
      const domain = await import(`${root}/packages/domain/src/index.ts`),
        creative = await import(`${root}/packages/domain/src/creative-catalog.ts`),
        lab = window.__makeupLab;
      // Produits FX : catalogue créatif de l'Atelier (makeup-catalog-fx-v1), hors du catalogue principal.
      const entry = domain.catalogEntry(catalogId) ?? creative.creativeEntry(catalogId);
      const product = domain.skinApplicationProduct(entry.product);
      if (!lab.exportLook().products.some(entry => entry.id === product.id)) await lab.addProduct(product);
      await window.__lot30.calm();
      lab.setOptions({
        ...lab.options,
        productId: product.id,
        tool: 'deposit',
        before: false,
        view: 'material',
        radius: 0.03,
        pressure: 0.8,
        stencil: null,
        faceGem: null,
        ...extra,
      });
      lab.view('front');
      await window.__lot30.wait(600);
      return product.id;
    },
    { root, catalogId, extra },
  );
  await calm(page);
  return id;
}
const boxOf = (page, uvs, margin = 30) =>
  page.evaluate(
    ({ uvs, margin }) => {
      const points = uvs.map(uv => window.__makeupLab.screenPoint(uv, 'skin')).filter(Boolean);
      return {
        x0: Math.min(...points.map(p => p.x)) - margin,
        x1: Math.max(...points.map(p => p.x)) + margin,
        y0: Math.min(...points.map(p => p.y)) - margin,
        y1: Math.max(...points.map(p => p.y)) + margin,
      };
    },
    { uvs, margin },
  );

try {
  for (const { name, query } of selected) {
    const started = Date.now(),
      result = (report[name] = {});
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      if (process.env.EXAMPLE) {
        // Exemple rejouable de l'Atelier FX (« Éclats de verre ») ouvert par `?example=` : journal complet, strass sur la
        // peau affichée, surimpression et halo actifs, puis éclats ajoutés par la surimpression (avec / sans) par zone,
        // vue de face, sans puis avec l'ambiance Ambre.
        const id = process.env.EXAMPLE;
        const journal = JSON.parse(await readFile(`apps/web-studio/src/assets/style-examples/${id}.look.json`, 'utf8'));
        const { page: examplePage, errors: exampleErrors } = await open(context, `${query}&example=${id}`);
        step(name, `exemple ${id}`);
        result.example = await examplePage.evaluate(
          async ({ strokes, gems }) => {
            const tools = window.__lot30,
              lab = window.__makeupLab;
            for (
              let i = 0;
              i < 1500 && (lab.exportLook().strokes.length !== strokes || lab.exportLook().faceGems?.length !== gems);
              i++
            )
              await tools.wait(40);
            await tools.calm();
            await tools.freeze();
            lab.view('front');
            await tools.calm();
            await tools.render(30);
            const look = lab.exportLook();
            const diagnostics = lab.faceGemDiagnostics();
            const zones = {
              paupiere: { u: 0.355, v: 0.66 },
              sousOeil: { u: 0.345, v: 0.59 },
              pommette: { u: 0.26, v: 0.6 },
              pochoir: { u: 0.205, v: 0.74 },
            };
            // En vue de face une paillette couvre moins d'un pixel : gros plan sur chaque zone du côté droit, paupière
            // mesurée yeux fermés (pose figée par le réalisateur du visage), les autres zones yeux ouverts.
            const closed = lab.faceDirector
              .settle(0, { live: false, intensity: 1, pose: 'closed', holdEyes: false, holdMouth: false })
              .slice();
            // Le reflet mouillé dépend de l'angle : la pommette se mesure aussi caméra tournée de 30° de chaque côté.
            const count = async () => {
              const out = {};
              for (const [key, uv] of Object.entries(zones))
                for (const degrees of key === 'pommette' ? [0, -30, 30] : [0]) {
                  lab.pinFaceMotion(key === 'paupiere' ? closed : lab.faceDirector.rest());
                  lab.view('front');
                  await tools.render(30);
                  tools.orbit(degrees);
                  tools.closeUp(uv, 8);
                  await tools.render(12);
                  const p = lab.screenPoint(uv, 'skin');
                  const name = degrees ? `${key}${degrees}` : key;
                  if (!p) {
                    out[name] = null;
                    continue;
                  }
                  const pair = await tools.overlayPair();
                  const found = await tools.glints(pair, { x0: p.x - 80, x1: p.x + 80, y0: p.y - 80, y1: p.y + 80 });
                  // Éclats (luminance ajoutée > 24) et luminance moyenne ajoutée par la surimpression dans la boîte.
                  const [r, g, b] = found.mean;
                  out[name] = [found.set.size, +(0.2126 * r + 0.7152 * g + 0.0722 * b).toFixed(2)];
                }
              lab.pinFaceMotion(lab.faceDirector.rest());
              return out;
            };
            const neutral = await count();
            const moodUrl =
              performance
                .getEntriesByType('resource')
                .map(entry => entry.name)
                .filter(entry => entry.includes('/src/fx-mood.ts'))
                .pop() ?? '/src/fx-mood.ts';
            const { applyFxMood, FX_MOOD_GLINT } = await import(moodUrl);
            applyFxMood(lab, 1);
            lab.fxOverlay.moodGlint.value.copy(FX_MOOD_GLINT.value);
            const amber = await count();
            applyFxMood(lab, null);
            lab.fxOverlay.moodGlint.value.copy(FX_MOOD_GLINT.value);
            return {
              schemaVersion: look.schemaVersion,
              strokes: look.strokes.length,
              gems: diagnostics.count,
              onShownSkin: diagnostics.onShownSkin,
              overlay: !!lab.fxOverlay?.mesh.visible,
              halo: !!lab.scene.userData.makeupFxHalo,
              glints: { neutral, amber },
            };
          },
          { strokes: journal.strokes.length, gems: journal.faceGems.length },
        );
        console.error(JSON.stringify(result.example));
        assert.deepEqual(exampleErrors, []);
        assert.equal(result.example.schemaVersion, '0.25.0');
        assert.equal(result.example.strokes, journal.strokes.length);
        assert.equal(result.example.gems, journal.faceGems.length);
        assert.ok(result.example.onShownSkin && result.example.overlay && result.example.halo);
        const lit = result.example.glints.neutral;
        for (const key of ['paupiere', 'sousOeil', 'pochoir']) assert.ok(lit[key][0] > 0, `éclats ${key}`);
        assert.ok(Math.max(lit.pommette[1], lit['pommette-30'][1], lit.pommette30[1]) > 0, 'reflet de la pommette');
        throw new Error('mesure EXAMPLE terminée');
      }
      const { page, errors } = await open(context, query);

      step(name, '1. Étude neuve');
      // 1. Étude neuve v0.24 sans FX : ni surimpression ni strass dans la scène.
      const fresh = await exported(page);
      assert.equal(fresh.schemaVersion, '0.24.0');
      await selectProduct(page, 'blush-rose');
      await drag(page, line(0.26, 0.47));
      await drag(page, line(0.27, 0.5));
      await page.evaluate(async () => {
        await window.__makeupLab.load(window.__makeupLab.exportLook());
        await window.__lot30.calm();
      });
      const plain = await exported(page);
      assert.equal(plain.schemaVersion, '0.24.0');
      assert.ok(plain.strokes.length >= 2);
      const plainScene = await page.evaluate(() => {
        const lab = window.__makeupLab,
          names = [];
        lab.scene.traverse(object => names.push(object.name));
        return {
          overlay: !!lab.fxOverlay?.attached,
          fxObjects: names.filter(entry => entry === 'makeup-fx-v1' || entry.startsWith('face-gems')).length,
          makeupFx: !!lab.snapshot.makeupFx,
        };
      });
      assert.deepEqual(plainScene, { overlay: false, fxObjects: 0, makeupFx: false });
      result.plain = { version: plain.schemaVersion, strokes: plain.strokes.length, ...plainScene };
      if (name === selected[0].name) await writeFile(`${output}/look-v024.json`, JSON.stringify(plain));

      step(name, '2. Produits FX');
      // 2. Produits FX : l'étude passe en v0.25 au premier ajout, puis paillettes (joue gauche) et néon UV (joue droite).
      const glitterLines = [0.45, 0.47, 0.49, 0.51, 0.53].map(v => line(0.24, v));
      await selectProduct(page, 'paillettes-galaxie', { radius: 0.045 });
      for (const uvs of glitterLines) await drag(page, uvs);
      const neonLines = [line(0.7, 0.47), line(0.7, 0.49), line(0.7, 0.51)];
      await selectProduct(page, 'eyeliner-neon-uv');
      for (const uvs of neonLines) await drag(page, uvs);
      // Pochoir étoile : un seul tampon immobile au-dessus des paillettes.
      await selectProduct(page, 'highlighter-multichrome-aurore', { stencil: 'star', radius: 0.035 });
      await drag(page, [
        { u: 0.42, v: 0.6 },
        { u: 0.4205, v: 0.6 },
        { u: 0.421, v: 0.6 },
      ]);
      await page.evaluate(async () => {
        await window.__makeupLab.load(window.__makeupLab.exportLook());
        await window.__lot30.calm();
      });
      const fx = await exported(page);
      assert.equal(fx.schemaVersion, '0.25.0');
      assert.deepEqual(fx.paintMapping, { model: 'skin-uv1-repair-v1' }, 'le mapping v0.24 est conservé');
      const stencilStrokes = fx.strokes.filter(stroke => stroke.contact?.stencil?.shape === 'star').length;
      assert.ok(stencilStrokes >= 1, 'geste au pochoir');
      result.fx = {
        version: fx.schemaVersion,
        strokes: fx.strokes.length,
        fxProducts: fx.products.filter(product => product.fx).map(product => product.id),
        stencilStrokes,
        overlay: await page.evaluate(() => !!window.__makeupLab.fxOverlay?.attached),
      };
      assert.ok(result.fx.overlay, 'surimpression FX attachée');

      step(name, '3. Scintillement');
      // 3. Scintillement : deux caméras à 5° d'écart autour du centre des paillettes.
      await page.evaluate(() => window.__lot30.freeze());
      // Les critères historiques des paillettes se mesurent sans halo (makeup-fx-halo-v1, mesuré à part plus bas).
      await page.evaluate(() => {
        window.__makeupLab.fxOverlay.halo.enabled = false;
      });
      const glitterUVs = glitterLines.flat();
      const centre = { u: 0.271, v: 0.49 };
      // En vue de face une paillette de 0,6 mm couvre moins d'un pixel : gros plan sur la joue (≈ 0,04 mm par pixel).
      const worldScale = await page.evaluate(async centre => {
        const lab = window.__makeupLab;
        lab.view('front');
        await window.__lot30.render(30);
        window.__lot30.closeUp(centre, 8);
        await window.__lot30.render(12);
        let skin = null;
        lab.scene.traverse(object => {
          if (!skin && object.isMesh && object.children.some(child => child.name === 'makeup-fx-v1')) skin = object;
        });
        // Unités locales de la peau par mètre (la racine de l'avatar porte l'agrandissement de la tête).
        const scale = object => object.getWorldScale(skin.position.clone()).x;
        return skin ? +(scale(lab.surface.root) / scale(skin)).toFixed(3) : null;
      }, centre);
      result.skinUnitsPerMetre = worldScale;
      const measureSparkle = constants =>
        page.evaluate(
          async ({ glitterUVs, constants, root }) => {
            const tools = window.__lot30,
              lab = window.__makeupLab;
            if (constants) {
              // Balayage diagnostique : mêmes constantes que l'appli (même module servi par Vite), surimpression reconstruite.
              const { MAKEUP_FX_RENDER } = await import(`${root}/packages/paint-engine/src/makeup-fx.ts`);
              Object.assign(MAKEUP_FX_RENDER.glitter, constants);
              lab.fxOverlay.detach();
              await tools.render(12);
            }
            const box = () => {
              const points = glitterUVs.map(uv => lab.screenPoint(uv, 'skin')).filter(Boolean);
              return {
                // Le pinceau (rayon 0,03 UV ≈ 6 mm) déborde largement du tracé en gros plan.
                x0: Math.min(...points.map(p => p.x)) - 160,
                x1: Math.max(...points.map(p => p.x)) + 160,
                y0: Math.min(...points.map(p => p.y)) - 160,
                y1: Math.max(...points.map(p => p.y)) + 160,
              };
            };
            // Chaque tache lumineuse est ramenée à sa paillette : centre de la tache → peau visée → cellule de Voronoï
            // (mêmes hachages que glitter-brdf-v2). On compare ainsi des paillettes, pas des pixels déplacés par la caméra.
            const sizeMm = lab.exportLook().products.find(product => product.fx?.glitter).fx.glitter.sizeMm;
            const cells = 210 / sizeMm;
            const hash = (x, y, seed) => {
              const value = Math.sin(x * (127.1 + seed * 7.13) + y * (311.7 - seed * 3.71)) * 43758.5453;
              return value - Math.floor(value);
            };
            const flakeOf = (px, py) => {
              const ix = Math.floor(px),
                iy = Math.floor(py);
              let best = Infinity,
                id = '';
              for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                  const x = ix + dx,
                    y = iy + dy;
                  const d = (px - x - hash(x, y, 22)) ** 2 + (py - y - hash(x, y, 23)) ** 2;
                  if (d < best) {
                    best = d;
                    id = `${x}:${y}`;
                  }
                }
              return id;
            };
            const flakes = glints => {
              const rect = lab.renderer.domElement.getBoundingClientRect(),
                seen = new Set(),
                ids = new Map();
              for (const key of glints.set.keys()) {
                if (seen.has(key)) continue;
                // Composante 8-connexe de la tache.
                const stack = [key];
                let sx = 0,
                  sy = 0,
                  n = 0,
                  energy = 0;
                seen.add(key);
                while (stack.length) {
                  const [x, y] = stack.pop().split(',').map(Number);
                  sx += x;
                  sy += y;
                  n++;
                  energy += glints.set.get(`${x},${y}`);
                  for (let oy = -1; oy <= 1; oy++)
                    for (let ox = -1; ox <= 1; ox++) {
                      const next = `${x + ox},${y + oy}`;
                      if (glints.set.has(next) && !seen.has(next)) {
                        seen.add(next);
                        stack.push(next);
                      }
                    }
                }
                // Une paillette fait au plus quelques centaines de pixels ; une grande plage vient du duochrome.
                if (n > 600) continue;
                const hit = lab.hit(rect.left + sx / n / glints.scale, rect.top + sy / n / glints.scale);
                const uv = hit ? lab.surface.paintUV(hit) : null;
                if (uv) {
                  const id = flakeOf(uv.u * cells, uv.v * cells);
                  ids.set(id, (ids.get(id) ?? 0) + energy);
                }
              }
              return ids;
            };
            const shot = async () => {
              const pair = await tools.overlayPair();
              const glints = await tools.glints(pair, box());
              return { ...glints, flakes: flakes(glints), pair };
            };
            const a = await shot(),
              again = await shot();
            tools.orbit(5);
            await tools.render(12);
            const b = await shot();
            tools.orbit(-5);
            await tools.render(12);
            const compare = (first, second) => {
              const kept = [...first.flakes.keys()].filter(id => second.flakes.has(id)).length;
              const union = new Set([...first.flakes.keys(), ...second.flakes.keys()]);
              // Variation d'éclat de chaque paillette allumée dans l'une des deux vues : |Ia − Ib| / max(Ia, Ib).
              let variation = 0;
              for (const id of union) {
                const a = first.flakes.get(id) ?? 0,
                  b = second.flakes.get(id) ?? 0;
                variation += Math.abs(a - b) / Math.max(a, b);
              }
              return {
                litFlakes: [first.flakes.size, second.flakes.size],
                glintPixels: [first.set.size, second.set.size],
                kept,
                changed: +(1 - kept / Math.max(union.size, 1)).toFixed(4),
                brightnessChange: +(variation / Math.max(union.size, 1)).toFixed(4),
              };
            };
            return {
              control: compare(a, again),
              fiveDegrees: compare(a, b),
              meanAdded: a.mean,
              pixels: a.pixels,
              images: [a.pair.withFx, b.pair.withFx, a.pair.withoutFx],
            };
          },
          { glitterUVs, constants, root },
        );
      if (process.env.GLITTER_SWEEP) {
        // Diagnostic seulement : GLITTER_SWEEP=current mesure les constantes servies ; une liste JSON les remplace dans
        // le module, mais Three peut réutiliser le pipeline déjà compilé (constantes hors de sa clé de cache) : préférer
        // modifier makeup-fx.ts entre deux lancements.
        const sweep = [];
        const list = process.env.GLITTER_SWEEP === 'current' ? [null] : JSON.parse(process.env.GLITTER_SWEEP);
        for (const constants of list) {
          const measured = await measureSparkle(constants);
          for (const [i, png] of measured.images.entries())
            await writeFile(`${output}/balayage-${sweep.length}-${i}.png`, Buffer.from(png.split(',')[1], 'base64'));
          delete measured.images;
          sweep.push({ constants, ...measured.fiveDegrees, control: measured.control.changed });
          console.error(JSON.stringify(sweep.at(-1)));
        }
        result.sweep = sweep;
        throw new Error('balayage GLITTER_SWEEP terminé');
      }
      // glitter-brdf-v2 garde ses critères historiques ; glitter-brdf-v3 (modèle par défaut depuis le 10 décembre) est
      // mesuré ensuite sur la même caméra, puis les deux sont comparés en vue de face.
      const glitterModel = model =>
        page.evaluate(async model => {
          window.__makeupLab.fxOverlay.setGlitterModel(model);
          await window.__lot30.render(12);
        }, model);
      await glitterModel('glitter-brdf-v2');
      const sparkle = await measureSparkle(null);
      await glitterModel('glitter-brdf-v3');
      const sparkleV3 = await measureSparkle(null);
      for (const [i, png] of sparkleV3.images.entries())
        await writeFile(
          `${output}/${name}-paillettes-v3-${['0deg', '5deg', 'sans'][i]}.png`,
          Buffer.from(png.split(',')[1], 'base64'),
        );
      delete sparkleV3.images;
      await page.evaluate(async () => {
        window.__makeupLab.controls.minDistance = 14;
        window.__makeupLab.view('front');
        await window.__lot30.render(30);
      });
      // Vue de face (cadrage de la vidéo de référence) : pixels de reflet ajoutés par la surimpression, par modèle.
      const frontBox = await boxOf(page, glitterUVs, 40);
      const front = {};
      // GLITTER_LIGHTINGS=ringlight,softbox,… : même mesure sous plusieurs ambiances (défaut : l'ambiance ouverte).
      const lightings = process.env.GLITTER_LIGHTINGS?.split(',') ?? [null];
      for (const lighting of lightings)
        for (const model of ['glitter-brdf-v2', 'glitter-brdf-v3']) {
          if (lighting)
            await page.evaluate(async lighting => {
              const lab = window.__makeupLab,
                tools = window.__lot30;
              if (lab.options.lighting === lighting) return;
              lab.setOptions({ ...lab.options, lighting });
              await tools.render(2);
              await tools.calm();
              await tools.render(16);
            }, lighting);
          await glitterModel(model);
          front[lighting ? `${lighting}/${model}` : model] = await page.evaluate(
            async ({ frontBox }) => {
              const tools = window.__lot30;
              const pair = await tools.overlayPair();
              const strong = await tools.glints(pair, frontBox),
                faint = await tools.glints(pair, frontBox, 8);
              const values = [...strong.set.values()];
              return {
                pixels: strong.pixels,
                glintPixels: strong.set.size,
                faintPixels: faint.set.size,
                glintShare: +(strong.set.size / Math.max(strong.pixels, 1)).toFixed(4),
                meanAdded: strong.mean,
                peakAdded: values.length ? +Math.max(...values).toFixed(1) : 0,
              };
            },
            { frontBox },
          );
        }
      await glitterModel('glitter-brdf-v3');
      result.sparkleV3 = sparkleV3;
      result.front = front;
      // makeup-fx-halo-v1 : lumière ajoutée par le halo (avec / sans), sur toute l'image, en vue de face puis de profil.
      // Énergie des éclats = luminance ajoutée par la surimpression sans halo ; énergie du halo = ajout du halo seul.
      // De profil, la joue pailletée tournée vers l'arrière ne doit pas rayonner à travers la tête.
      const haloMeasure = (view, orbit = 0) =>
        page.evaluate(
          async ({ view, orbit, reach, frames }) => {
            const tools = window.__lot30,
              lab = window.__makeupLab;
            if (view) {
              lab.view(view);
              await tools.calm();
              await tools.render(30);
            }
            if (orbit) tools.orbit(orbit);
            const halo = lab.fxOverlay.halo;
            halo.enabled = false;
            await tools.render(12);
            const pair = await tools.overlayPair();
            halo.enabled = true;
            await tools.render(frames);
            const glowing = lab.screenshot();
            halo.enabled = false;
            await tools.render(12);
            // Témoin : la même vue sans halo, capturée de nouveau (bruit d'une capture à l'autre).
            const again = lab.screenshot();
            if (orbit) tools.orbit(-orbit);
            await tools.render(12);
            const [a, b, c, d] = await Promise.all([glowing, pair.withFx, pair.withoutFx, again].map(tools.pixels));
            const lum = (data, i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
            const width = a.width,
              count = a.data.length / 4;
            const glint = new Uint8Array(count);
            let glintEnergy = 0,
              haloEnergy = 0,
              haloPixels = 0,
              strongHalo = 0,
              peak = 0,
              lowest = 0,
              glintPixels = 0;
            const added = new Float32Array(count);
            for (let p = 0; p < count; p++) {
              const i = p * 4,
                fx = lum(b.data, i) - lum(c.data, i);
              if (fx > 0) glintEnergy += fx;
              if (fx > 8) {
                glint[p] = 1;
                glintPixels++;
              }
              const h = (added[p] = lum(a.data, i) - lum(b.data, i));
              haloEnergy += h;
              if (h > 2) haloPixels++;
              if (h > 8) strongHalo++;
              peak = Math.max(peak, h);
              lowest = Math.min(lowest, h);
            }
            // Distance (pixels, 8-connexe) au plus proche éclat, bornée : halo au-delà de `reach` = fuite.
            const distance = new Uint16Array(count).fill(65535);
            let frontier = [];
            for (let p = 0; p < count; p++)
              if (glint[p]) {
                distance[p] = 0;
                frontier.push(p);
              }
            for (let d = 1; d <= reach && frontier.length; d++) {
              const next = [];
              for (const p of frontier) {
                const x = p % width,
                  y = (p - x) / width;
                for (let oy = -1; oy <= 1; oy++)
                  for (let ox = -1; ox <= 1; ox++) {
                    const nx = x + ox,
                      ny = y + oy;
                    if (nx < 0 || ny < 0 || nx >= width || ny >= count / width) continue;
                    const q = ny * width + nx;
                    if (distance[q] > d) {
                      distance[q] = d;
                      next.push(q);
                    }
                  }
              }
              frontier = next;
            }
            let beyond = 0,
              beyondPeak = 0,
              dimmed = 0,
              dimmedFar = 0,
              noise = 0;
            for (let p = 0; p < count; p++) {
              if (Math.abs(lum(d.data, p * 4) - lum(b.data, p * 4)) > 2) noise++;
              if (distance[p] > reach && added[p] > 2) {
                beyond++;
                beyondPeak = Math.max(beyondPeak, added[p]);
              }
              if (added[p] < -2) {
                dimmed++;
                if (distance[p] > reach) dimmedFar++;
              }
            }
            return {
              view: `${view ?? 'courante'}${orbit ? `${orbit > 0 ? '+' : ''}${orbit}°` : ''}`,
              scale: +(a.width / lab.renderer.domElement.getBoundingClientRect().width).toFixed(2),
              glintPixels,
              glintEnergy: Math.round(glintEnergy),
              haloEnergy: Math.round(haloEnergy),
              haloRatio: +(haloEnergy / Math.max(glintEnergy, 1)).toFixed(3),
              haloPixels,
              strongHalo,
              peakAdded: +peak.toFixed(1),
              lowestAdded: +lowest.toFixed(1),
              beyond,
              beyondPeak: +beyondPeak.toFixed(1),
              dimmed,
              dimmedFar,
              noise,
            };
          },
          {
            view,
            orbit,
            reach: 160,
            frames: Number(process.env.HALO_FRAMES ?? 12),
          },
        );
      if (process.env.MOOD) {
        // fx-mood-v1 : vue de face, halo actif. Couleur moyenne du décor (coins), du centre de l'image et de la lumière
        // ajoutée par les éclats (avec / sans surimpression), puis retour sans ambiance comparé au pixel près.
        result.mood = await page.evaluate(async debug => {
          const tools = window.__lot30,
            lab = window.__makeupLab;
          // Même instance que l'application : après une modification, Vite sert le module avec un suffixe `?t=`.
          const moodUrl =
            performance
              .getEntriesByType('resource')
              .map(entry => entry.name)
              .filter(name => name.includes('/src/fx-mood.ts'))
              .pop() ?? '/src/fx-mood.ts';
          const { applyFxMood: apply, fxMoodAt, FX_MOOD, FX_MOOD_GLINT } = await import(moodUrl);
          // Après un rechargement à chaud, la surimpression garde sa propre copie de la teinte : on la lui recopie.
          const sameModule = lab.fxOverlay.moodGlint === FX_MOOD_GLINT;
          const applyFxMood = (target, t) => {
            apply(target, t);
            lab.fxOverlay.moodGlint.value.copy(FX_MOOD_GLINT.value);
          };
          lab.fxOverlay.halo.enabled = true;
          lab.view('front');
          await tools.calm();
          await tools.render(30);
          const capture = async () => {
            await tools.render(12);
            return tools.pixels(lab.screenshot());
          };
          const mean = (image, x0, y0, size) => {
            const sum = [0, 0, 0];
            for (let y = y0; y < y0 + size; y++)
              for (let x = x0; x < x0 + size; x++)
                for (let c = 0; c < 3; c++) sum[c] += image.data[(y * image.width + x) * 4 + c];
            return sum.map(v => Math.round(v / (size * size)));
          };
          const describe = async () => {
            const image = await capture(),
              w = image.width,
              h = image.data.length / 4 / w,
              size = 24;
            const corners = [
              mean(image, 0, 0, size),
              mean(image, w - size, 0, size),
              mean(image, 0, h - size, size),
              mean(image, w - size, h - size, size),
            ];
            const pair = await tools.overlayPair();
            const [a, b] = await Promise.all([pair.withFx, pair.withoutFx].map(tools.pixels));
            const added = [0, 0, 0];
            let glints = 0;
            for (let i = 0; i < a.data.length; i += 4) {
              const d = [0, 1, 2].map(c => a.data[i + c] - b.data[i + c]);
              if (0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2] <= 8) continue;
              glints++;
              for (let c = 0; c < 3; c++) added[c] += d[c];
            }
            return {
              image,
              background: [0, 1, 2].map(c => Math.round(corners.reduce((s, v) => s + v[c], 0) / 4)),
              centre: mean(image, (w >> 1) - 20, Math.round(h * 0.45) - 20, 40),
              glints,
              glintRG: +(added[0] / Math.max(added[1], 1)).toFixed(3),
              glintBG: +(added[2] / Math.max(added[1], 1)).toFixed(3),
            };
          };
          const { image: base, ...off } = await describe();
          const moods = { sans: off };
          for (const t of [0, 0.5, 1]) {
            applyFxMood(lab, t);
            const { image: _image, ...entry } = await describe();
            moods[`${fxMoodAt(t).label}`] = { t, ...entry };
            if (debug) {
              const scene = lab.lighting.scene,
                texture = lab.fxMoodBackdrop?.texture;
              const row = texture.image.getContext('2d').getImageData(0, 256, 1024, 1).data,
                canvas = [0, 0, 0];
              for (let i = 0; i < row.length; i += 4) for (let c = 0; c < 3; c++) canvas[c] += row[i + c] / 1024;
              lab.fxOverlay.halo.enabled = false;
              const { background: withoutHalo } = await describe();
              lab.fxOverlay.halo.enabled = true;
              moods[`${fxMoodAt(t).label}`].debug = {
                lighting: lab.options.lighting,
                sameTexture: scene.background === texture,
                backgroundNode: !!scene.backgroundNode,
                blurriness: scene.backgroundBlurriness,
                canvas: canvas.map(Math.round),
                glint: FX_MOOD_GLINT.value.toArray().map(v => +v.toFixed(3)),
                withoutHalo,
              };
            }
          }
          // Coût d'un déplacement du curseur : décor redessiné et teintes posées (hors rendu).
          const times = [];
          for (let i = 0; i < 10; i++) {
            const start = performance.now();
            applyFxMood(lab, i / 9);
            times.push(performance.now() - start);
          }
          applyFxMood(lab, null);
          const back = await capture();
          let changed = 0,
            maxDiff = 0;
          for (let i = 0; i < back.data.length; i += 4) {
            let diff = 0;
            for (let c = 0; c < 3; c++) diff = Math.max(diff, Math.abs(back.data[i + c] - base.data[i + c]));
            if (diff) changed++;
            maxDiff = Math.max(maxDiff, diff);
          }
          lab.fxOverlay.halo.enabled = false;
          return {
            moodUrl: moodUrl.replace(location.origin, ''),
            sameModule,
            blur: FX_MOOD.blur,
            moods,
            sliderMs: +times.sort((a, b) => a - b)[5].toFixed(2),
            restored: { changed, maxDiff },
          };
        }, !!process.env.MOOD_DEBUG);
        console.error(JSON.stringify({ mood: result.mood }));
        const { moods, restored } = result.mood;
        assert.equal(restored.changed, 0, `retour sans ambiance : ${restored.changed} px changés`);
        assert.ok(moods.Argent.background[2] > moods.Argent.background[0], 'décor argent froid');
        assert.ok(moods.Ambre.background[0] > moods.Ambre.background[2], 'décor ambre chaud');
        if (moods.sans.glints >= 20) {
          assert.ok(moods.Rose.glintRG > moods.Argent.glintRG, 'éclats roses plus rouges que les argentés');
          assert.ok(moods.Ambre.glintBG < moods.Argent.glintBG, 'éclats ambrés moins bleus que les argentés');
        }
        throw new Error('mesure MOOD terminée');
      }
      const haloViews = {};
      // HALO_SWEEP='[{"threshold":0.2,"strength":2},…]' : vue de face seulement, une mesure par réglage et ambiance.
      const haloSweep = process.env.HALO_SWEEP ? JSON.parse(process.env.HALO_SWEEP) : [null];
      for (const lighting of lightings) {
        if (lighting)
          await page.evaluate(async lighting => {
            const lab = window.__makeupLab,
              tools = window.__lot30;
            if (lab.options.lighting === lighting) return;
            lab.setOptions({ ...lab.options, lighting });
            await tools.render(2);
            await tools.calm();
            await tools.render(16);
          }, lighting);
        for (const setting of haloSweep) {
          if (setting)
            await page.evaluate(setting => {
              const halo = window.__makeupLab.fxOverlay.halo;
              halo.threshold.value = setting.threshold;
              halo.strength.value = setting.strength;
            }, setting);
          // De face, de trois quarts (le nez masque une partie de la joue opposée) et de profil.
          const views = setting ? [['front']] : [['front'], ['front', 40], ['front', -40], ['left'], ['right']];
          for (const [view, orbit] of views) {
            const measured = await haloMeasure(view, orbit);
            haloViews[
              `${lighting ?? 'courante'}/${measured.view}${setting ? `/${setting.threshold}x${setting.strength}` : ''}`
            ] = measured;
          }
        }
      }
      await page.evaluate(async () => {
        window.__makeupLab.view('front');
        await window.__lot30.calm();
        await window.__lot30.render(30);
      });
      result.halo = haloViews;
      console.error(JSON.stringify({ halo: haloViews }));
      // Le halo reste près des éclats visibles (rien au-delà de 160 px), la vue sans halo se reproduit au pixel près, et
      // de face il existe dès qu'il y a des éclats (WebGL2 en Ring light : 40 px pour 90 px d'éclats). Quelques pixels sombres peuvent perdre de la luminance : le pied du tone mapping
      // Neutral retranche le canal le plus faible, qu'un halo violet relève (rapport du 10 décembre).
      for (const [key, entry] of Object.entries(haloViews)) {
        assert.equal(entry.beyond, 0, `${key} : halo loin des éclats`);
        assert.equal(entry.noise, 0, `${key} : capture sans halo reproductible`);
        if (entry.view === 'front' && entry.glintPixels >= 20)
          assert.ok(entry.haloPixels > 0, `${key} : halo ${entry.haloPixels} px`);
      }
      if (process.env.HALO) {
        // Coût par image (vue de face, images présentées puis attendues sur la file GPU), séries alternées.
        result.haloTiming = await page.evaluate(async () => {
          const tools = window.__lot30,
            halo = window.__makeupLab.fxOverlay.halo,
            times = { sans: [], avec: [] };
          for (let round = 0; round < 6; round++)
            for (const key of round % 2 ? ['avec', 'sans'] : ['sans', 'avec']) {
              halo.enabled = key === 'avec';
              await tools.render(6);
              const start = performance.now();
              await tools.render(30);
              times[key].push((performance.now() - start) / 30);
            }
          halo.enabled = false;
          const median = list => +list.sort((a, b) => a - b)[list.length >> 1].toFixed(2);
          return { sans: median(times.sans), avec: median(times.avec) };
        });
        console.error(JSON.stringify({ haloTiming: result.haloTiming }));
        throw new Error('mesure HALO terminée');
      }
      if (process.env.GLOSS) {
        // duochrome-gloss-v1 : glass irisé sur la joue droite, reflet ajouté (avec / sans) en vue de face.
        const glassLines = [0.53, 0.55, 0.57].map(v => line(0.7, v));
        await selectProduct(page, 'highlighter-glass-irise', { radius: 0.04 });
        for (const uvs of glassLines) await drag(page, uvs);
        await page.evaluate(async () => {
          window.__makeupLab.view('front');
          await window.__lot30.calm();
          await window.__lot30.render(30);
        });
        const glassBox = await boxOf(page, glassLines.flat(), 30);
        const glossMeasure = (enabled, orbit = 0) =>
          page.evaluate(
            async ({ glassBox, enabled, orbit }) => {
              const tools = window.__lot30,
                lab = window.__makeupLab;
              lab.fxOverlay.setDuochromeGloss(enabled);
              if (orbit) tools.orbit(orbit);
              await tools.render(12);
              const pair = await tools.overlayPair();
              const strong = await tools.glints(pair, glassBox),
                faint = await tools.glints(pair, glassBox, 8);
              if (orbit) {
                tools.orbit(-orbit);
                await tools.render(12);
              }
              const values = [...strong.set.values()];
              return {
                pixels: strong.pixels,
                strong: strong.set.size,
                faint: faint.set.size,
                meanAdded: strong.mean,
                peakAdded: values.length ? +Math.max(...values).toFixed(1) : 0,
                keys: [...strong.set.keys()],
              };
            },
            { glassBox, enabled, orbit },
          );
        const gloss = {};
        for (const lighting of lightings) {
          if (lighting)
            await page.evaluate(async lighting => {
              const lab = window.__makeupLab,
                tools = window.__lot30;
              if (lab.options.lighting === lighting) return;
              lab.setOptions({ ...lab.options, lighting });
              await tools.render(2);
              await tools.calm();
              await tools.render(16);
            }, lighting);
          const off = await glossMeasure(false),
            on = await glossMeasure(true),
            turned = await glossMeasure(true, 10);
          const a = new Set(on.keys),
            b = new Set(turned.keys);
          const union = new Set([...a, ...b]);
          const moved = union.size ? [...union].filter(key => a.has(key) !== b.has(key)).length / union.size : 0;
          for (const entry of [off, on, turned]) delete entry.keys;
          gloss[lighting ?? 'courante'] = { off, on, turned10: turned, movedAt10: +moved.toFixed(3) };
        }
        result.gloss = gloss;
        console.error(JSON.stringify({ gloss }));
        throw new Error('mesure GLOSS terminée');
      }
      console.error(
        JSON.stringify({ v2: sparkle.fiveDegrees, v3: sparkleV3.fiveDegrees, v3control: sparkleV3.control, front }),
      );
      for (const [i, png] of sparkle.images.entries())
        await writeFile(
          `${output}/${name}-paillettes-${i ? '5deg' : '0deg'}.png`,
          Buffer.from(png.split(',')[1], 'base64'),
        );
      delete sparkle.images;
      // Les deux vues montrent des reflets ; une caméra identique les reproduit exactement ; à 5° l'éclat moyen de
      // chaque paillette allumée varie d'au moins moitié (apparition, extinction ou forte variation).
      assert.ok(
        sparkle.fiveDegrees.litFlakes[0] >= 1 &&
          sparkle.fiveDegrees.litFlakes[1] >= 1 &&
          sparkle.fiveDegrees.litFlakes[0] + sparkle.fiveDegrees.litFlakes[1] >= 4,
        `paillettes allumées : ${sparkle.fiveDegrees.litFlakes}`,
      );
      assert.equal(sparkle.control.changed, 0, 'même caméra : mêmes paillettes');
      assert.equal(sparkle.control.brightnessChange, 0, 'même caméra : même éclat');
      assert.ok(
        sparkle.fiveDegrees.brightnessChange >= 0.5,
        `scintillement à 5° : ${sparkle.fiveDegrees.brightnessChange}`,
      );
      result.sparkle = sparkle;
      // GLITTER_ONLY=1 : s'arrêter après la mesure des paillettes (comparaison v2 / v3).
      if (process.env.GLITTER_ONLY) throw new Error('mesure GLITTER_ONLY terminée');

      step(name, '4. Club UV');
      // 4. Club UV : la lueur du néon n'apparaît que sous l'ambiance ultraviolette.
      const neonBox = await boxOf(page, neonLines.flat(), 4);
      const glow = await page.evaluate(
        async ({ neonBox }) => {
          const tools = window.__lot30,
            lab = window.__makeupLab;
          const measure = async lighting => {
            lab.setOptions({ ...lab.options, lighting });
            // La boucle est arrêtée : une image lance la préparation des shaders, puis on attend qu'elle se termine.
            await tools.render(2);
            await tools.calm();
            await tools.render(16);
            const pair = await tools.overlayPair();
            const { mean, pixels } = await tools.glints(pair, neonBox);
            return {
              lighting: lab.options.lighting,
              mean,
              pixels,
              image: pair.withFx,
              bare: pair.withoutFx,
              box: neonBox,
            };
          };
          const ring = await measure('ringlight'),
            uv = await measure('clubuv');
          await measure('ringlight');
          return { ring, uv };
        },
        { neonBox },
      );
      await writeFile(`${output}/${name}-clubuv.png`, Buffer.from(glow.uv.image.split(',')[1], 'base64'));
      await writeFile(`${output}/${name}-clubuv-sans-fx.png`, Buffer.from(glow.uv.bare.split(',')[1], 'base64'));
      result.neonBox = glow.uv.box;
      delete glow.uv.bare;
      delete glow.ring.bare;
      delete glow.ring.image;
      delete glow.uv.image;
      assert.equal(glow.uv.lighting, 'clubuv');
      const lum = mean => 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
      result.clubUV = {
        ringlightAdded: glow.ring.mean,
        clubUVAdded: glow.uv.mean,
        ringlightLuminance: +lum(glow.ring.mean).toFixed(3),
        clubUVLuminance: +lum(glow.uv.mean).toFixed(3),
      };
      assert.ok(Math.abs(result.clubUV.ringlightLuminance) < 0.5, 'aucune lueur hors Club UV');
      assert.ok(result.clubUV.clubUVLuminance > 8, `lueur Club UV : ${result.clubUV.clubUVLuminance}`);

      step(name, '5. Strass');
      // 5. Strass : un clic souris, trois poses par l'API, une paire en miroir ; suivi sous expression et morphologie.
      await page.evaluate(async () => {
        const lab = window.__makeupLab;
        lab.renderer.setAnimationLoop(time => lab.frame(time));
        lab.view('front');
        await window.__lot30.wait(600);
      });
      await calm(page);
      const before = await page.evaluate(() => window.__makeupLab.screenshot());
      const click = await page.evaluate(() => {
        const lab = window.__makeupLab;
        lab.setOptions({
          ...lab.options,
          tool: 'orbit',
          faceGem: { kind: 'crystal', size: 'M' },
          brushSymmetry: false,
        });
        return lab.screenPoint({ u: 0.33, v: 0.58 }, 'skin');
      });
      await page.waitForTimeout(300);
      await page.mouse.click(click.x, click.y);
      await calm(page);
      const placed = await page.evaluate(() => {
        const lab = window.__makeupLab,
          refusals = [];
        for (const [kind, size, uv] of [
          ['pearl', 'S', { u: 0.67, v: 0.58 }],
          ['star', 'L', { u: 0.36, v: 0.63 }],
          ['heart', 'M', { u: 0.64, v: 0.63 }],
        ])
          refusals.push(lab.placeFaceGem(uv, { kind, size }));
        lab.setOptions({ ...lab.options, brushSymmetry: true });
        refusals.push(lab.placeFaceGem({ u: 0.3, v: 0.44 }, { kind: 'crystal', size: 'S' }));
        lab.setOptions({ ...lab.options, brushSymmetry: false, faceGem: null });
        return { refusals, gems: lab.exportLook().faceGems };
      });
      assert.deepEqual(placed.refusals, [null, null, null, null]);
      assert.equal(placed.gems.length, 6, 'clic + 3 poses + paire miroir');
      assert.equal(placed.gems[4].group, placed.gems[5].group, 'la paire miroir partage son groupe');
      await page.waitForTimeout(800);
      await calm(page);
      const tracking = await page.evaluate(
        async ({ root, allFaces }) => {
          const domain = await import(`${root}/packages/domain/src/face-profile.ts`),
            lab = window.__makeupLab,
            tools = window.__lot30;
          const sample = () => {
            const d = lab.faceGemDiagnostics();
            return {
              count: d.count,
              onShownSkin: d.onShownSkin,
              unresolved: d.unresolved,
              maxGapMm: +(Math.max(...d.gaps) * 1000).toFixed(4),
            };
          };
          const rest = sample();
          // Expression : sourire et ouverture de la bouche (poids réels du rig de visage).
          const weights = lab.faceDirector.rest().slice();
          for (let i = 0; i < weights.length; i++) weights[i] = 0.25 + (0.5 * ((i * 7) % 5)) / 4;
          lab.pinFaceMotion(weights);
          await tools.wait(400);
          const expression = sample();
          // Clignement complet des deux yeux (canaux 1 et 3 de face-motion-v1).
          const blink = lab.faceDirector.rest().slice();
          blink[1] = blink[3] = 1;
          lab.pinFaceMotion(blink);
          await tools.wait(400);
          const blinkPose = sample();
          lab.pinFaceMotion(lab.faceDirector.rest());
          // Morphologie : pommettes et largeur de tête.
          const profile = domain.completeFaceProfile(lab.snapshot.faceProfile);
          lab.setFaceProfile({
            ...profile,
            parameters: { ...profile.parameters, cheekboneHeight: 0.8, cheekVolume: 0.6, headWidth: 0.5 },
          });
          await tools.wait(800);
          await tools.calm();
          const shape = sample();
          lab.undoFace();
          await tools.wait(600);
          await tools.calm();
          const faces = {};
          if (allFaces) {
            // Les neuf visages : chaque gemme se résout sur la peau de l'avatar ouvert, aux mêmes coordonnées de peinture.
            for (const id of ['vivian', 'aoi', 'lani', 'zuri', 'aera', 'asha', 'ada', 'tuya', 'makeup-neutral']) {
              const refusal = await lab.switchAvatar('metahuman', id);
              if (refusal) throw new Error(`${id} : ${refusal}`);
              await tools.calm();
              lab.pinFaceMotion(blink);
              await tools.wait(300);
              faces[id] = sample();
              lab.pinFaceMotion(lab.faceDirector.rest());
            }
          }
          return { rest, expression, blink: blinkPose, shape, ...faces };
        },
        { root, allFaces: name === 'gpu' },
      );
      for (const step of Object.values(tracking)) {
        assert.equal(step.count, 6);
        assert.equal(step.unresolved, 0);
        assert.equal(step.onShownSkin, true, 'gemmes résolues sur la peau affichée');
        assert.ok(step.maxGapMm < 0.3, `écart strass ${step.maxGapMm} mm`);
      }
      const after = await page.evaluate(() => window.__makeupLab.screenshot());
      const visible = await page.evaluate(
        async ({ before, after, click }) => {
          const tools = window.__lot30;
          const a = await tools.pixels(before),
            b = await tools.pixels(after);
          const scale = a.width / window.__makeupLab.renderer.domElement.getBoundingClientRect().width;
          let changed = 0;
          const rect = window.__makeupLab.renderer.domElement.getBoundingClientRect(),
            cx = click.x - rect.left,
            cy = click.y - rect.top;
          for (let y = Math.round((cy - 12) * scale); y < (cy + 12) * scale; y++)
            for (let x = Math.round((cx - 12) * scale); x < (cx + 12) * scale; x++) {
              const i = (y * a.width + x) * 4;
              if (Math.max(...[0, 1, 2].map(k => Math.abs(a.data[i + k] - b.data[i + k]))) > 8) changed++;
            }
          return changed;
        },
        { before, after, click },
      );
      await writeFile(`${output}/${name}-strass.png`, Buffer.from(after.split(',')[1], 'base64'));
      await writeFile(`${output}/${name}-avant-strass.png`, Buffer.from(before.split(',')[1], 'base64'));
      result.gemMeshes = await page.evaluate(() => {
        const lab = window.__makeupLab,
          list = [];
        lab.scene.traverse(object => {
          if (!object.name.startsWith('face-gems')) return;
          const matrix = new object.matrixWorld.constructor();
          object.getMatrixAt(0, matrix);
          const world = matrix.premultiply(object.matrixWorld);
          const position = new object.position.constructor().setFromMatrixPosition(world);
          const scale = new object.position.constructor().setFromMatrixScale(world);
          list.push({
            name: object.name,
            count: object.count,
            visible: object.visible,
            parentVisible: object.parent?.visible,
            position: position.toArray().map(v => +v.toFixed(4)),
            scale: scale.toArray().map(v => +v.toFixed(5)),
            screen: position
              .clone()
              .project(lab.camera)
              .toArray()
              .map(v => +v.toFixed(3)),
            radius:
              object.geometry.boundingSphere?.radius ??
              object.geometry.computeBoundingSphere() ??
              object.geometry.boundingSphere.radius,
          });
        });
        return list;
      });
      console.error(JSON.stringify(result.gemMeshes));
      assert.ok(visible > 20, `strass visible à l'écran (${visible} pixels)`);

      step(name, '6. Annuler');
      // 6. Annuler retire la paire miroir d'un coup, rétablir la rend ; le rejeu du journal garde les strass.
      const history = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          tools = window.__lot30;
        const count = () => lab.exportLook().faceGems.length;
        await lab.undo();
        await tools.wait(300);
        await tools.calm();
        const undone = count();
        await lab.redo();
        await tools.wait(300);
        await tools.calm();
        const redone = count();
        await lab.load(lab.exportLook());
        await tools.calm();
        await tools.wait(400);
        return { undone, redone, reloaded: count(), diagnostics: lab.faceGemDiagnostics().count };
      });
      assert.deepEqual(history, { undone: 4, redone: 6, reloaded: 6, diagnostics: 6 });
      result.gems = {
        placed: placed.gems.map(gem => `${gem.kind}-${gem.size}`),
        visiblePixels: visible,
        tracking,
        history,
      };
      result.errors = errors;
      assert.deepEqual(errors, []);
      result.seconds = Math.round((Date.now() - started) / 1000);
    } catch (error) {
      failed = true;
      result.error = String(error?.stack ?? error).slice(0, 1200);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

// 7. Bundles figés : le journal v0.24 sans FX, rendu par main et par ce lot sur les trois moteurs.
if (!failed && process.env.REFERENCE_URL && process.env.VARIANT_URL) {
  report.pixels = {};
  for (const { name, query } of selected) {
    const suffix = query ? `?${query.slice(1)}` : '';
    const out = `${output}/pixels-${name}`;
    const text = execFileSync(
      'node',
      [
        'scripts/perf-made-up-pixels.mjs',
        `reference=${process.env.REFERENCE_URL}${suffix}`,
        `lot30=${process.env.VARIANT_URL}${suffix}`,
      ],
      { env: { ...process.env, OUT: out, LOOK_FILE: `${output}/look-v024.json` }, encoding: 'utf8', timeout: 900_000 },
    );
    const ecarts = JSON.parse(text.slice(text.indexOf('{')));
    report.pixels[name] = {
      floor: ecarts['reference-bis'],
      lot30: ecarts.lot30,
    };
    for (const view of ['front', 'eyes'])
      if (ecarts.lot30[view].max !== 0 || ecarts['reference-bis'][view].max !== 0) failed = true;
  }
}
report.passed = !failed;
await writeFile(`${output}/report.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
process.exit(failed ? 1 : 0);
