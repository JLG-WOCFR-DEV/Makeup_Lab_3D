// « Mon visage », essai : ce que les repères d'une photo disent de nos 26 curseurs. Nombres seulement :
// l'image du canevas va au lecteur de repères dans la page, elle n'est ni écrite ni regardée.
// Pour chaque visage : forme de repos, champ de chaque curseur aux 468 repères, puis des prises aux curseurs connus.
// FACES=makeup-neutral,ada  PROFILES=8  node scripts/photo-shape-collect.mjs <dossier>, puis scripts/photo-shape-fit.py <dossier>
import { mkdirSync, writeFileSync } from 'node:fs';
import { address, DESKTOP, interactive, launchStudio } from './studio-ui.mjs';
const out = process.argv[2],
  faces = (process.env.FACES ?? 'makeup-neutral').split(','),
  count = Number(process.env.PROFILES ?? 8),
  browser = await launchStudio();
mkdirSync(out, { recursive: true });
for (const face of faces) {
  const page = await browser.newPage(DESKTOP);
  page.on('pageerror', error => console.log('erreur', String(error).slice(0, 200)));
  await page.addInitScript(face => {
    localStorage.setItem('makeup-lab.welcome.v1', 'closed');
    localStorage.setItem('makeup-lab.face.v1', face);
    localStorage.setItem('makeup-lab.lighting.v1', JSON.stringify({ preset: 'clamshell' }));
  }, face);
  await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
  await interactive(page);
  await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
  const data = await page.evaluate(
    async ({ face, count, root }) => {
      const lab = window.__makeupLab,
        { surface, camera } = lab,
        canvas = lab.renderer.domElement,
        frames = n => new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())),
        { ALL_FACE_CONTROLS } = await import(`/@fs${root}/packages/domain/src/face-profile.ts`),
        { FaceLandmarker, FilesetResolver } = await import('/@id/@mediapipe/tasks-vision'),
        base = '/assets/photo-tryon',
        detector = await FaceLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${base}/wasm`), {
          baseOptions: { modelAssetPath: `${base}/face_landmarker.task`, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numFaces: 1,
        });
      lab.pinFaceMotion(new Float32Array(16));
      lab.setOptions({ ...lab.options, hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      await frames(20);
      // Chaque repère : son triangle et ses poids, cherchés une fois.
      const mesh = surface.paintMesh,
        { geometry } = mesh,
        uv1 = geometry.attributes.uv1,
        { index } = geometry,
        spots = [];
      for (let id = 0; id < 468; id++) {
        const u = surface.face.uv[id * 2],
          v = surface.face.uv[id * 2 + 1];
        let best = null;
        for (let t = 0; t < index.count && !best; t += 3) {
          const ids = [0, 1, 2].map(k => index.getX(t + k)),
            [a, b, c] = ids.map(i => [uv1.getX(i), 1 - uv1.getY(i)]);
          if ([a, b, c].some(p => p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1)) continue;
          const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
          if (Math.abs(den) < 1e-12) continue;
          const w0 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / den,
            w1 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / den,
            w = [w0, w1, 1 - w0 - w1];
          if (Math.min(...w) >= -1e-6) best = { ids, w };
        }
        // Contour hors de la bande de peinture : le sommet le plus proche, comme le studio.
        if (!best) {
          let near = Infinity;
          for (let i = 0; i < uv1.count; i++) {
            const x = uv1.getX(i),
              y = 1 - uv1.getY(i),
              d = (x - u) ** 2 + (y - v) ** 2;
            if (x < 0 || x > 1 || y < 0 || y > 1 || d >= near) continue;
            near = d;
            best = { ids: [i], w: [1], edge: Math.sqrt(d) };
          }
        }
        spots.push(best);
      }
      const Vector = camera.position.constructor,
        read = () => {
          const { position } = geometry.attributes,
            p = new Vector();
          mesh.updateMatrixWorld(true);
          return spots.flatMap(spot => {
            if (!spot) return [null, null, null];
            const sum = new Vector();
            spot.ids.forEach((i, k) => sum.addScaledVector(p.fromBufferAttribute(position, i), spot.w[k]));
            return sum.applyMatrix4(mesh.matrixWorld).toArray();
          });
        },
        ids = ALL_FACE_CONTROLS.map(c => c.id),
        apply = values =>
          surface.setFaceProfile({
            model: 'local-face-shape-v3',
            parameters: Object.fromEntries(ids.map((id, i) => [id, values[i]])),
          });
      const zero = ids.map(() => 0);
      apply(zero);
      const rest = read(),
        fields = ids.map((_, k) => {
          apply(zero.map((v, i) => (i === k ? 1 : 0)));
          return read().map((v, i) => (v === null ? null : v - rest[i]));
        });
      apply(zero);
      const seed = [...face].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
      let state = seed;
      const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
      };
      const profiles = [zero, ...Array.from({ length: count }, () => ids.map(() => 1.4 * random() - 0.7))],
        VIEWS = { front: [0, 0, 60], left: [30, 0, 60], right: [-30, 0, 60], up: [0, 15, 60], selfie: [0, 0, 32] },
        shots = [],
        photo = document.createElement('canvas');
      photo.width = photo.height = 1024;
      const context = photo.getContext('2d', { willReadFrequently: true });
      for (const [n, values] of profiles.entries()) {
        apply(values);
        const truth = read(),
          centre = [0, 1, 2].map(k => (truth[1 * 3 + k] + truth[168 * 3 + k]) / 2);
        for (const [view, [yaw, pitch, distance]] of Object.entries(VIEWS)) {
          const a = (yaw * Math.PI) / 180,
            b = (pitch * Math.PI) / 180;
          lab.controls.enabled = false;
          camera.clearViewOffset();
          camera.fov = view === 'selfie' ? 60 : 35;
          lab.controls.target.set(...centre);
          camera.position.set(
            centre[0] + distance * Math.sin(a) * Math.cos(b),
            centre[1] + distance * Math.sin(b),
            centre[2] + distance * Math.cos(a) * Math.cos(b),
          );
          camera.lookAt(...centre);
          camera.updateProjectionMatrix();
          await frames(2);
          const place = await new Promise(done =>
            requestAnimationFrame(now => {
              camera.clearViewOffset();
              camera.updateMatrixWorld(true);
              lab.renderRequested = true;
              lab.frame(now);
              const side = Math.min(canvas.width, canvas.height),
                x = (canvas.width - side) / 2,
                y = (canvas.height - side) / 2;
              context.drawImage(canvas, x, y, side, side, 0, 0, 1024, 1024);
              const m = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
              done({
                m: m.toArray(),
                aspect: canvas.width / canvas.height,
                side: side / canvas.height,
                at: camera.position.toArray(),
              });
            }),
          );
          const found = detector.detect(photo).faceLandmarks[0];
          shots.push({
            profile: n,
            view,
            fov: camera.fov,
            ...place,
            seen: found ? found.slice(0, 478).flatMap(p => [p.x, p.y, p.z]) : null,
          });
        }
        shots.at(-1).truth = truth;
      }
      detector.close();
      return { face, edges: spots.map(s => s.edge ?? 0), ids, rest, fields, profiles, shots };
    },
    { face, count, root: process.cwd() },
  );
  // Repère projeté contre repère lu, en part de la hauteur d'image : l'écart de placement entre les deux.
  const at = (m, p) => {
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [0, 1].map(k => (m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]) / w);
  };
  const line = Object.fromEntries(
    data.shots.slice(0, 5).map(shot => {
      if (!shot.seen) return [shot.view, 'aucun visage'];
      const gaps = [];
      for (let i = 0; i < 468; i++) {
        if (data.rest[i * 3] === null) continue;
        const p = at(shot.m, data.rest.slice(i * 3, i * 3 + 3)),
          x = (p[0] * shot.aspect) / 2 + 0.5,
          y = 0.5 - p[1] / 2;
        gaps.push(Math.hypot(x - shot.seen[i * 3], y - shot.seen[i * 3 + 1]));
      }
      gaps.sort((a, b) => a - b);
      return [shot.view, (gaps[gaps.length >> 1] * 100).toFixed(2) + ' %'];
    }),
  );
  writeFileSync(`${out}/${face}.json`, JSON.stringify(data));
  console.log(
    face,
    'repères du bord',
    data.edges.filter(Boolean).length,
    'au plus',
    Math.max(...data.edges).toFixed(3),
    'prises',
    data.shots.filter(s => s.seen).length,
    '/',
    data.shots.length,
    JSON.stringify(line),
  );
  await page.close();
}
await browser.close();
