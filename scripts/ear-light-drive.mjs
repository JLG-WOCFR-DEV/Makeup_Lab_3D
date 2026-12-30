// OP-35 · Oreilles à contre-jour (ear-light-v1). Lumière transmise lue seule : image avec, moins image où rien ne traverse.
// Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// PART=effect : à angle égal, zone fine contre zone épaisse ; oreille derrière le crâne ; ombres du visage ; reste du visage
//               inchangé ; retour exact ; shaders créés.
// PART=hair   : une chevelure devant la lampe éteint l'oreille, ombres du visage éteintes ou allumées.
// PART=shape  : ce que chaque réglage du visage, poussé à fond, change à l'épaisseur mesurée sur le neutre.
// PART=cost   : durée d'une image 1080p sur l'oreille, éteint, allumé, éteint. Valable charge du Mac sous 4.
// FACES=makeup-neutral,zuri  PAINT=cpu : repli sur processeur.
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';

const parts = (process.env.PART ?? 'effect').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral').split(','),
  paint = process.env.PAINT === 'cpu' ? 'cpu' : 'gpu';
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const n = (v, digits = 1) => (v ?? NaN).toFixed(digits);
const browser = await launchStudio();
try {
  for (const face of faces) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', line => line.type() === 'error' && errors.push(line.text()));
    await page.addInitScript(face => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab-hair-v1', 'none');
      localStorage.setItem('makeup-lab.face.v1', face);
    }, face);
    await page.goto(address(`?step=makeup${paint === 'cpu' ? '&paint=cpu' : ''}`), { waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    await page.evaluate(root => (window.__root = root), process.cwd());
    await page.evaluate(async () => {
      const lab = window.__makeupLab,
        canvas = lab.renderer.domElement,
        { device } = lab.renderer.backend,
        flat = document.createElement('canvas'),
        { surface } = lab,
        mesh = surface.paintMesh,
        ear = await import('/src/ear-light.ts');
      window.__made = 0;
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
        const make = device[name].bind(device);
        device[name] = (...a) => (window.__made++, make(...a));
      }
      const frames = (window.__frames = n =>
        new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())));
      const settle = (window.__settle = async () => {
        await frames(4);
        while (lab.earJob || lab.needsShaderPreparation || lab.snapshot.preparingShaders) await frames(2);
        await frames(4);
      });
      lab.pinFaceMotion(new Float32Array(16));
      window.__set = async patch => {
        lab.setOptions({ ...lab.options, ...patch });
        await settle();
      };
      await window.__set({ eyeContact: false, hairStyle: 'none', lighting: 'backlight' });
      // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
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
      // Sur un Mac chargé, une image isolée diffère parfois de quelques valeurs, effet éteint compris. Une égalité au bit
      // près se juge donc sur une image vue deux fois, sans aucune tolérance.
      window.__still = async () => {
        const seen = [];
        while (seen.length < 8) {
          const now = await window.__grab();
          if (seen.some(old => old.every((v, i) => v === now[i]))) return now;
          seen.push(now);
        }
        throw new Error('Aucune image identique en huit prises.');
      };
      /** Même épaisseur que le studio, relue ici sur la peau affichée. */
      window.__measure = () => {
        surface.root.updateWorldMatrix(true, true);
        const M = mesh.matrixWorld.clone(),
          millimetres = M.clone()
            .makeScale(1000, 1000, 1000)
            .multiply(surface.root.matrixWorld.clone().invert())
            .multiply(M);
        const skin = ear.earSkin(mesh.geometry, millimetres);
        return { skin, ...ear.measureEars(skin) };
      };
      /** Caméra devant l'oreille `side` (0 : gauche du visage, x positif), à `away` unités. */
      window.__look = async (side, away, profile = false) => {
        const { skin, ears } = (window.__ears ??= window.__measure()),
          vertex = new Map();
        skin.groups.forEach((group, i) => group >= 0 && !vertex.has(group) && vertex.set(group, i));
        const position = mesh.geometry.getAttribute('position'),
          at = i => lab.camera.position.clone().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
          list = ears[side].map(group => ({ group, vertex: vertex.get(group), point: at(vertex.get(group)) })),
          middle = list.reduce((sum, { point }) => sum.add(point), at(0).set(0, 0, 0)).divideScalar(list.length),
          way = middle.clone().set((side ? -1 : 1) * (profile ? 0.9 : 0.1), 0, profile ? 0.43 : 0.995);
        lab.controls.minDistance = 1;
        lab.controls.maxDistance = Math.max(60, away);
        lab.controls.target.copy(middle);
        lab.camera.position.copy(middle).addScaledVector(way, away);
        lab.controls.update();
        lab.renderRequested = true;
        await frames(8);
        // Un point par triangle, à son centre : deux fois plus de mesures que de sommets.
        const own = new Map(list.map(one => [one.vertex, one])),
          { index } = mesh.geometry,
          first = i => vertex.get(skin.groups[index.getX(i)]);
        window.__list = [];
        for (let i = 0; i < index.count; i += 3) {
          const corners = [0, 1, 2].map(k => own.get(first(i + k)));
          if (corners.every(Boolean))
            window.__list.push({
              corners,
              point: corners.reduce((sum, { point }) => sum.add(point), at(0).set(0, 0, 0)).divideScalar(3),
            });
        }
      };
      /** Points visibles de l'oreille visée : pixel, épaisseur, confiance et facteur d'angle de la formule. */
      window.__points = () => {
        const { skin, thickness, trust } = window.__ears,
          { camera } = lab,
          eye = camera.position,
          toward = eye.clone().copy(lab.keyLight.position).sub(lab.keyLight.target.position).normalize(),
          normals = mesh.geometry.getAttribute('normal'),
          caster = new (Object.getPrototypeOf(lab.raycaster ?? {}).constructor)();
        return window.__list.flatMap(({ corners, point }) => {
          const normal = corners
              .reduce(
                (sum, { vertex }) => sum.add(eye.clone().fromBufferAttribute(normals, vertex)),
                eye.clone().set(0, 0, 0),
              )
              .transformDirection(mesh.matrixWorld),
            mean = values => corners.reduce((sum, { group }) => sum + values[group], 0) / 3,
            view = eye.clone().sub(point).normalize();
          if (normal.dot(view) < 0.25) return [];
          const hits = [];
          caster.set(eye, view.clone().negate());
          mesh.raycast(caster, hits);
          const first = Math.min(...hits.map(hit => hit.distance));
          if (first < eye.distanceTo(point) - 0.08) return [];
          const back = Math.max(0, -view.dot(toward.clone().addScaledVector(normal, 0.35).normalize())) ** 3,
            at = point.clone().project(camera),
            behind = [];
          // Lancé depuis la lampe : les faces vues de l'intérieur ne comptent pas.
          caster.set(point.clone().addScaledVector(toward, 80), toward.clone().negate());
          mesh.raycast(caster, behind);
          return [
            {
              x: Math.round(((at.x + 1) / 2) * canvas.width),
              y: Math.round(((1 - at.y) / 2) * canvas.height),
              mm: mean(thickness),
              trust: mean(trust),
              back,
              blocked: behind.some(hit => hit.distance < 80 - 2.3),
            },
          ].filter(({ x, y }) => x > 1 && y > 1 && x < canvas.width - 2 && y < canvas.height - 2);
        });
      };
      const linear = Float32Array.from({ length: 256 }, (_, i) =>
        i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
      );
      /** Lumière en plus à chaque point, par canal, en millièmes ; moyenne de 3 × 3 pixels. */
      window.__gain = (points, shown, dark) =>
        points.map(({ x, y }) =>
          [0, 1, 2].map(c => {
            let sum = 0;
            for (let dy = -1; dy <= 1; dy++)
              for (let dx = -1; dx <= 1; dx++) {
                const i = ((y + dy) * canvas.width + x + dx) * 4 + c;
                sum += linear[shown[i]] - linear[dark[i]];
              }
            return (sum / 9) * 1000;
          }),
        );
      /** Peau qui ne laisse rien passer aux oreilles : le même shader, couleur transmise nulle. */
      window.__dark = (open = false) => {
        const material = mesh.material,
          own = material.skinThrough;
        return window.__swap(open ? { ...own, lamp: (_, lamp) => lamp } : { ...own, color: own.color.mul(0) });
      };
      window.__swap = async through => {
        const material = mesh.material,
          own = material.skinThrough;
        // `benchNode` distingue ce shader dans le cache de Three, qui ne regarde que les nœuds du matériau.
        material.benchNode = through.color.mul(through.lamp === own.lamp ? 2 : 3);
        material.setThrough(through);
        lab.needsShaderPreparation = lab.renderRequested = true;
        await settle();
        const image = await window.__grab();
        delete material.benchNode;
        material.setThrough(own);
        lab.needsShaderPreparation = lab.renderRequested = true;
        await settle();
        return image;
      };
      window.__apart = (a, b) => {
        let most = 0;
        for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
        return most;
      };
      window.__median = list => [...list].sort((a, b) => a - b)[list.length >> 1] ?? NaN;
    });
    const name = `${face}${paint === 'cpu' ? ' (processeur)' : ''}`;

    if (parts.includes('effect')) {
      const r = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          canvas = lab.renderer.domElement,
          median = window.__median,
          lit = lab.keyLight.position.x > lab.keyLight.target.position.x ? 0 : 1,
          out = {};
        // Exposition basse : loin de la saturation, même sur la peau la plus claire. La transmission n'en dépend pas.
        await window.__set({ exposureEV: -1.5 });
        await window.__look(lit, 13);
        const before = await window.__still(),
          made = window.__made,
          started = performance.now();
        await window.__set({ earLight: 'ear-light-v1' });
        out.ready = performance.now() - started;
        out.made = window.__made - made;
        const shown = await window.__grab(),
          dark = await window.__dark(),
          points = window.__points().filter(p => p.trust > 0.95 && p.back > 0.02);
        const gain = window.__gain(points, shown, dark),
          old = window.__gain(points, before, dark);
        // À angle égal : chaque point est ramené à la même valeur du facteur d'angle, qui multiplie toute la formule.
        const zone = (from, to, light) => {
          const own = points.flatMap((p, i) => (p.mm >= from && p.mm < to ? [light[i].map(v => v / p.back)] : []));
          return { count: own.length, rgb: [0, 1, 2].map(c => median(own.map(v => v[c]))) };
        };
        out.thin = zone(0, 3.6, gain);
        out.middle = zone(3.6, 5, gain);
        out.thick = zone(5, 9, gain);
        out.oldThin = zone(0, 3.6, old);
        out.oldThick = zone(5, 9, old);
        // Ombres du visage : l'oreille est dans sa propre ombre, la lumière qui la traverse ne change pas.
        await window.__set({ faceShadow: 'face-shadow-v1' });
        const shaded = await window.__grab(),
          shadedDark = await window.__dark(),
          again = window.__gain(points, shaded, shadedDark);
        out.sameShadow = median(points.map((_, i) => again[i][0])) / median(points.map((_, i) => gain[i][0]));
        await window.__set({ faceShadow: 'off' });
        // Oreille vue de profil, lampe de l'autre côté de la tête. Un rayon lancé de chaque point vers la lampe dit la
        // vérité : au-delà de l'oreille (2,3 unités), une autre peau l'arrête. À 135°, la lampe frôle l'arrière du crâne.
        const mean = light => light.reduce((sum, v) => sum + v, 0) / light.length,
          turned = (out.turned = []);
        for (const azimuth of [110, -110, 135, -135]) {
          lab.setDirectLight({ azimuth, elevation: 15 });
          await window.__settle();
          await window.__look(lab.keyLight.position.x > lab.keyLight.target.position.x ? 1 : 0, 13, true);
          const now = await window.__grab(),
            none = await window.__dark(),
            seen = window.__points().filter(p => p.trust > 0.95 && p.back > 0.02),
            light = image => window.__gain(seen, image, none).map((v, i) => v[0] / seen[i].back),
            share = light(now);
          await window.__set({ earLight: 'off' });
          const was = light(await window.__grab());
          await window.__set({ earLight: 'ear-light-v1' });
          const only = (list, blocked) => list.filter((_, i) => seen[i].blocked === blocked);
          turned.push({
            azimuth,
            blocked: only(share, true).length,
            now: mean(only(share, true)),
            old: mean(only(was, true)),
          });
        }
        out.reference = mean(gain.map((v, i) => v[0] / points[i].back));
        lab.setDirectLight(null);
        await window.__set({ earLight: 'off' });
        await window.__look(lit, 13);
        out.off = window.__apart(before, await window.__still());
        // Portrait : rien ne change hors des oreilles. Leur emprise à l'écran, plus six pixels.
        const portrait = async () => {
          lab.camera.position.set(0, 0, 46);
          lab.controls.target.set(0, 0, 0);
          lab.controls.update();
          lab.renderRequested = true;
          await window.__frames(8);
        };
        await window.__set({ exposureEV: 0 });
        await portrait();
        const face = await window.__still();
        await window.__set({ earLight: 'ear-light-v1' });
        await portrait();
        const faceOn = await window.__still(),
          { width, height } = canvas,
          near = new Uint8Array(width * height),
          { skin, trust } = window.__ears,
          position = lab.surface.paintMesh.geometry.getAttribute('position');
        skin.groups.forEach((group, i) => {
          if (group < 0 || !trust[group]) return;
          const p = lab.camera.position
              .clone()
              .fromBufferAttribute(position, i)
              .applyMatrix4(lab.surface.paintMesh.matrixWorld)
              .project(lab.camera),
            x = Math.round(((p.x + 1) / 2) * width),
            y = Math.round(((1 - p.y) / 2) * height);
          for (let dy = -10; dy <= 10; dy++)
            for (let dx = -10; dx <= 10; dx++)
              if (x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height) near[(y + dy) * width + x + dx] = 1;
        });
        out.outside = out.inside = out.stray = out.step = 0;
        const reach = (x, y) => {
          for (let r = 0; r < 200; r++)
            for (let dy = -r; dy <= r; dy++)
              for (const dx of Math.abs(dy) === r ? Array.from({ length: 2 * r + 1 }, (_, k) => k - r) : [-r, r])
                if (near[(y + dy) * width + x + dx]) return r;
          return Infinity;
        };
        for (let i = 0; i < near.length; i++)
          for (let c = 0; c < 3; c++)
            if (face[i * 4 + c] !== faceOn[i * 4 + c]) {
              if (near[i]) out.inside++;
              else {
                out.outside++;
                out.step = Math.max(out.step, Math.abs(face[i * 4 + c] - faceOn[i * 4 + c]));
                out.stray = Math.max(out.stray, reach(i % width, Math.floor(i / width)));
              }
            }
        return out;
      });
      const rgb = ({ count, rgb }) => `${rgb.map(v => n(v)).join(' / ')} (${count} points)`;
      console.log(`${name} · prêt en ${n(r.ready, 0)} ms, ${r.made} pipelines créés, charge ${n(loadavg()[0], 0)}`);
      console.log(`  avant : fin ${rgb(r.oldThin)}, épais ${rgb(r.oldThick)}`);
      console.log(`  après : fin ${rgb(r.thin)}, moyen ${rgb(r.middle)}, épais ${rgb(r.thick)}`);
      say(r.thin.count > 15 && r.thick.count > 15, `${name} · assez de points dans les deux zones`);
      say(
        r.thin.rgb[0] > r.middle.rgb[0] && r.middle.rgb[0] > r.thick.rgb[0] && r.thin.rgb[0] > 2 * r.thick.rgb[0],
        `${name} · à angle égal, le fin laisse passer ${n(r.thin.rgb[0] / r.thick.rgb[0])} fois plus de rouge que l'épais`,
      );
      say(
        r.thick.rgb[1] / r.thick.rgb[0] < r.thin.rgb[1] / r.thin.rgb[0],
        `${name} · l'épais est plus rouge (vert/rouge ${n(r.thin.rgb[1] / r.thin.rgb[0], 3)} puis ${n(r.thick.rgb[1] / r.thick.rgb[0], 3)})`,
      );
      say(
        Math.abs(r.sameShadow - 1) < 0.05,
        `${name} · ombres du visage : même lumière transmise (× ${n(r.sameShadow, 3)})`,
      );
      for (const { azimuth, blocked, now, old } of r.turned) {
        const text = `${name} · de profil, lampe à ${azimuth}° : ${n(now)} derrière la tête (${blocked} points, avant : ${n(old)}), pour ${n(r.reference)} en pleine lampe`;
        // De côté, rien ne passe ; de trois quarts arrière, la lampe frôle le crâne et son bord d'ombre est doux.
        say(blocked > 100 && now < (Math.abs(azimuth) < 130 ? 0.05 : 0.25) * r.reference, text);
      }
      say(
        r.inside > 100 && r.outside === 0,
        `${name} · portrait : ${r.inside} valeurs changées aux oreilles, ${r.outside} ailleurs${r.outside ? `, à ${r.stray} pixels au plus, de ${r.step}/255` : ''}`,
      );
      say(r.off === 0, `${name} · éteint : image d'origine (écart ${r.off}/255)`);
    }

    if (parts.includes('shape')) {
      // L'épaisseur est mesurée sur le visage neutre. Ce que chaque curseur, poussé à fond, changerait à la mesure.
      const r = await page.evaluate(async () => {
        const { surface } = window.__makeupLab,
          { ALL_FACE_CONTROLS, completeFaceProfile, neutralFaceProfile } = await import(
            '/@fs' + window.__root + '/packages/domain/src/face-profile.ts'
          ),
          from = window.__measure(),
          out = [];
        for (const { id } of ALL_FACE_CONTROLS)
          for (const value of [-1, 1]) {
            const profile = completeFaceProfile(neutralFaceProfile());
            profile.parameters[id] = value;
            surface.setFaceProfile(profile);
            const now = window.__measure(),
              // Par sommet : la soudure numérote ses points autrement quand le visage change.
              gaps = [...from.skin.groups]
                .flatMap((group, i) =>
                  group >= 0 && from.trust[group] > 0.95 && now.skin.groups[i] >= 0
                    ? [Math.abs(now.thickness[now.skin.groups[i]] - from.thickness[group])]
                    : [],
                )
                .sort((a, b) => a - b);
            out.push({ id, value, typical: gaps[gaps.length >> 1], high: gaps[Math.floor(gaps.length * 0.95)] });
          }
        surface.setFaceProfile(neutralFaceProfile());
        return out.sort((a, b) => b.high - a.high);
      });
      const moved = r.filter(({ high }) => high > 0.02);
      console.log(
        `  ${name} · épaisseur changée par ${moved.length} réglages sur ${r.length} ; les plus forts : ${moved
          .slice(0, 4)
          .map(({ id, value, typical, high }) => `${id} ${value} (${n(typical, 2)} mm, 95 % sous ${n(high, 2)})`)
          .join(', ')}`,
      );
      say(r[0].high < 1, `${name} · morphologie à fond : l'épaisseur du neutre reste juste à moins de 1 mm`);
    }

    if (parts.includes('hair')) {
      const r = await page.evaluate(
        async wanted => {
          const lab = window.__makeupLab,
            lit = lab.keyLight.position.x > lab.keyLight.target.position.x ? 0 : 1,
            read = async () => {
              await window.__look(lit, 13);
              const shown = await window.__grab(),
                dark = await window.__dark(),
                points = window.__points().filter(p => p.trust > 0.95 && p.back > 0.02);
              const mean = image =>
                window.__gain(points, image, dark).reduce((sum, v) => sum + v[0], 0) / points.length;
              // Sans aucune ombre : ce que l'œil voit encore de l'oreille entre les mèches.
              return [mean(shown), mean(await window.__dark(true))];
            };
          await window.__set({ earLight: 'ear-light-v1' });
          const [bare] = await read();
          // Coupe courte dégagée puis longue : la première laisse l'oreille à la lampe, la seconde la couvre par derrière.
          const styles = {};
          for (const hairStyle of wanted) {
            await window.__set({ hairStyle });
            // Coupe posée : deux lectures de suite égales. La coiffure et son ombre arrivent par étapes.
            let own = await read();
            for (let i = 0; i < 8; i++) {
              const next = await read(),
                still = Math.abs(next[0] - own[0]) < 0.5 && Math.abs(next[1] - own[1]) < 0.5;
              own = next;
              if (still && lab.surface.hairStyle === hairStyle) break;
            }
            await window.__set({ faceShadow: 'face-shadow-v1' });
            styles[hairStyle] = [own, await read()];
            await window.__set({ faceShadow: 'off' });
          }
          await window.__set({ hairStyle: 'none', earLight: 'off' });
          return { bare, styles };
        },
        (process.env.STYLES ?? 'ponytail,atelier-mullet,atelier-afro').split(','),
      );
      for (const [style, [[own, open], [shaded]]] of Object.entries(r.styles)) {
        const text = `${name} · ${style} : ${n(own)} reçus sur ${n(open)} visibles, ombres du visage ${n(shaded)}`;
        // Oreille dégagée ou cheveux entre elle et la lampe ; dans les deux cas, même lecture avec les ombres du visage.
        const free = style === 'ponytail';
        say(open > 5 && (free ? own > 0.8 * open : own < 0.3 * open) && Math.abs(shaded - own) < 0.05 * r.bare, text);
      }
    }

    if (parts.includes('cost')) {
      const cost = await page.evaluate(async () => {
        const lab = window.__makeupLab;
        await window.__look(1, 13);
        const run = async () => {
          await window.__frames(20);
          const { queue } = lab.renderer.backend.device,
            times = [];
          for (let i = 0; i < 90; i++) {
            const from = performance.now();
            lab.renderRequested = true;
            lab.frame(performance.now());
            await queue.onSubmittedWorkDone();
            times.push(performance.now() - from);
          }
          times.sort((a, b) => a - b);
          return [times[45], times[85]];
        };
        const off = await run();
        await window.__set({ earLight: 'ear-light-v1' });
        const on = await run();
        await window.__set({ earLight: 'off' });
        return { off, on, again: await run() };
      });
      const load = loadavg()[0],
        ms = ([p50, p95]) => `${n(p50, 2)} / ${n(p95, 2)}`;
      console.log(
        `${name} · coût p50 / p95 ms : ${ms(cost.off)} éteint, ${ms(cost.on)} allumé, ${ms(cost.again)} éteint · charge ${n(load)}${load < 4 ? '' : ' (trop forte, mesure sans valeur)'}`,
      );
    }
    say(!errors.length, `${name} · aucune erreur${errors.length ? ` : ${errors.slice(0, 3).join(' | ')}` : ''}`);
    await page.close();
  }
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
