// OP-34 · Pupilles sensibles à la lumière (eye-pupil-v1). Les diamètres sont lus dans l'image rendue, sur les deux yeux.
// Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// PART=size : ambiances sombre et plein soleil : diamètres attendus, yeux égaux, bord de l'iris fixe, exposition sans effet,
//             regard de biais avec les caustiques, vignettes d'éclairage, retour exact et shaders créés.
// PART=turn : aller-retour soirée, plein soleil, soirée : progressif, plus vif à la fermeture, puis rendu au repos.
// PART=cost : durée d'une image 1080p sur les yeux, éteint, allumé, éteint. Valable charge du Mac sous 4.
// FACES=makeup-neutral,zuri  PAINT=cpu : repli sur processeur.
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';

const parts = (process.env.PART ?? 'size,turn').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral').split(','),
  paint = process.env.PAINT === 'cpu' ? 'cpu' : 'gpu';
// PART=profile : diagnostic, clarté le long de l'iris ; GAZE=side : regard de côté.
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const mm = v => v.toFixed(2);
const browser = await launchStudio();
try {
  for (const face of faces) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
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
        point = lab.camera.position.clone();
      window.__made = 0;
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
        const make = device[name].bind(device);
        device[name] = (...a) => (window.__made++, make(...a));
      }
      const frames = (window.__frames = n =>
        new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())));
      lab.pinFaceMotion(new Float32Array(16));
      window.__set = async patch => {
        lab.setOptions({ ...lab.options, ...patch });
        await frames(4);
        while (lab.needsShaderPreparation || lab.snapshot.preparingShaders || lab.pupilJob || lab.eyeCausticsJob)
          await frames(2);
        await frames(4);
      };
      /** Pupilles arrivées. */
      window.__rest = async () => {
        for (let i = 0; i < 900 && lab.pupils?.moving; i++) await frames(1);
        await frames(3);
      };
      const grab = (window.__grab = async () => {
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
      });
      window.__apart = (a, b) => {
        let most = 0;
        for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
        return most;
      };
      const eyes = [];
      /**
       * Image pour mesurer : sans les cils, dont l'un devant l'iris se lit comme un bord de pupille. L'œil ne change pas.
       * Les comparaisons au bit près gardent l'image entière.
       */
      window.__sight = async () => {
        const lashes = [];
        lab.surface.root.traverse(mesh => {
          if (mesh.visible && mesh.material?.userData?.makeupSurface === 'eyelashes') lashes.push(mesh);
        });
        for (const mesh of lashes) mesh.visible = false;
        const image = await grab();
        for (const mesh of lashes) mesh.visible = true;
        return image;
      };
      lab.surface.root.traverse(mesh => {
        if (mesh.isMesh && mesh.material?.userData?.makeupSurface === 'eyes' && mesh.material.eyeIrisUVNode)
          eyes.push(mesh);
      });
      /** Pixel où se trouve chaque point (direction, rayon) de l'atlas d'un œil, pour la pose et la caméra du moment. */
      const DIRS = 24,
        STEP = 0.0005,
        RINGS = 360;
      const mapOf = mesh => {
        const uv = mesh.geometry.getAttribute('uv'),
          index = mesh.geometry.index,
          size = index.count,
          near = [];
        for (let i = 0; i < size; i += 3) {
          const t = [0, 1, 2].map(k => index.getX(i + k)),
            c = t.map(v => [uv.getX(v) - 0.5, uv.getY(v) - 0.5]);
          if (Math.min(...c.map(v => Math.hypot(...v))) > 0.24) continue;
          const at = t.map(v => {
              mesh.getVertexPosition(v, point).applyMatrix4(mesh.matrixWorld).project(lab.camera);
              return [((point.x + 1) / 2) * canvas.width, ((1 - point.y) / 2) * canvas.height];
            }),
            det = (c[1][1] - c[2][1]) * (c[0][0] - c[2][0]) + (c[2][0] - c[1][0]) * (c[0][1] - c[2][1]);
          if (Math.abs(det) > 1e-12) near.push({ c, at, det });
        }
        const map = new Float32Array(DIRS * RINGS * 2).fill(-1);
        for (let d = 0; d < DIRS; d++)
          for (let r = 0; r < RINGS; r++) {
            const a = (d / DIRS) * 2 * Math.PI,
              x = Math.cos(a) * r * STEP,
              y = Math.sin(a) * r * STEP;
            for (const { c, at, det } of near) {
              const u = ((c[1][1] - c[2][1]) * (x - c[2][0]) + (c[2][0] - c[1][0]) * (y - c[2][1])) / det,
                v = ((c[2][1] - c[0][1]) * (x - c[2][0]) + (c[0][0] - c[2][0]) * (y - c[2][1])) / det,
                w = 1 - u - v;
              if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
              map[(d * RINGS + r) * 2] = u * at[0][0] + v * at[1][0] + w * at[2][0];
              map[(d * RINGS + r) * 2 + 1] = u * at[0][1] + v * at[1][1] + w * at[2][1];
              break;
            }
          }
        return map;
      };
      /** À appeler après chaque changement de caméra ou de regard. */
      window.__aim = () => {
        lab.surface.root.updateWorldMatrix(true, true);
        window.__maps = eyes.map(mapOf);
        // Largeur de l'iris dans l'image, en pixels.
        return window.__maps.map(map => {
          const at = d => [map[(d * RINGS + 300) * 2], map[(d * RINGS + 300) * 2 + 1]],
            a = at(0),
            b = at(DIRS / 2);
          return Math.hypot(a[0] - b[0], a[1] - b[1]);
        });
      };
      const light = (data, x, y) => {
        // Entre quatre pixels : la pupille se mesure plus finement qu'un pixel.
        const fx = Math.max(0, Math.min(canvas.width - 2, x - 0.5)),
          fy = Math.max(0, Math.min(canvas.height - 2, y - 0.5)),
          i = Math.floor(fx),
          j = Math.floor(fy);
        let sum = 0;
        for (const [k, l, w] of [
          [0, 0, (1 - fx + i) * (1 - fy + j)],
          [1, 0, (fx - i) * (1 - fy + j)],
          [0, 1, (1 - fx + i) * (fy - j)],
          [1, 1, (fx - i) * (fy - j)],
        ]) {
          const o = ((j + l) * canvas.width + i + k) * 4;
          sum += w * (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]);
        }
        return sum;
      };
      /**
       * Diamètre de chaque pupille en millimètres : le cercle qui passe par le plus de bords. Dans chaque direction, le
       * bord est lu depuis l'iris vers le centre, où un reflet de lampe se poserait ; un cil ou une paupière en fausse
       * certains, et la cornée décentre la pupille quand l'œil n'est pas face à la caméra. Seuil au quart : les fibres du bord intérieur
       * sont deux fois plus sombres que le milieu de l'iris, une mi-hauteur les compterait dans la pupille.
       */
      window.__pupils = data =>
        window.__maps.map(map => {
          const edges = [];
          for (let d = 0; d < DIRS; d++) {
            const line = Array.from({ length: 221 }, (_, r) =>
                light(data, map[(d * RINGS + r) * 2], map[(d * RINGS + r) * 2 + 1]),
              ),
              dark = Math.min(...line.slice(4)),
              edge = dark + (line.slice(160).toSorted((a, b) => a - b)[30] - dark) / 4,
              a = (d / DIRS) * 2 * Math.PI;
            let r = 220;
            while (r > 0 && line[r] > edge) r--;
            edges.push([Math.cos(a) * r * STEP, Math.sin(a) * r * STEP]);
          }
          let best = { mm: NaN, held: 0 };
          for (let i = 0; i < edges.length; i++)
            for (let j = i + 1; j < edges.length; j++)
              for (let k = j + 1; k < edges.length; k++) {
                const [[ax, ay], [bx, by], [cx, cy]] = [edges[i], edges[j], edges[k]],
                  d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
                if (Math.abs(d) < 1e-6) continue;
                const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy],
                  x = (a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d,
                  y = (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d,
                  radius = Math.hypot(ax - x, ay - y);
                if (radius < 0.015 || radius > 0.1 || Math.hypot(x, y) > 0.03) continue;
                const near = edges.filter(([u, v]) => Math.abs(Math.hypot(u - x, v - y) - radius) < 0.0015);
                if (near.length > best.held)
                  best = {
                    held: near.length,
                    mm:
                      (near.reduce((sum, [u, v]) => sum + Math.hypot(u - x, v - y), 0) / near.length) *
                      2 *
                      (5.9 / 0.15),
                  };
              }
          return {
            ...best,
            clear: best.held >= 8,
            edges: edges.map(at => +(Math.hypot(...at) * 2 * (5.9 / 0.15)).toFixed(2)),
          };
        });
      /**
       * Les deux pupilles, regard droit puis tourné à mi-course de chaque côté : le reflet de la lampe mord sur le bord
       * d'un œil, mais reste en place quand l'œil tourne. Un regard se choisit ensuite au nombre de bords concordants,
       * jamais à la taille trouvée.
       */
      const looks = {};
      window.__gauge = async () => {
        const { FACE_MOTION_CHANNELS } = await import('/src/face-motion.ts'),
          front = window.__maps,
          out = [];
        for (const look of ['', 'lookLeft', 'lookRight']) {
          const gaze = new Float32Array(16);
          if (look) gaze[FACE_MOTION_CHANNELS.indexOf(look)] = 0.5;
          lab.pinFaceMotion(gaze);
          await frames(3);
          if (!looks[look]) {
            if (look) __aim();
            looks[look] = window.__maps;
          }
          window.__maps = looks[look];
          out.push(__pupils(await __sight()));
        }
        window.__maps = front;
        lab.pinFaceMotion(new Float32Array(16));
        await frames(3);
        return out;
      };
      window.__profile = data =>
        window.__maps.flatMap(map => [
          ...[0, 6, 12, 18].map(d =>
            Array.from({ length: 17 }, (_, k) =>
              light(data, map[(d * RINGS + k * 20) * 2], map[(d * RINGS + k * 20) * 2 + 1]),
            ),
          ),
          Array.from({ length: 17 }, (_, k) => {
            const list = Array.from({ length: DIRS }, (_, d) =>
              light(data, map[(d * RINGS + k * 20) * 2], map[(d * RINGS + k * 20) * 2 + 1]),
            );
            return list.toSorted((a, b) => a - b)[DIRS >> 1];
          }),
        ]);
      /** Écart le plus grand entre deux images sur l'anneau du bord de l'iris et le blanc juste autour. */
      window.__rim = (a, b, from = 0.15) => {
        let most = 0;
        for (const map of window.__maps)
          for (let d = 0; d < DIRS; d++)
            for (let r = Math.round(from / STEP); r < RINGS; r++) {
              const o =
                (Math.floor(map[(d * RINGS + r) * 2 + 1]) * canvas.width + Math.floor(map[(d * RINGS + r) * 2])) * 4;
              for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(a[o + c] - b[o + c]));
            }
        return most;
      };
      await __set({
        hairMotion: false,
        jewelryMotion: false,
        tool: 'orbit',
        eyeColor: 'grey',
        eyeColorRight: null,
        eyePupil: 'off',
        eyeCaustics: 'off',
      });
      lab.view('eyes');
      // Deux yeux plein cadre : un iris d'environ 260 pixels.
      lab.camera.zoom = 3.5;
      lab.camera.updateProjectionMatrix();
      await new Promise(done => setTimeout(done, 400));
      window.__grabbed = grab;
    });
    if (parts.includes('profile')) {
      // Diagnostic : clarté le long de l'iris, médiane des directions, tous les 0,01 UV.
      const rows = await page.evaluate(async side => {
        if (side) {
          const gaze = new Float32Array(16),
            { FACE_MOTION_CHANNELS } = await import('/src/face-motion.ts');
          gaze[FACE_MOTION_CHANNELS.indexOf('lookLeft')] = 1;
          window.__makeupLab.pinFaceMotion(gaze);
          await __frames(4);
        }
        __aim();
        const out = [];
        for (const [lighting, eyePupil] of [
          ['softbox', 'off'],
          ['evening', 'eye-pupil-v1'],
          ['sun', 'eye-pupil-v1'],
        ]) {
          await __set({ lighting, eyePupil });
          await __rest();
          out.push([lighting, __profile(await __grab())]);
        }
        return out;
      }, process.env.GAZE === 'side');
      for (const [name, eyes] of rows)
        for (const line of eyes) console.log(name.padEnd(8), line.map(v => v.toFixed(0).padStart(3)).join(' '));
    }
    if (parts.includes('size')) {
      const report = await page.evaluate(async face => {
        const lab = window.__makeupLab,
          LIGHTS = ['evening', 'softbox', 'sun'],
          width = __aim(),
          base = {},
          rows = [],
          { SCENE_LUX, pupilDiameter, drawnPupil } = await import('/src/eye-pupil.ts');
        let plain;
        for (const lighting of LIGHTS) {
          await __set({ lighting, exposureEV: 0 });
          base[lighting] = await __grab();
          if (lighting === 'softbox') plain = await __gauge();
        }
        const drawn = plain[0].map(eye => eye.mm),
          // Agrandissement de la cornée sous cet angle, relevé sur la pupille d'origine.
          lens0 = plain.map(eyes => eyes.map(eye => eye.mm / (drawnPupil(face) * 2 * (5.9 / 0.15))));
        for (const lighting of LIGHTS) {
          await __set({ lighting, eyePupil: 'eye-pupil-v1' });
          await __rest();
          const image = await __grab(),
            seen = await __gauge(),
            held = (view, i) => Math.min(plain[view][i].held, seen[view][i].held),
            // Pour chaque œil, la vue où la pupille se lit le mieux.
            best = [0, 1].map(i => [0, 1, 2].reduce((a, b) => (held(b, i) > held(a, i) ? b : a)));
          rows.push({
            lighting,
            target: pupilDiameter(SCENE_LUX[lighting]),
            wanted: best.map((view, i) => lens0[view][i] * pupilDiameter(SCENE_LUX[lighting])),
            eyes: best.map((view, i) => seen[view][i]),
            views: [plain, seen].map(all => all.map(eyes => eyes.map(eye => eye.held).join('/')).join(' ')),
            rim: __rim(base[lighting], image),
          });
        }
        const lens = [];
        for (const exposureEV of [-1.5, 1.5]) {
          await __set({ lighting: 'softbox', exposureEV });
          await __rest();
          lens.push({ exposureEV, diameter: lab.pupils.diameter, eyes: __pupils(await __sight()) });
        }
        await __set({ exposureEV: 0 });
        // Regard de côté, caustiques allumées.
        const side = [],
          gaze = new Float32Array(16),
          { FACE_MOTION_CHANNELS } = await import('/src/face-motion.ts');
        gaze[FACE_MOTION_CHANNELS.indexOf('lookLeft')] = 1;
        lab.pinFaceMotion(gaze);
        await __set({ lighting: 'softbox', eyePupil: 'off' });
        __aim();
        const lens1 = __pupils(await __sight()).map(eye => eye.mm / (drawnPupil(face) * 2 * (5.9 / 0.15)));
        for (const lighting of ['evening', 'sun']) {
          await __set({ lighting, eyePupil: 'eye-pupil-v1', eyeCaustics: 'eye-caustics-v1' });
          await __rest();
          const image = await __grab(),
            eyes = __pupils(await __sight());
          await __set({ eyeCaustics: 'off' });
          side.push({
            lighting,
            target: pupilDiameter(SCENE_LUX[lighting]),
            wanted: lens1.map(gain => gain * pupilDiameter(SCENE_LUX[lighting])),
            eyes,
            caustics: __apart(image, await __grab()),
          });
        }
        lab.pinFaceMotion(new Float32Array(16));
        __aim();
        // Vignettes : la scène retrouve ses pupilles et son image.
        await __set({ lighting: 'softbox' });
        await __rest();
        const before = await __grab(),
          portraits = [];
        await lab.captureLightingPreviews({
          signal: new AbortController().signal,
          presets: ['sun', 'evening'],
          height: 240,
          onPreview: id => portraits.push(id),
        });
        await __frames(20);
        const after = __apart(before, await __grab());
        // Retour exact. Les nœuds sont échangés : chaque bascule reconstruit le shader des deux yeux, aucun autre.
        const backs = [];
        await __set({ eyePupil: 'off' });
        const made = window.__made;
        for (const lighting of LIGHTS) {
          await __set({ lighting, eyePupil: 'eye-pupil-v1' });
          await __set({ eyePupil: 'off' });
          backs.push(__apart(base[lighting], await __grab()));
        }
        return { width, drawn, rows, lens, side, portraits, after, backs, made: window.__made - made };
      }, face);
      console.log(
        `— ${face} (${paint}) · iris de ${report.width.map(v => v.toFixed(0)).join(' et ')} px · pupille dessinée ${report.drawn.map(mm).join(' / ')} mm`,
      );
      for (const row of report.rows)
        console.log(
          `  ${row.lighting.padEnd(8)} ${mm(row.target)} mm · attendu à travers la cornée ${row.wanted.map(mm).join(' / ')} · mesuré ${row.eyes.map(e => mm(e.mm)).join(' / ')} (${row.eyes.map(e => e.held).join('/')} bords) · bord de l'iris ${row.rim}/255`,
        );
      // RAW=1 : diamètre lu dans chaque direction, pour trouver ce qui gêne la lecture.
      if (process.env.RAW)
        for (const row of report.rows) {
          console.log(`  ${row.lighting.padEnd(8)} bords par vue : ${row.views.join(' · ')}`);
          for (const eye of row.eyes)
            console.log(`  ${row.lighting.padEnd(8)}`, eye.edges.map(v => v.toFixed(1)).join(' '));
        }
      const near = (rows, most) =>
        rows.every(row => row.eyes.every((eye, i) => eye.clear && Math.abs(eye.mm - row.wanted[i]) <= most));
      say(near(report.rows, 0.25), `${face} · les deux pupilles ont la taille attendue, à 0,25 mm près`);
      say(
        report.rows.every(
          row => Math.abs(row.eyes[0].mm / row.wanted[0] - row.eyes[1].mm / row.wanted[1]) * row.target <= 0.2,
        ),
        `${face} · les deux yeux sont égaux, à 0,2 mm près`,
      );
      say(
        report.rows.every(row => row.rim <= 1),
        `${face} · bord de l'iris et blanc inchangés (${Math.max(...report.rows.map(row => row.rim))}/255)`,
      );
      const softbox = report.rows.find(row => row.lighting === 'softbox');
      for (const { exposureEV, eyes } of report.lens)
        console.log(`  exposition ${exposureEV} IL · ${eyes.map(e => mm(e.mm)).join(' / ')} mm`);
      say(
        report.lens.every(row => row.diameter === softbox.target),
        `${face} · l'exposition ne change pas la pupille (${report.lens.map(row => mm(row.diameter)).join(' et ')} mm)`,
      );
      for (const row of report.side)
        console.log(
          `  regard de côté, ${row.lighting} · ${mm(row.target)} mm · attendu à travers la cornée ${row.wanted.map(mm).join(' / ')} · mesuré ${row.eyes.map(e => mm(e.mm)).join(' / ')} (${row.eyes.map(e => e.held).join('/')} bords) · caustiques ${row.caustics}/255`,
        );
      say(
        near(report.side, 0.4) && report.side.every(row => row.caustics > 0),
        `${face} · regard de côté avec caustiques : tailles tenues à 0,4 mm près`,
      );
      say(
        report.portraits.length === 2 && report.after === 0,
        `${face} · vignettes d'éclairage : scène retrouvée (${report.after}/255)`,
      );
      say(
        report.backs.every(v => v === 0),
        `${face} · option éteinte : image d'origine au bit près (${Math.max(...report.backs)}/255 ; ${report.made / 6} pipelines d'œil par bascule)`,
      );
    }
    if (parts.includes('turn')) {
      const report = await page.evaluate(async () => {
        const lab = window.__makeupLab;
        await __set({ lighting: 'evening', exposureEV: 0, eyePupil: 'eye-pupil-v1' });
        await __rest();
        __aim();
        const run = async lighting => {
          lab.setOptions({ ...lab.options, lighting });
          const from = performance.now(),
            rows = [];
          do {
            const image = await __grab();
            rows.push({
              at: (performance.now() - from) / 1000,
              diameter: lab.pupils.diameter,
              eyes: __pupils(image).map(eye => eye.mm),
            });
          } while (lab.pupils.moving && performance.now() - from < 15_000);
          return rows;
        };
        const close = await run('sun'),
          open = await run('evening');
        for (let i = 0; i < 200 && !lab.snapshot.renderIdle; i++) await __frames(2);
        return { close, open, idle: lab.snapshot.renderIdle };
      });
      for (const [name, rows] of [
        ['fermeture', report.close],
        ['ouverture', report.open],
      ]) {
        const picked = rows.filter((_, i) => i % Math.ceil(rows.length / 7) === 0 || i === rows.length - 1);
        console.log(
          `  ${name} : ${picked.map(row => `${row.at.toFixed(1)} s ${row.eyes.map(mm).join('/')}`).join(' · ')}`,
        );
      }
      const steady = (rows, sign) => rows.every((row, i) => !i || sign * (row.diameter - rows[i - 1].diameter) >= 0),
        close = report.close.at(-1).at,
        open = report.open.at(-1).at;
      say(
        steady(report.close, -1) && steady(report.open, 1) && report.close.length > 4 && report.open.length > 8,
        `${face} · mouvement progressif, sans retour en arrière (${report.close.length} et ${report.open.length} images lues)`,
      );
      say(open > close * 1.5, `${face} · se ferme en ${close.toFixed(1)} s, s'ouvre en ${open.toFixed(1)} s`);
      const ends = [report.open.at(-1), report.close.at(-1)];
      say(
        ends.every(row => row.eyes.every(eye => Math.abs(eye - row.diameter) <= 0.25)),
        `${face} · aller-retour : ${ends[1].eyes.map(mm).join('/')} mm au soleil, ${ends[0].eyes.map(mm).join('/')} mm le soir`,
      );
      say(report.idle, `${face} · le rendu s'arrête quand les pupilles sont arrivées`);
    }
    if (parts.includes('cost')) {
      const load = loadavg()[0],
        cost = await page.evaluate(async () => {
          const lab = window.__makeupLab,
            { queue } = lab.renderer.backend.device,
            mid = list => list.toSorted((a, b) => a - b)[list.length >> 1],
            run = async () => {
              await queue.onSubmittedWorkDone();
              const from = performance.now();
              for (let i = 0; i < 12; i++) {
                lab.renderRequested = true;
                lab.lighting.render();
              }
              await queue.onSubmittedWorkDone();
              return (performance.now() - from) / 12;
            },
            off = [],
            on = [],
            again = [];
          await __set({ lighting: 'softbox' });
          for (let i = 0; i < 9; i++)
            for (const list of i % 2 ? [again, on, off] : [off, on, again]) {
              await __set({ eyePupil: list === on ? 'eye-pupil-v1' : 'off' });
              await __rest();
              list.push(await run());
            }
          return { off: mid(off), on: mid(on), again: mid(again) };
        });
      console.log(
        `  coût · éteint ${mm(cost.off)} · allumé ${mm(cost.on)} · éteint ${mm(cost.again)} ms · charge ${load.toFixed(1)}`,
      );
      if (load < 4) say(cost.on - (cost.off + cost.again) / 2 <= 0.8, `${face} · au plus 0,8 ms en gros plan`);
      else console.log('  coût non retenu : charge du Mac au-dessus de 4');
    }
    say(!errors.length, `${face} · aucune erreur ${errors.join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
