// Pose de travail, perle, cheveux et contacts : mesures sur le vrai Studio, profil éphémère, aucune étude lue ni écrite.
// node scripts/makeup-poise-bench.mjs <dossier de sortie> [resume,glance,pearl,hair,shadow,contact]   PROOF_URL, PROOF_QUERY facultatifs
// Le temps est simulé (Studio.frame à pas fixe) : la charge du Mac ne change ni les positions ni les compteurs.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = process.argv[2] ?? 'output/makeup-poise',
  wanted = (process.argv[3] ?? 'resume,glance,pearl,hair,shadow,contact').split(',');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_BIN ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
const report = { date: new Date().toISOString() };
async function open(size, options = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
  page.setDefaultTimeout(600000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const url = new URL('/makeup-poise.html', process.env.PROOF_URL ?? 'http://localhost:5194');
  url.search = process.env.PROOF_QUERY ?? '';
  await page.route(url.href, route =>
    route.fulfill({
      contentType: 'text/html',
      body: `
    <style>body{margin:0}#stage{width:${size[0]}px;height:${size[1]}px}</style><div id="stage"></div><canvas id="atlas" hidden></canvas>
    <script type="module">
      import { Studio } from '/src/studio.ts';
      import { applicationKit } from '/src/kit.ts';
      const kit = applicationKit(['eyeliner-creme-noir']);
      const studio = new Studio(document.querySelector('#stage'), document.querySelector('#atlas'), {
        productId: kit[0].id, tool:'deposit', radius:.006, pressure:.65, before:false, view:'material', brush:'liner', faceTarget:'all',
        lighting:'ringlight', hairStyle:'none', brows:'none', graphics:'high', hairShading:'hair-shading-v15', jewelryMotion:true, hairMotion:false,
        faceMotion:{enabled:true, intensity:1, eyeSteps:true, lipFinish:true, eyes:'auto'}, ...${JSON.stringify(options)} }, () => {});
      try { await studio.init(); await studio.setKit(kit); window.s = studio; } catch (e) { window.setupError = String(e); }
    </script>`,
    }),
  );
  await page.goto(url.href);
  await page
    .waitForFunction(() => window.setupError || window.s, null, { timeout: 180000 })
    .catch(e => {
      throw Error(errors.join(' | ') || e.message);
    });
  const bad = await page.evaluate(() => window.setupError || window.s.diagnostics().error);
  if (bad) throw Error(bad);
  await page.evaluate(() => {
    const s = window.s;
    window.wait = ms => new Promise(r => setTimeout(r, ms));
    window.until = async (label, test) => {
      const t = performance.now();
      while (!test()) {
        if (s.diagnostics().error || performance.now() - t > 240000) throw Error(label + ' ' + s.diagnostics().error);
        await wait(20);
      }
    };
    // Boucle pilotée : 60 images par seconde simulée.
    s.renderer.setAnimationLoop(null);
    window.T = performance.now();
    window.step = async (n = 1) => {
      for (let i = 0; i < n; i++) {
        T += 1000 / 60;
        s.frame(T);
        await new Promise(r => setTimeout(r, 0));
        if (s.shaderPreparation) await s.shaderPreparation;
      }
    };
    window.settle = async () => {
      await until('repos', () => {
        if (!s.shaderPreparation && !s.layerJob) s.frame((T += 1000 / 60));
        return !s.layerJob && !s.shaderPreparation && !s.needsShaderPreparation && s.diagnostics().interactive;
      });
    };
    window.projectPoint = v => {
      const r = s.renderer.domElement.getBoundingClientRect(),
        p = v.clone().project(s.camera);
      return [r.left + ((p.x + 1) * r.width) / 2, r.top + ((1 - p.y) * r.height) / 2];
    };
    window.world = o => {
      o.updateWorldMatrix(true, false);
      return o.getWorldPosition(s.camera.position.clone());
    };
    if (s.simulationPlaying) s.toggleSimulation();
    const c = s.renderer.domElement;
    c.setPointerCapture = c.releasePointerCapture = () => {};
    window.send = (type, p, o = {}) =>
      c.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'mouse',
          clientX: p[0],
          clientY: p[1],
          button: 0,
          buttons: type === 'pointerdown' ? 1 : 0,
          bubbles: true,
          pressure: 0.6,
          ...o,
        }),
      );
    window.lid = () => {
      const w = s.faceDirector.weights;
      return 0.55 * w[0] + 0.45 * w[1];
    };
    window.pickLiner = () => {
      const p = s.getProducts().find(p => s.productSource(p.id) === 'eyeliner-creme-noir');
      s.setOptions({ ...s.options, productId: p.id });
    };
  });
  return { page, errors };
}
async function video(page, name, fps = 60) {
  const frames = await page.evaluate(() => window.shots?.splice(0) ?? []);
  if (!frames.length) return;
  const dir = `${out}/${name}`;
  mkdirSync(dir, { recursive: true });
  frames.forEach((f, i) =>
    writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(f.split(',')[1], 'base64')),
  );
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(fps),
    '-i',
    `${dir}/%04d.jpg`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '16',
    `${out}/${name}.mp4`,
  ]);
  execFileSync('rm', ['-r', dir]);
}
if (wanted.includes('resume')) {
  const { page, errors } = await open([900, 700]);
  report.resume = await page.evaluate(async () => {
    pickLiner();
    await settle();
    const eye = s.surface.root.localToWorld(s.surface.shapeAnchor(33).lerp(s.surface.shapeAnchor(133), 0.5));
    s.controls.target.copy(eye);
    s.camera.position.copy(eye);
    s.camera.position.z += s.controls.minDistance;
    s.controls.update();
    const centre = projectPoint(eye);
    send('pointermove', centre);
    await step(60);
    await settle();
    const region = p => {
      const h = s.hit(...p);
      return h && s.contactRegion(s.surface.paintUV(h));
    };
    let line = null;
    for (let dy = 0; dy >= -60 && !line; dy -= 2) {
      const l = Array.from({ length: 11 }, (_, i) => [centre[0] - 15 + i * 3, centre[1] + dy]);
      if (l.every(p => region(p).endsWith('Eyelid'))) line = l;
    }
    send('pointermove', line[0]);
    await step(30);
    await settle();
    const hit = s.hit(...line[0]),
      mesh = hit.object,
      vertex = hit.face.a;
    const mark = () => projectPoint(mesh.localToWorld(mesh.getVertexPosition(vertex, mesh.position.clone())));
    const reference = mark(),
      rows = [];
    const away = async frames => {
      send('pointerleave', [0, 0]);
      await step(frames);
    };
    async function touch(label, type = 'mouse', hold = true) {
      const before = s.look.strokes.length,
        pressed = mark(),
        o = { pointerType: type };
      send('pointerdown', line[0], o);
      let drift = 0,
        first = null,
        origin = null,
        frames = 0;
      const observe = () => {
        const n = s.look.strokes.length > before || s.heldSamples.length;
        if (n && first === null) {
          first = lid();
          origin = mark();
        } else if (origin) {
          const p = mark();
          drift = Math.max(drift, Math.hypot(p[0] - origin[0], p[1] - origin[1]));
        }
      };
      observe();
      for (let i = 1; i < line.length; i++) {
        await step(2);
        frames += 2;
        observe();
        send('pointermove', line[i], { ...o, buttons: 1 });
        observe();
      }
      send('pointerup', line.at(-1), o);
      observe();
      await settle();
      const at = origin ?? pressed;
      rows.push({
        label,
        type,
        strokes: s.look.strokes.length - before,
        closureAtFirstSample: first,
        driftDuringDeposit: drift,
        offsetFromReference: Math.hypot(at[0] - reference[0], at[1] - reference[1]),
        yaw: s.headPoise.rotation.y,
      });
      if (type !== 'mouse' && hold) send('pointerleave', line.at(-1), o);
    }
    for (const type of ['mouse', 'pen', 'touch']) {
      await away(240);
      send('pointermove', line[0], { pointerType: type === 'touch' ? 'mouse' : type });
      await touch(type + ' premier appui immédiat', type);
      for (const ms of [200, 350, 600, 2000]) {
        await step(Math.round(ms * 0.06));
        await touch(`pause ${ms} ms`, type);
      }
      await away(180);
      send('pointermove', line[0]);
      await step(8);
      await touch('retour après 3 s, appui à 130 ms', type);
      await step(120);
      await touch('pause 2 s', type);
    }
    return {
      rows,
      error: s.diagnostics().error,
      backend: s.diagnostics().backend,
      painting: s.diagnostics().paintingBackend,
    };
  });
  report.resume.errors = errors;
  await page.close();
}
if (wanted.includes('glance')) {
  const { page, errors } = await open([900, 700]);
  report.glance = await page.evaluate(async () => {
    pickLiner();
    await settle();
    const liner = s.options.productId,
      out = {};
    const motion = s.paintingFace ?? s;
    const eye = s.surface.root.localToWorld(s.surface.shapeAnchor(33).lerp(s.surface.shapeAnchor(133), 0.5));
    s.controls.target.copy(eye);
    s.camera.position.copy(eye);
    s.camera.position.z += s.controls.minDistance;
    s.controls.update();
    const centre = projectPoint(eye);
    send('pointermove', centre);
    await step(60);
    await settle();
    const region = p => {
      const h = s.hit(...p);
      return h && s.contactRegion(s.surface.paintUV(h));
    };
    let line = null;
    for (let dy = 0; dy >= -60 && !line; dy -= 2) {
      const l = [0, 4, 8].map(x => [centre[0] - 4 + x, centre[1] + dy]);
      if (l.every(p => region(p).endsWith('Eyelid'))) line = l;
    }
    send('pointermove', line[0]);
    await step(30);
    await settle();
    const stroke = async (type = 'mouse') => {
      send('pointermove', line[0], { pointerType: type });
      await step(40);
      await settle();
      send('pointerdown', line[0], { pointerType: type });
      await step(8);
      send('pointermove', line[1], { pointerType: type, buttons: 1 });
      await step(2);
      send('pointermove', line[2], { pointerType: type, buttons: 1 });
      await step(2);
    };
    const end = (type = 'mouse') => send('pointerup', line[2], { pointerType: type });
    const calls = { n: 0 },
      real = s.faceDirector.glanceAfterStroke;
    s.faceDirector.glanceAfterStroke = function (i) {
      calls.n++;
      return real.call(this, i);
    };
    const run = async (name, during) => {
      calls.n = 0;
      await during();
      send('pointerleave', [0, 0]);
      await settle();
      await step(240);
      out[name] = { glances: calls.n, pending: motion.glancePending, closure: lid() };
      s.setOptions({ ...s.options, tool: 'deposit', productId: liner });
      await settle();
    };
    const strokes = () => s.look.strokes.length;
    await run('dépôt', async () => {
      await stroke();
      end();
    });
    await run('estompe', async () => {
      s.setOptions({ ...s.options, tool: 'smudge' });
      await stroke();
      end();
    });
    await run('gomme', async () => {
      s.setOptions({ ...s.options, tool: 'erase' });
      await stroke();
      end();
    });
    await run('dépôt puis estompe', async () => {
      await stroke();
      end();
      s.setOptions({ ...s.options, tool: 'smudge' });
      await stroke();
      end();
    });
    await run('annulation', async () => {
      await stroke();
      end();
      await settle();
      await s.undo();
    });
    await run('geste interrompu', async () => {
      await stroke();
      send('pointercancel', line[2]);
    });
    await run('changement d’outil', async () => {
      await stroke();
      end();
      await settle();
      s.setOptions({ ...s.options, tool: 'orbit' });
    });
    await run('pointe près de l’œil', async () => {
      await stroke();
      end();
      await step(180);
      out['pendant la présence'] = { glances: calls.n, closure: lid() };
      motion.glancePending = false;
    });
    await run('second doigt', async () => {
      await stroke('touch');
      s.renderer.domElement.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 21,
          pointerType: 'touch',
          clientX: 100,
          clientY: 100,
          bubbles: true,
        }),
      );
      for (const id of [7, 21])
        s.renderer.domElement.dispatchEvent(
          new PointerEvent('pointerup', { pointerId: id, pointerType: 'touch', bubbles: true }),
        );
    });
    send('pointermove', [5, 5]);
    await step(120);
    await stroke('touch');
    end('touch');
    send('pointerleave', line[2], { pointerType: 'touch' });
    calls.n = 0;
    await step(300);
    out['tactile, étape conservée'] = { glances: calls.n, closure: lid(), pending: motion.glancePending };
    s.setOptions({ ...s.options, productId: s.getProducts().find(p => p.id !== liner)?.id ?? 'autre' });
    await settle();
    await step(240);
    out['tactile, sortie de l’étape'] = { glances: calls.n, closure: lid(), pending: motion.glancePending };
    return { out, strokes: strokes(), error: s.diagnostics().error };
  });
  report.glance.errors = errors;
  await page.close();
}
if (wanted.includes('pearl')) {
  const { page, errors } = await open([1280, 900]);
  report.pearl = {};
  for (const framing of ['habituel', 'gros plan'])
    for (const head of ['fixe', 'animée']) {
      const key = `${framing}, tête ${head}`;
      report.pearl[key] = await page.evaluate(
        async ([framing, head]) => {
          pickLiner();
          s.setOptions({
            ...s.options,
            jewelry: { ...s.options.jewelry, model: 'face-jewelry-v2', slots: { leftLobe1: 'atelier-pearl-chain' } },
          });
          await settle();
          s.view('front');
          s.controls.update();
          const follow = Object.getPrototypeOf(s.headPoise).followGaze;
          s.headPoise.followGaze = head === 'fixe' ? () => {} : follow;
          const piece = s.surface.jewelry.pieces.get('leftLobe1'),
            chain = piece.pendant,
            bead = piece.pearl.mesh;
          const eye = s.surface.root.localToWorld(s.surface.shapeAnchor(33).lerp(s.surface.shapeAnchor(133), 0.5));
          const lobe = world(piece.mesh);
          if (framing === 'gros plan') {
            s.controls.target.copy(lobe);
            s.camera.position.copy(lobe).add(eye.clone().set(Math.sign(lobe.x) * 7, 0, 12));
            s.controls.update();
          }
          // Geste réel : dépôt sur la paupière depuis la vue de face, puis retrait du pinceau.
          const camera = s.camera.position.clone(),
            target = s.controls.target.clone();
          s.view('front');
          s.controls.update();
          const p = projectPoint(eye);
          send('pointermove', p);
          await step(60);
          await settle();
          let y = p[1];
          for (let d = 0; d < 40; d += 1) {
            const h = s.hit(p[0], p[1] - d);
            if (h && s.contactRegion(s.surface.paintUV(h)).endsWith('Eyelid')) {
              y = p[1] - d;
              break;
            }
          }
          send('pointermove', [p[0], y]);
          await step(20);
          await settle();
          send('pointerdown', [p[0], y]);
          await step(4);
          send('pointermove', [p[0] + 3, y], { buttons: 1 });
          await step(4);
          send('pointerup', [p[0] + 3, y]);
          const strokes = s.look.strokes.length;
          if (framing === 'gros plan') {
            s.controls.target.copy(target);
            s.camera.position.copy(camera);
            s.controls.update();
          }
          send('pointerleave', [0, 0]);
          const scale = s.surface.jewelry.avatarRoot.getWorldScale(lobe.clone()).x,
            rows = [];
          window.shots = [];
          const sphere = bead.geometry.boundingSphere;
          let seen = 0;
          const limit = piece.pearl.limit ?? 0.044;
          for (let i = 0; i < 330; i++) {
            T += 1000 / 60;
            s.frame(T);
            if (i >= 80 && i < 300) shots.push(s.renderer.domElement.toDataURL('image/jpeg', 0.9));
            await wait(0);
            if (s.shaderPreparation) await s.shaderPreparation;
            const a = projectPoint(world(piece.mesh)),
              tip = bead.localToWorld(sphere.center.clone()),
              b = projectPoint(tip),
              c = projectPoint(world(bead));
            rows.push({
              t: i / 60,
              lobe: a,
              pearl: [b[0] - a[0], b[1] - a[1]],
              joint: [b[0] - c[0], b[1] - c[1]],
              yaw: s.headPoise.rotation.y,
              angle: bead.quaternion.angleTo(piece.pearl.fit?.rotation ?? bead.quaternion.clone().identity()),
            });
          }
          const span = k => {
            const x = rows.slice(80).map(r => r[k][0]),
              y = rows.slice(80).map(r => r[k][1]);
            return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)];
          };
          // Course résiduelle : la perle bouge encore quand la tête a fini de tourner.
          const speed = rows.map((r, i) => (i ? Math.abs(r.yaw - rows[i - 1].yaw) : 0)),
            moving = speed.map((v, i) => (v > 5e-5 ? i : 0)),
            first = moving.find(v => v > 0) ?? 0;
          // Course après l'arrêt de la tête (moins de 0,06° par seconde) : dernier instant où le bijou est encore à plus de 4 % de son amplitude.
          const stopped = rows.reduce((last, r, i) => (i && Math.abs(r.yaw - rows[i - 1].yaw) > 2e-5 ? i : last), 0);
          const tail = k => {
            const end = rows.at(-1)[k],
              amount = Math.max(...rows.slice(80).map(r => Math.hypot(r[k][0] - end[0], r[k][1] - end[1])));
            return (
              rows.reduce(
                (last, r, i) => (Math.hypot(r[k][0] - end[0], r[k][1] - end[1]) > 0.04 * amount ? i : last),
                0,
              ) / 60
            );
          };
          return {
            strokes,
            headStop: stopped / 60,
            chainStop: tail('pearl'),
            jointStop: tail('joint'),
            pixelsPerMillimetre: Math.hypot(
              ...projectPoint(lobe.clone().add(eye.clone().set(scale * 0.001, 0, 0))).map(
                (v, i) => v - projectPoint(lobe)[i],
              ),
            ),
            lobeSpan: span('lobe'),
            pearlVersusLobe: span('pearl'),
            pearlVersusChain: span('joint'),
            headStart: first / 60,
            yawPeak: (Math.max(...rows.map(r => Math.abs(r.yaw))) * 180) / Math.PI,
            atLimit: rows.slice(80).filter(r => r.angle > limit * 0.98).length / 250,
            jointDegrees: (Math.max(...rows.map(r => r.angle)) * 180) / Math.PI,
            rows: rows.filter((_, i) => i % 3 === 0),
          };
        },
        [framing, head],
      );
      await video(page, `perle-${framing.replace(' ', '-')}-tete-${head === 'fixe' ? 'fixe' : 'animee'}`);
    }
  report.pearl.errors = errors;
  await page.close();
}
if (wanted.includes('hair')) {
  const { page, errors } = await open([1920, 1080], { hairStyle: 'long-side-waves', hairShading: 'hair-shading-v15' });
  report.hair = {};
  // « historique coupé » reproduit l'état antérieur : toute rotation de tête effaçait l'histoire des cheveux.
  for (const scene of [
    'tête fixe',
    'tête animée, mèches animées, historique coupé',
    'tête animée',
    'tête animée, mèches animées',
    'tête animée, pendante',
  ]) {
    report.hair[scene] = await page.evaluate(async scene => {
      s.setOptions({
        ...s.options,
        hairMotion: scene.includes('mèches'),
        jewelry: {
          ...s.options.jewelry,
          model: 'face-jewelry-v2',
          slots: { leftLobe1: scene.includes('pendante') ? 'atelier-pearl-chain' : 'none' },
        },
      });
      await until('coiffure', () => s.surface.hairStyle === 'long-side-waves' && !s.surface.hairLoading);
      s.view('front');
      s.controls.update();
      await settle();
      await step(120);
      await settle();
      const stepFace = Object.getPrototypeOf(s).stepFace,
        turn = Object.getPrototypeOf(s.headPoise).turn;
      // Même trajectoire imposée aux deux versions : 0,65° en 0,7 s, tenue, retour.
      let frame = 0;
      const yaw = t =>
        ((0.65 * Math.PI) / 180) *
        (t < 0.7
          ? 0.5 - 0.5 * Math.cos((Math.PI * t) / 0.7)
          : t < 1.4
            ? 1
            : t < 2.1
              ? 0.5 + 0.5 * Math.cos((Math.PI * (t - 1.4)) / 0.7)
              : 0);
      s.stepFace = scene === 'tête fixe' ? () => {} : () => turn.call(s.headPoise, yaw(frame / 60));
      const shadow = s.lighting.shadowCache,
        deep = s.hairShadow,
        state = s.lighting.cameraState;
      const base = { updates: shadow.updates, deep: deep.renderedPasses };
      const small = document.createElement('canvas');
      small.width = 480;
      small.height = 270;
      const g = small.getContext('2d', { willReadFrequently: true });
      const follow = Object.getPrototypeOf(state).step;
      let last = '';
      delete state.step;
      if (scene.includes('coupé'))
        state.step = function (...a) {
          const v = follow.apply(this, a),
            key = [...(a[3]?.elements ?? [])].join();
          const changed = last && key !== last;
          last = key;
          return changed ? 0 : v;
        };
      const history = [],
        weights = [],
        cost = [];
      let flicker = 0,
        count = 0;
      window.shots = [];
      const device = s.renderer.backend.device;
      for (frame = 0; frame < 150; frame++) {
        const start = performance.now();
        T += 1000 / 60;
        s.frame(T);
        // La toile WebGPU n'est lisible que dans la tâche qui l'a dessinée.
        g.drawImage(s.renderer.domElement, 700, 500, 480, 270, 0, 0, 480, 270);
        await device?.queue.onSubmittedWorkDone();
        cost.push(performance.now() - start);
        await wait(0);
        if (s.shaderPreparation) await s.shaderPreparation;
        weights.push(s.lighting.hairResolve[0].weight.value);
        // Gros plan net sur les longueurs : la moyenne d'une image réduite masquerait le scintillement.
        const d = g.getImageData(0, 0, 480, 270).data;
        history.push(
          Float32Array.from(
            { length: 480 * 270 },
            (_, i) => 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2],
          ),
        );
        if (history.length > 3) history.shift();
        if (history.length === 3 && frame > 4) {
          let e = 0;
          for (let i = 0; i < 480 * 270; i++) {
            const v = history[2][i] - 2 * history[1][i] + history[0][i];
            e += v * v;
          }
          flicker += Math.sqrt(e / (480 * 270));
          count++;
        }
      }
      s.stepFace = stepFace;
      s.headPoise.rest();
      cost.sort((a, b) => a - b);
      return {
        headShadowUpdates: shadow.updates - base.updates,
        hairShadowPasses: deep.renderedPasses - base.deep,
        framesWithoutHistory: weights.filter(w => w === 0).length,
        frames: weights.length,
        secondDifferenceRMS: flicker / count,
        msMedian: cost[75],
        msP95: cost[142],
        msMax: cost[149],
      };
    }, scene);
  }
  report.hair.load = execFileSync('uptime').toString().trim().split('load averages:')[1];
  report.hair.errors = errors;
  await page.close();
}
if (wanted.includes('shadow')) {
  // Tête tournée de 3° : l'image avec les ombres conservées doit égaler celle dont les ombres sont refaites.
  const { page, errors } = await open([900, 700], {
    hairStyle: 'bob',
    jewelry: { model: 'face-jewelry-v2', slots: { leftLobe1: 'atelier-pearl-chain' } },
  });
  report.shadow = await page.evaluate(async () => {
    await until('coiffure', () => s.surface.hairStyle === 'bob' && !s.surface.hairLoading);
    await settle();
    await step(300);
    s.stepFace = () => {};
    const turn = Object.getPrototypeOf(s.headPoise).turn;
    s.setOptions({ ...s.options, jewelryMotion: false });
    await step(3);
    turn.call(s.headPoise, (3 * Math.PI) / 180);
    await step(4);
    const pixels = () => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 700;
      const g = c.getContext('2d');
      T += 1000 / 60;
      s.frame(T);
      g.drawImage(s.renderer.domElement, 0, 0, 900, 700);
      return g.getImageData(0, 0, 900, 700).data;
    };
    const compare = (a, b) => {
      let n = 0,
        max = 0;
      for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (d) n++;
        max = Math.max(max, d);
      }
      return { changedChannels: n, max };
    };
    const kept = pixels();
    await wait(20);
    const again = pixels();
    await wait(20);
    s.hairShadow.invalidate();
    s.lighting.shadowCache.previous = [];
    const rebuilt = pixels();
    await wait(20);
    const rebuilt2 = pixels();
    return {
      repeat: compare(kept, again),
      keptVersusRebuilt: compare(kept, rebuilt),
      secondFrame: compare(kept, rebuilt2),
      passes: s.hairShadow.renderedPasses,
    };
  });
  report.shadow.errors = errors;
  await page.close();
}
if (wanted.includes('contact')) {
  const { page, errors } = await open([900, 700]);
  report.contact = {};
  for (const hair of ['none', 'bob', 'waves', 'long-side-waves', 'long-afro']) {
    const row = await page
      .evaluate(async hair => {
        s.setOptions({
          ...s.options,
          hairStyle: hair,
          jewelry: {
            ...s.options.jewelry,
            model: 'face-jewelry-v2',
            slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'atelier-pearl-chain' },
          },
        });
        await until('coiffure ' + hair, () => s.surface.hairStyle === hair && !s.surface.hairLoading).catch(e => {
          throw e;
        });
        await settle();
        await step(240);
        const j = s.surface.jewelry,
          out = {},
          down = s.camera.position.clone().set(0, -1, 0);
        const turn = Object.getPrototypeOf(s.headPoise).turn;
        s.stepFace = () => {};
        const root = j.avatarRoot,
          inverse = root.matrixWorld.clone();
        const THREEish = { v: () => s.camera.position.clone() };
        for (const id of ['leftLobe1', 'rightLobe1']) {
          const piece = j.pieces.get(id),
            bead = piece.pearl.mesh,
            limit = piece.pearl.limit ?? 0.044;
          const hang = () => {
            bead.updateWorldMatrix(true, false);
            const c = bead.localToWorld(bead.geometry.boundingSphere.center.clone()).sub(world(bead)).normalize();
            return (c.angleTo(down) * 180) / Math.PI;
          };
          // Profondeur de la perle dans la peau, en millimètres natifs.
          const depth = () => {
            inverse.copy(root.matrixWorld).invert();
            const sph = bead.geometry.boundingSphere,
              p = bead.geometry.getAttribute('position');
            let worst = 0;
            const m = inverse.clone().multiply(bead.matrixWorld),
              v = THREEish.v();
            for (let i = 0; i < p.count; i += 7)
              worst = Math.max(worst, -j.collision.distanceToSkin(v.fromBufferAttribute(p, i).applyMatrix4(m)));
            return worst * 1000;
          };
          // Profondeur dans les cartes de cheveux, sphère englobante de chaque sommet échantillonné.
          const inHair = () => {
            inverse.copy(root.matrixWorld).invert();
            const p = bead.geometry.getAttribute('position'),
              m = inverse.clone().multiply(bead.matrixWorld),
              v = THREEish.v();
            let worst = 0;
            for (let i = 0; i < p.count; i += 7) {
              const h = j.collision.hairDepth(v.fromBufferAttribute(p, i).applyMatrix4(m), 0.0004);
              worst = Math.max(worst, h.surface);
            }
            return worst * 1000;
          };
          const still = {
            hang: hang(),
            chainTilt: (() => {
              const c = world(bead).sub(world(piece.pendant)).normalize();
              return (c.angleTo(down) * 180) / Math.PI;
            })(),
            skin: depth(),
            hair: inHair(),
          };
          let limited = 0,
            skin = 0,
            strand = 0,
            frames = 0;
          const rest = piece.pearl.fit?.rotation ?? bead.quaternion.clone().identity();
          let moved = 0;
          for (let i = 0; i < 180; i++) {
            turn.call(s.headPoise, ((1.5 * Math.PI) / 180) * Math.sin((i / 60) * Math.PI));
            await step();
            frames++;
            const a = bead.quaternion.angleTo(rest);
            moved = Math.max(moved, a);
            if (a > limit * 0.98 || (piece.pearl.swing && false)) limited++;
            if (i % 6 === 0) {
              skin = Math.max(skin, depth());
              strand = Math.max(strand, inHair());
            }
          }
          s.headPoise.rest();
          await step(240);
          out[id] = {
            still,
            after: hang(),
            limitedShare: limited / frames,
            jointPeak: (moved * 180) / Math.PI,
            skin,
            strand,
            fit: {
              tilt: piece.fit.tiltDegrees,
              gain: piece.fit.gain,
              blocked: piece.fit.blocked,
              swing: piece.fit.swing && [piece.fit.swing.min, piece.fit.swing.max],
            },
            pearl: piece.pearl.fit && { tilt: piece.pearl.fit.tiltDegrees, limit, blocked: piece.pearl.fit.blocked },
          };
        }
        delete s.stepFace;
        return out;
      }, hair)
      .catch(e => ({ failed: String(e).slice(0, 300) }));
    report.contact[hair] = row;
  }
  report.contact.errors = errors;
  await page.close();
}
await browser.close();
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
const brief = structuredClone(report);
for (const v of Object.values(brief.pearl ?? {})) if (v && typeof v === 'object') delete v.rows;
console.log(JSON.stringify(brief, null, 1));
