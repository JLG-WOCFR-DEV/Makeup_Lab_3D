// OP-13 · des éclats cohérents : mêmes looks pailletés, mêmes angles, même lumière et même résolution sur les deux moteurs
// de peinture. Chrome sans fenêtre ; aucune image n'est écrite, seulement des nombres.
// FACE=makeup-neutral PROOF_PROFILE=gpu|cpu node scripts/op13-glints-drive.mjs   → output/op13/<visage>-<moteur>.json
// node scripts/op13-glints-drive.mjs compare                                     → tableau compute / CPU et critères
// LOOKS=id,id  ZONES=paupiere (ZONES=- : aucune)  CHECKS=0 (sans occlusion ni ambiance)  HALO_DEPTH=uv (contrôle négatif)  PROOF_URL (serveur Vite via Portly).
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const OUT = process.env.PROOF_OUT ?? 'output/op13',
  /** Cible proposée (OP-13) : écart relatif au plus de 10 % là où le compute donne au moins 100 éclats. */
  TARGET = 0.1,
  ENOUGH = 100;

if (process.argv[2] === 'compare') {
  const reports = {};
  for (const file of await readdir(OUT)) {
    const match = /^(.+)-(gpu|cpu)\.json$/.exec(file);
    if (match) (reports[match[1]] ??= {})[match[2]] = JSON.parse(await readFile(`${OUT}/${file}`));
  }
  let judged = 0,
    failed = 0;
  console.log('visage | look | zone | compute px·lum·stab | CPU px·lum·stab | écart px | écart lum | verdict');
  for (const [face, { gpu, cpu }] of Object.entries(reports)) {
    if (!gpu || !cpu) continue;
    for (const [look, zones] of Object.entries(gpu.looks))
      for (const [zone, a] of Object.entries(zones)) {
        const b = cpu.looks[look]?.[zone];
        if (!a || !b) continue;
        const relative = (x, y) => (y - x) / x,
          count = relative(a.pixels, b.pixels),
          light = relative(a.added, b.added),
          large = a.pixels >= ENOUGH,
          ok = Math.abs(count) <= TARGET && Math.abs(light) <= TARGET;
        if (large) {
          judged++;
          if (!ok) failed++;
        }
        const show = z => `${z.pixels}·${z.added}·${z.stability}`,
          percent = value => (Number.isFinite(value) ? `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)} %` : '—');
        console.log(
          [
            face,
            look,
            zone,
            show(a),
            show(b),
            large ? percent(count) : `${b.pixels - a.pixels} px`,
            large ? percent(light) : (b.added - a.added).toFixed(3),
            large ? (ok ? 'ok' : 'ÉCHEC') : 'petit motif',
          ].join(' | '),
        );
      }
  }
  console.log(`${judged} zones jugées, ${failed} hors cible`);
  process.exit(failed ? 1 : 0);
}

const { chromium } = createRequire(import.meta.url)(
    process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
  ),
  url = process.env.PROOF_URL ?? 'http://localhost:5194/',
  face = process.env.FACE ?? 'makeup-neutral',
  profile = process.env.PROOF_PROFILE ?? 'gpu',
  looks = (process.env.LOOKS ?? 'eclats-de-verre,euphoria-glitter-tears').split(','),
  only = process.env.ZONES?.split(',') ?? null,
  checks = process.env.CHECKS !== '0';
assert.ok(['gpu', 'cpu'].includes(profile), `moteur inconnu : ${profile}`);
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = { face, profile, looks: {}, checks: {}, errors: [] };
try {
  for (const look of looks) {
    const journal = JSON.parse(await readFile(`apps/web-studio/src/assets/style-examples/${look}.look.json`, 'utf8'));
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.addInitScript(id => {
      localStorage.setItem('makeup-lab.face.v1', id);
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      // Par la préférence, pas seulement par les options : un nouveau rendu de React les réécrit.
      localStorage.setItem('makeup-lab-hair-v1', 'none');
      localStorage.setItem('makeup-lab.graphics.v1', 'high');
    }, face);
    const page = await context.newPage();
    page.on('pageerror', error => report.errors.push(String(error.message).slice(0, 200)));
    await page.goto(`${url}?step=makeup${profile === 'cpu' ? '&paint=cpu' : ''}&example=${look}`);
    await page.waitForFunction(
      strokes => {
        const lab = window.__makeupLab;
        return (
          lab?.snapshot?.error ||
          (lab?.canMutate() && lab.exportLook().strokes.length === strokes && lab.fxOverlay?.attached)
        );
      },
      journal.strokes.length,
      { timeout: 120_000 },
    );
    const result = await page.evaluate(
      async ({ wantedFace, only, checks, oldDepth }) => {
        const lab = window.__makeupLab,
          wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        if (lab.snapshot.error) throw Error(lab.snapshot.error);
        const quiet = async () => {
          for (let i = 0; i < 1500; i++) {
            if (lab.canMutate() && !lab.snapshot.preparingShaders && !lab.diagnostics().gpuInspectionPending) return;
            await wait(20);
          }
        };
        // Personnage chauve et immobile, lumière fixe, niveau Élevé : seules la peinture et la caméra décident de l'image.
        for (let i = 0; i < 24; i++) {
          lab.setOptions({
            ...lab.options,
            hairStyle: 'none',
            hairMotion: false,
            jewelryMotion: false,
            tool: 'orbit',
            lighting: 'ringlight',
            graphics: 'high',
          });
          await wait(250);
          if (i > 2 && lab.snapshot.hairShown === 'none' && !lab.snapshot.hairLoading && lab.canMutate()) break;
        }
        const rest = lab.faceDirector.rest().slice(),
          closed = lab.faceDirector
            .settle(0, { live: false, intensity: 1, pose: 'closed', holdEyes: false, holdMouth: false })
            .slice();
        lab.pinFaceMotion(rest);
        await quiet();
        lab.renderer.setAnimationLoop(null);
        let time = performance.now();
        const render = async (count = 6) => {
          for (let i = 0; i < count; i++) {
            time += 17;
            lab.renderRequested = true;
            lab.frame(time);
            await lab.renderer.backend.device.queue.onSubmittedWorkDone();
          }
        };
        const canvas = new OffscreenCanvas(1, 1),
          draw = canvas.getContext('2d', { willReadFrequently: true });
        const shot = async () => {
          const image = new Image();
          image.src = lab.screenshot();
          await image.decode();
          canvas.width = image.width;
          canvas.height = image.height;
          draw.drawImage(image, 0, 0);
          return draw.getImageData(0, 0, image.width, image.height);
        };
        const overlay = lab.fxOverlay,
          show = overlay.show;
        /** Même pose et même caméra, avec puis sans la surimpression des finis FX. */
        const pair = async () => {
          await render();
          const lit = await shot();
          overlay.show = () => {};
          overlay.mesh.visible = false;
          await render();
          const bare = await shot();
          overlay.show = show;
          overlay.mesh.visible = true;
          return [lit, bare];
        };
        const camera = lab.camera,
          target = lab.controls.target;
        const orbit = degrees => {
          const angle = (degrees * Math.PI) / 180,
            x = camera.position.x - target.x,
            z = camera.position.z - target.z;
          camera.position.x = target.x + x * Math.cos(angle) + z * Math.sin(angle);
          camera.position.z = target.z - x * Math.sin(angle) + z * Math.cos(angle);
          camera.lookAt(target);
          lab.controls.update();
        };
        const closeUp = uv => {
          const point = lab.surface.paintWorldPoint(uv, 'skin'),
            direction = camera.position.clone().sub(target).normalize();
          lab.controls.minDistance = 1;
          target.copy(point);
          camera.position.copy(point).addScaledVector(direction, 8);
          camera.lookAt(target);
          lab.controls.update();
        };
        const luminance = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        /** Pixels éclaircis de plus de 24 / 255, taches connexes et luminance moyenne ajoutée, dans une boîte de 160 px. */
        const measure = ([lit, bare], centre) => {
          const rect = lab.renderer.domElement.getBoundingClientRect(),
            scale = lit.width / rect.width,
            cx = (centre.x - rect.left) * scale,
            cy = (centre.y - rect.top) * scale,
            half = Math.round(80 * scale),
            x0 = Math.max(0, Math.round(cx) - half),
            y0 = Math.max(0, Math.round(cy) - half),
            x1 = Math.min(lit.width, Math.round(cx) + half),
            y1 = Math.min(lit.height, Math.round(cy) + half),
            width = x1 - x0,
            bright = new Uint8Array(width * (y1 - y0));
          let pixels = 0,
            sum = 0;
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
              const i = (y * lit.width + x) * 4,
                added = luminance(lit.data, i) - luminance(bare.data, i);
              sum += added;
              if (added > 24) {
                bright[(y - y0) * width + x - x0] = 1;
                pixels++;
              }
            }
          let spots = 0;
          const stack = [];
          for (let start = 0; start < bright.length; start++) {
            if (!bright[start]) continue;
            spots++;
            bright[start] = 0;
            stack.push(start);
            while (stack.length) {
              const at = stack.pop(),
                x = at % width;
              for (let dy = -width; dy <= width; dy += width)
                for (let dx = -1; dx <= 1; dx++) {
                  const next = at + dy + dx;
                  if (x + dx >= 0 && x + dx < width && bright[next]) {
                    bright[next] = 0;
                    stack.push(next);
                  }
                }
            }
          }
          return { pixels, spots, added: sum / bright.length, width: lit.width };
        };
        const zones = {
            paupiere: [{ u: 0.355, v: 0.66 }, 0],
            sousOeil: [{ u: 0.345, v: 0.59 }, 0],
            pommette: [{ u: 0.26, v: 0.6 }, 0],
            'pommette-30': [{ u: 0.26, v: 0.6 }, -30],
            'pommette+30': [{ u: 0.26, v: 0.6 }, 30],
          },
          found = {};
        if (oldDepth) {
          // Contrôle négatif : lecture de profondeur d'avant OP-13, aux UV du visage.
          overlay.halo.sceneViewZ = lab.lighting.basePasses[0].getViewZNode();
          overlay.setGlitterTuning(null);
          await render(12);
        }
        // Le halo étale chaque éclat sur ses voisins : il est coupé pour compter les paillettes elles-mêmes.
        overlay.halo.enabled = false;
        for (const [name, [uv, turn]] of Object.entries(zones)) {
          if (only && !only.includes(name)) continue;
          lab.pinFaceMotion(name === 'paupiere' ? closed : rest);
          lab.view('front');
          await render(20);
          orbit(turn - 2);
          closeUp(uv);
          const steps = [];
          for (let i = 0; i < 5; i++) {
            if (i) orbit(1);
            await render(4);
            const centre = lab.screenPoint(uv, 'skin');
            if (!centre) break;
            // Mac chargé : un pipeline encore en compilation manque à l'image ; ne garder qu'une mesure répétée à l'identique.
            let value = measure(await pair(), centre);
            for (let tries = 0; ; tries++) {
              const next = measure(await pair(), centre);
              if (next.pixels === value.pixels && next.added === value.added) break;
              if (tries === 12) throw Error(`mesure instable : ${name}, pas ${i}`);
              value = next;
            }
            steps.push(value);
          }
          if (steps.length < 5) {
            found[name] = null;
            continue;
          }
          const mean = key => steps.reduce((n, s) => n + s[key], 0) / steps.length;
          // Stabilité : variation moyenne de la luminance ajoutée d'un degré au suivant, rapportée à sa moyenne.
          const jump = steps.slice(1).reduce((n, s, i) => n + Math.abs(s.added - steps[i].added), 0) / 4;
          found[name] = {
            pixels: Math.round(mean('pixels')),
            spots: Math.round(mean('spots')),
            added: +mean('added').toFixed(3),
            stability: +(jump / Math.max(mean('added'), 1e-6)).toFixed(3),
            byDegree: steps.map(s => [s.pixels, s.spots, +s.added.toFixed(3)]),
          };
        }
        overlay.halo.enabled = true;
        const difference = (a, b) => {
          let most = 0,
            changed = 0;
          for (let i = 0; i < a.data.length; i += 4) {
            const d = Math.max(...[0, 1, 2].map(c => Math.abs(a.data[i + c] - b.data[i + c])));
            if (d) changed++;
            if (d > most) most = d;
          }
          return { most, changed };
        };
        const extra = {};
        if (checks) {
          // Occlusion complète : caméra derrière la tête, aucun éclat ni halo ne doit traverser.
          lab.pinFaceMotion(rest);
          lab.view('front');
          await render(20);
          extra.front = difference(...(await pair())).changed;
          // Autour de la tête : chaque source du halo doit être un éclat que l'image montre aussi, à 2 px près.
          extra.halo = {};
          const look = lab.exportLook(),
            finished = new Set(look.products.filter(p => p.fx).map(p => p.id)),
            layers = new Set(look.layers.filter(l => finished.has(l.productId)).map(l => l.id)),
            strokes = look.strokes.filter(
              k => layers.has(k.layerId) || k.surface?.layerIds?.some(id => layers.has(id)),
            ),
            painted = uv =>
              strokes.some(k => k.samples.some(p => Math.hypot(p.uv.u - uv.u, p.uv.v - uv.v) <= k.radiusUV + 0.02));
          if (!strokes.length) throw Error('Aucun geste de fini FX dans le look.');
          for (const turn of [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
            lab.view('front');
            await render(12);
            orbit(turn);
            overlay.halo.enabled = false;
            const [lit, bare] = await pair();
            overlay.halo.enabled = true;
            const [glow, plain] = await pair();
            await render(4);
            const map = overlay.halo.glow.pass.renderTarget,
              raw = await lab.renderer.readRenderTargetPixelsAsync(map, 0, 0, map.width, map.height),
              stride = raw.length / map.height,
              scale = lit.width / map.width,
              visible = (x, y) => {
                for (let dy = -2; dy <= 2; dy++)
                  for (let dx = -2; dx <= 2; dx++) {
                    const at = (Math.round((y + 0.5) * scale) + dy) * lit.width + Math.round((x + 0.5) * scale) + dx,
                      i = at * 4;
                    if ([0, 1, 2].some(c => lit.data[i + c] !== bare.data[i + c])) return true;
                  }
                return false;
              };
            let sources = 0,
              hidden = 0,
              brightest = 0;
            for (let y = 0; y < map.height; y++)
              for (let x = 0; x < map.width; x++) {
                // Demi-flottants positifs : 0x1000 vaut environ 0,0005 en radiance linéaire.
                const i = y * stride + x * 4;
                brightest = Math.max(brightest, raw[i], raw[i + 1], raw[i + 2]);
                if (Math.max(raw[i], raw[i + 1], raw[i + 2]) < 0x1000) continue;
                sources++;
                if (visible(x, y)) continue;
                // Pli de moins de 3 mm sur la zone peinte : dans la tolérance du halo. Fuite : la peau visible ici ne porte rien.
                const rect = lab.renderer.domElement.getBoundingClientRect(),
                  hit = lab.hit(
                    rect.left + ((x + 0.5) / map.width) * rect.width,
                    rect.top + ((y + 0.5) / map.height) * rect.height,
                  ),
                  uv = hit && lab.surface.paintUV(hit);
                if (uv && painted(uv)) continue;
                hidden++;
              }
            const fx = difference(lit, bare);
            extra.halo[turn] = {
              sources,
              hidden,
              brightest,
              glints: fx.changed,
              glintsMost: fx.most,
              ...difference(glow, plain),
            };
          }
          extra.behind = extra.halo[180];
          // Ambiance posée puis retirée : image d'origine.
          lab.view('front');
          await render(20);
          const before = await shot(),
            { applyFxMood } = await import(
              performance
                .getEntriesByType('resource')
                .map(e => e.name)
                .findLast(n => n.includes('/src/fx-mood.ts')) ?? '/src/fx-mood.ts'
            );
          applyFxMood(lab, 0.25);
          await render(20);
          extra.mood = difference(before, await shot()).changed;
          applyFxMood(lab, null);
          await render(20);
          extra.moodRemoved = difference(before, await shot());
        }
        return {
          found,
          extra,
          face: lab.surface.metahumanFace,
          backend: lab.snapshot.backend,
          wanted: wantedFace,
          atlas: lab.exportLook().atlasDensity?.model,
        };
      },
      { wantedFace: face, only, checks, oldDepth: process.env.HALO_DEPTH === 'uv' },
    );
    assert.equal(result.face, face, 'visage affiché');
    report.looks[look] = result.found;
    report.checks[look] = result.extra;
    report.backend = result.backend;
    if (checks) {
      assert.ok(result.extra.front > 0, 'la surimpression se voit de face');
      const leaks = Object.entries(result.extra.halo).filter(([, view]) => view.hidden);
      assert.deepEqual(leaks, [], `halo sans éclat visible : ${JSON.stringify(leaks)}`);
      // Un pixel isolé à 1 / 255 est admis : sur Zuri en CPU, c'est le bord visible du cou, pas une fuite (rapport OP-13).
      const { most, changed } = result.extra.behind;
      assert.ok(most <= 1 && changed <= 1, `fuite derrière la tête : ${JSON.stringify(result.extra.behind)}`);
      assert.ok(result.extra.mood > 0, "l'ambiance change l'image");
      assert.equal(result.extra.moodRemoved.most, 0, `ambiance retirée : ${JSON.stringify(result.extra.moodRemoved)}`);
    }
    await context.close();
  }
  assert.deepEqual(report.errors, []);
  console.log(JSON.stringify(report));
} catch (error) {
  report.failure = String(error.message).split('\n')[0];
  console.log(JSON.stringify(report));
  process.exitCode = 1;
} finally {
  await writeFile(`${OUT}/${face}-${profile}.json`, JSON.stringify(report, null, 1));
  await browser.close();
}
