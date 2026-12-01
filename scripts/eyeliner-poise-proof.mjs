// Profil éphémère du studio Vite. Aucun accès à l'étude de l'utilisateur.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_BIN ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const url = new URL('/eyeliner-proof.html', process.env.PROOF_URL ?? 'http://localhost:5194');
  url.search = process.env.PROOF_QUERY ?? '';
  await page.route(url.href, route =>
    route.fulfill({
      contentType: 'text/html',
      body: `
    <style>body{margin:0}#stage{width:900px;height:700px}</style><div id="stage"></div><canvas id="atlas" hidden></canvas>
    <script type="module">
      import { Studio } from '/src/studio.ts';
      import { applicationKit } from '/src/kit.ts';
      const kit = applicationKit(['eyeliner-creme-noir']);
      const studio = new Studio(document.querySelector('#stage'), document.querySelector('#atlas'), {
        productId: kit[0].id, tool:'deposit', radius:.006, pressure:.65, before:false, view:'material',
        lighting:'ringlight', hairStyle:'none', brows:'none', faceMotion:{enabled:true, intensity:1, eyeSteps:true, eyes:'auto'}
      }, () => {});
      try {
        await studio.init(); await studio.setKit(kit); window.__makeupLab = studio;
      } catch (e) { window.setupError = String(e); }
    </script>`,
    }),
  );
  await page.goto(url.href);
  await page.waitForFunction(() => window.setupError || window.__makeupLab, null, { timeout: 180000 });
  const setupError = await page.evaluate(() => window.setupError || window.__makeupLab.diagnostics().error);
  assert.equal(setupError, null);
  const result = await page.evaluate(async () => {
    const s = window.__makeupLab,
      canvas = s.renderer.domElement;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const until = async (label, condition) => {
      const start = performance.now();
      while (!condition()) {
        if (s.diagnostics().error || performance.now() - start > 90000)
          throw Error(label + ': ' + (s.diagnostics().error ?? 'délai dépassé'));
        await wait(25);
      }
    };
    await until('trousse eyeliner', () => s.getProducts().some(p => s.productSource(p.id) === 'eyeliner-creme-noir'));
    const liner = s.getProducts().find(p => s.productSource(p.id) === 'eyeliner-creme-noir');
    s.setOptions({
      ...s.options,
      productId: liner.id,
      tool: 'deposit',
      radius: 0.006,
      brush: 'liner',
      brushUnlimited: false,
      faceTarget: 'all',
      hairStyle: 'none',
      graphics: 'high',
      faceMotion: { enabled: true, eyeSteps: true, intensity: 1, eyes: 'auto', lipFinish: true },
      jewelryMotion: true,
      jewelry: { ...s.options.jewelry, model: 'face-jewelry-v2', slots: { leftLobe1: 'atelier-pearl-chain' } },
    });
    if (s.simulationPlaying) s.toggleSimulation();
    const eye = s.surface.root.localToWorld(s.surface.shapeAnchor(33).lerp(s.surface.shapeAnchor(133), 0.5));
    s.controls.target.copy(eye);
    s.camera.position.copy(eye);
    s.camera.position.z += s.controls.minDistance;
    s.controls.update();
    const rect = canvas.getBoundingClientRect();
    const xy = v => {
      const p = v.clone().project(s.camera);
      return [rect.left + ((p.x + 1) * rect.width) / 2, rect.top + ((1 - p.y) * rect.height) / 2];
    };
    canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
    const move = (type, point, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'mouse',
          clientX: point[0],
          clientY: point[1],
          button: 0,
          buttons,
          bubbles: true,
        }),
      );
    move('pointermove', xy(eye));
    await until('paupière fermée', () => s.faceDirector.weights[1] > 0.999 && s.diagnostics().interactive);
    // Cherche un segment entièrement sur la peau maquillable au bord de l'œil.
    const center = xy(eye);
    const region = p => {
      const h = s.hit(...p);
      return h && s.contactRegion(s.surface.paintUV(h));
    };
    let points;
    for (let dy = 0; dy >= -55; dy -= 2) {
      const line = Array.from({ length: 11 }, (_, i) => [
        Math.round(center[0]) - 15 + i * 3,
        Math.round(center[1]) + dy,
      ]);
      if (line.every(p => region(p).endsWith('Eyelid'))) {
        points = line;
        break;
      }
    }
    if (!points) throw Error('Aucun segment de paupière maquillable au zoom maximal');
    move('pointermove', points[0]);
    await until('allocation', () => !s.layerJob && s.diagnostics().interactive);
    const initial = await s.captureProject();
    const fields = async project => {
      const hash = async view =>
        [...new Uint8Array(await crypto.subtle.digest('SHA-256', view))]
          .map(n => n.toString(16).padStart(2, '0'))
          .join('');
      return [await hash(project.checkpoint.scalar), await hash(project.checkpoint.material)];
    };
    const neutralFields = await fields(initial);
    const hit = s.hit(...points[0]),
      vertex = hit.face.a,
      mesh = hit.object;
    const mark = () => xy(mesh.localToWorld(mesh.getVertexPosition(vertex, mesh.position.clone())));
    const pose = s.faceDirector.weights.slice(),
      headPosition = s.headPoise.position.clone(),
      headRotation = s.headPoise.quaternion.clone();
    let drift = 0;
    async function draw() {
      const start = performance.now();
      const sample = (type, point, elapsed, buttons) => {
        Object.defineProperty(performance, 'now', { configurable: true, value: () => start + elapsed });
        try {
          move(type, point, buttons);
        } finally {
          delete performance.now;
        }
      };
      const origin = mark();
      sample('pointerdown', points[0], 0, 1);
      for (let i = 1; i < points.length; i++) {
        await new Promise(requestAnimationFrame);
        const p = mark();
        drift = Math.max(drift, Math.hypot(p[0] - origin[0], p[1] - origin[1]));
        sample('pointermove', points[i], i * 25, 1);
      }
      sample('pointerup', points.at(-1), points.length * 25, 0);
      return s.captureProject();
    }
    const first = await draw();
    const firstFields = await fields(first);
    const piece = s.surface.jewelry.root.getObjectByName('pendant_leftLobe1'),
      bead = piece.children[0];
    move('pointerleave', [0, 0]);
    const motion = [];
    const begin = s.faceClock.seconds;
    const chainRest = piece.quaternion.clone(),
      beadRest = bead.quaternion.clone();
    await until('reprise du regard et de la tête', () => {
      motion.push({
        t: s.faceClock.seconds - begin,
        gaze: s.faceDirector.horizontalGaze,
        yaw: s.headPoise.rotation.y,
        chain: piece.quaternion.angleTo(chainRest),
        bead: bead.quaternion.angleTo(beadRest),
      });
      return s.faceClock.seconds - begin > 2.8;
    });
    const afterFields = await fields(await s.captureProject());
    await s.load(first.look);
    const replayedFields = await fields(await s.captureProject());
    await s.loadProject(initial);
    s.pinFaceMotion(pose);
    s.headPoise.quaternion.copy(headRotation);
    s.headPoise.position.copy(headPosition);
    s.headPoise.updateMatrixWorld(true);
    const second = await draw();
    // Premier contact tactile sans survol, pendant la transition vers les yeux fermés.
    s.pinFaceMotion(null);
    const touch = type =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 13,
          pointerType: 'touch',
          clientX: points[0][0],
          clientY: points[0][1],
          button: 0,
          buttons: type === 'pointerdown' ? 1 : 0,
          bubbles: true,
        }),
      );
    touch('pointerdown');
    // work-pose-v1 : l'appui reçu pendant la transition attend la pose ; la peau ne bouge plus ensuite.
    await until('pose de travail', () => !s.poseGate && !(s.pendingStroke?.buffering ?? s.touchSamples));
    const touchOrigin = mark();
    let touchDrift = 0;
    for (let i = 0; i < 8; i++) {
      await new Promise(requestAnimationFrame);
      const p = mark();
      touchDrift = Math.max(touchDrift, Math.hypot(p[0] - touchOrigin[0], p[1] - touchOrigin[1]));
    }
    touch('pointerup');
    const gazeAt = motion.find(row => Math.abs(row.gaze) > 0.02)?.t;
    const headAt = motion.find(row => Math.abs(row.yaw) > 0.0001)?.t;
    const samples = project => project.look.strokes.map(stroke => stroke.samples);
    return {
      backend: s.diagnostics().backend,
      painting: s.diagnostics().paintingBackend,
      zoom: s.camera.position.distanceTo(s.controls.target),
      drift,
      touchDrift,
      touchClosure: s.faceDirector.weights[1],
      gazeAt,
      headAt,
      points: samples(first).flat().length,
      equalSamples: JSON.stringify(samples(first)) === JSON.stringify(samples(second)),
      materialCells: first.checkpoint.material.reduce(
        (count, value, index) => count + Number(index % 4 === 0 && value > 0),
        0,
      ),
      deposited: firstFields[1] !== neutralFields[1],
      firstFields,
      secondFields: await fields(second),
      afterFields,
      replayedFields,
      peak: Object.fromEntries(
        ['gaze', 'yaw', 'chain', 'bead'].map(key => [key, Math.max(...motion.map(row => Math.abs(row[key])))]),
      ),
      error: s.diagnostics().error,
    };
  });
  console.log(JSON.stringify(result, null, 2));
  assert.deepEqual(errors, []);
  assert.equal(result.error, null);
  assert.ok(result.points >= 5 && result.deposited && result.equalSamples);
  assert.equal(result.drift, 0);
  assert.equal(result.touchDrift, 0);
  assert.equal(result.touchClosure, 1);
  assert.ok(result.headAt > result.gazeAt);
  assert.deepEqual(result.firstFields, result.secondFields);
  assert.deepEqual(result.firstFields, result.afterFields);
  assert.deepEqual(result.firstFields, result.replayedFields);
  assert.ok(result.materialCells > 0);
  for (const value of Object.values(result.peak)) assert.ok(value > 0.00001);
} finally {
  await browser.close();
}
