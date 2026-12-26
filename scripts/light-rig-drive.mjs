// light-rig-v1 : déplacer la lumière principale déplace aussi son panneau et ses reflets. Sur les 21 préréglages : l'image
// change, « Rétablir » rend l'image d'origine au bit près, et aucun shader n'est créé pendant le glissement.
// Puis le coût d'un glissement, coiffure affichée. Chrome sans fenêtre, nombres seulement, aucune image écrite.
// values : la vue en noir et blanc, mesurée sur des aplats de couleur, visage masqué ; previews : l'orientation survit aux vignettes.
// PROOF_URL  PART=presets,cost,values,previews
import { loadavg } from 'node:os';
import { address, DESKTOP, goToStep, interactive, launchStudio } from './studio-ui.mjs';
const parts = (process.env.PART ?? 'presets,cost,values,previews').split(','),
  browser = await launchStudio();
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const open = async size => {
  const page = await browser.newPage(size),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
  await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
  await interactive(page);
  await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const lab = window.__makeupLab,
      { device } = lab.renderer.backend;
    window.__made = 0;
    for (const name of [
      'createRenderPipeline',
      'createRenderPipelineAsync',
      'createComputePipeline',
      'createComputePipelineAsync',
    ]) {
      const make = device[name].bind(device);
      device[name] = (...a) => (window.__made++, make(...a));
    }
    window.__frames = n => new Promise(done => (n ? requestAnimationFrame(() => __frames(n - 1).then(done)) : done()));
    lab.pinFaceMotion(new Float32Array(16));
  });
  return { page, errors };
};
try {
  if (parts.includes('presets')) {
    const { page, errors } = await open(DESKTOP);
    const rows = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        canvas = lab.renderer.domElement,
        flat = document.createElement('canvas');
      flat.width = canvas.width;
      flat.height = canvas.height;
      const context = flat.getContext('2d', { willReadFrequently: true }),
        grab = async () => {
          // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
          await __frames(3);
          return new Promise(done =>
            requestAnimationFrame(now => {
              lab.renderRequested = true;
              lab.frame(now);
              context.clearRect(0, 0, flat.width, flat.height);
              context.drawImage(canvas, 0, 0);
              done(context.getImageData(0, 0, flat.width, flat.height).data);
            }),
          );
        },
        apart = (a, b) => {
          let most = 0,
            count = 0;
          for (let i = 0; i < a.length; i++) {
            const d = Math.abs(a[i] - b[i]);
            if (d > most) most = d;
            if (d > 2) count++;
          }
          return [most, count];
        },
        seen = data => {
          let lit = 0;
          for (let i = 3; i < data.length; i += 4) if (data[i] && data[i - 1] + data[i - 2] + data[i - 3] > 12) lit++;
          return lit / (data.length / 4);
        },
        out = [];
      lab.setOptions({ ...lab.options, hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      await __frames(60);
      const ids = (await import('/src/lighting.ts')).LIGHTING_ORDER;
      for (const id of ids) {
        lab.setOptions({ ...lab.options, lighting: id });
        await __frames(20);
        const base = lab.scene.environment,
          before = await grab(),
          noise = apart(before, await grab()),
          at = lab.getDirectLight(),
          angles = { azimuth: at.azimuth > 0 ? at.azimuth - 70 : at.azimuth + 70, elevation: 15 };
        lab.setDirectLight(angles);
        const after = await grab(),
          moved = lab.scene.environment !== base;
        // La même lumière principale, reflets d'origine : ce que donnait le réglage jusqu'ici.
        const target = lab.scene.environment;
        lab.scene.environment = base;
        const alone = await grab();
        // Changer d'environnement reconstruit les matériaux visibles, comme un changement de préréglage : hors du compte.
        lab.scene.environment = target;
        await grab();
        const made = window.__made;
        for (let i = 0; i < 6; i++) {
          lab.setDirectLight({ azimuth: angles.azimuth + i * 3, elevation: 15 + i });
          await __frames(2);
        }
        const created = window.__made - made;
        lab.setDirectLight(null);
        const back = await grab();
        out.push({
          id,
          seen: seen(before),
          noise,
          moved,
          change: apart(before, after),
          own: apart(alone, after),
          back: apart(before, back),
          same: lab.scene.environment === base,
          created,
        });
      }
      return out;
    });
    for (const r of rows) {
      const sky = r.id === 'overcast';
      say(
        r.seen > 0.2 &&
          r.moved === !sky &&
          r.change[1] > 500 &&
          (sky || r.own[1] > 500) &&
          r.same &&
          r.back[0] <= r.noise[0] &&
          r.created === 0,
        `${r.id} · déplacée ${r.change[1]} valeurs, dont le panneau ${r.own[1]} · rétablie, écart ${r.back} (bruit ${r.noise}) · shaders créés en glissant ${r.created}`,
      );
    }
    say(rows.length === 21 && !errors.length, `${rows.length} préréglages ${errors.join(' | ')}`);
    await page.close();
  }
  if (parts.includes('cost')) {
    const load = loadavg()[0],
      { page, errors } = await open({ viewport: { width: 1920, height: 1080 } });
    const r = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        { queue } = lab.renderer.backend.device,
        first = window.__made,
        at = performance.now();
      lab.setDirectLight({ azimuth: 10, elevation: 20 });
      lab.frame(performance.now());
      await queue.onSubmittedWorkDone();
      const opening = performance.now() - at,
        created = window.__made - first;
      await __frames(30);
      const made = window.__made,
        run = async move => {
          await queue.onSubmittedWorkDone();
          const from = performance.now();
          let cpu = 0;
          for (let i = 0; i < 40; i++) {
            if (move) lab.setDirectLight({ azimuth: -60 + i * 3, elevation: 10 + i / 2 });
            lab.renderRequested = true;
            const start = performance.now();
            // Horloge d'un écran à 60 images : le rythme des reflets en dépend.
            lab.frame((clock += 1000 / 60));
            cpu += performance.now() - start;
          }
          await queue.onSubmittedWorkDone();
          return { all: (performance.now() - from) / 40, cpu: cpu / 40 };
        },
        still = [],
        moving = [];
      let clock = performance.now();
      for (let i = 0; i < 8; i++)
        for (const move of i % 2 ? [true, false] : [false, true]) (move ? moving : still).push(await run(move));
      const mid = (list, k) => list.map(x => x[k]).sort((a, b) => a - b)[list.length >> 1];
      return {
        opening,
        created,
        dragging: window.__made - made,
        still: mid(still, 'all'),
        moving: mid(moving, 'all'),
        cpu: mid(moving, 'cpu') - mid(still, 'cpu'),
      };
    });
    say(
      r.dragging === 0 && r.moving < 16.7 && !errors.length,
      `glissement 1080p, coiffure affichée : ${r.moving.toFixed(1)} ms par image contre ${r.still.toFixed(1)} immobile (dont processeur +${r.cpu.toFixed(1)}) · shaders ${r.dragging} · premier déplacement ${r.opening.toFixed(0)} ms, ${r.created} shaders · charge ${load.toFixed(1)}${load < 4 ? '' : ' : INDICATIF'} ${errors.join(' | ')}`,
    );
    await page.close();
  }
  if (parts.includes('previews')) {
    const { page, errors } = await open(DESKTOP);
    const r = await page.evaluate(async () => {
      const lab = window.__makeupLab;
      lab.setDirectLight({ azimuth: 50, elevation: 10 });
      let seen = 0;
      await lab.captureLightingPreviews({
        signal: new AbortController().signal,
        presets: ['softbox', 'golden'],
        height: 480,
        onPreview: () => seen++,
      });
      return { seen, kept: lab.hasDirectLightOverride, ...lab.getDirectLight() };
    });
    say(
      r.seen === 2 && r.kept && r.azimuth === 50 && r.elevation === 10 && !errors.length,
      `vignettes : ${r.seen} faites, orientation gardée ${r.azimuth}°/${r.elevation}° ${errors.join(' | ')}`,
    );
    await page.close();
  }
  if (parts.includes('values')) {
    const { page, errors } = await open(DESKTOP);
    await goToStep(page, 'Éclairage');
    const toggle = page.getByRole('button', { name: 'Voir en noir et blanc' });
    await toggle.waitFor();
    const height = (await toggle.boundingBox()).height,
      before = await page.evaluate(() => getComputedStyle(document.querySelector('.stage > canvas')).filter);
    await toggle.click();
    await page.waitForFunction(() => document.querySelector('.stage[data-values]'));
    const filter = await page.evaluate(() => getComputedStyle(document.querySelector('.stage > canvas')).filter);
    // Le visage est masqué ; quatre aplats passent par le filtre exact du canevas.
    const colours = [
      [200, 30, 40],
      [240, 200, 180],
      [30, 60, 160],
      [128, 128, 128],
    ];
    await page.addStyleTag({ content: 'canvas { visibility: hidden !important }' });
    await page.evaluate(
      ([list, filter]) => {
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;left:0;top:0;width:160px;height:40px;z-index:2147483647;display:flex';
        box.style.filter = filter;
        for (const c of list) {
          const patch = document.createElement('div');
          patch.style.cssText = `flex:1;background:rgb(${c})`;
          box.append(patch);
        }
        document.body.append(box);
      },
      [colours, filter],
    );
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 160, height: 40 } }),
      read = await page.evaluate(async base64 => {
        const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0)),
          image = await createImageBitmap(new Blob([bytes], { type: 'image/png' })),
          flat = new OffscreenCanvas(image.width, image.height).getContext('2d');
        flat.drawImage(image, 0, 0);
        return [20, 60, 100, 140].map(x =>
          Array.from(flat.getImageData((x * image.width) / 160, image.height / 2, 1, 1).data.slice(0, 3)),
        );
      }, shot.toString('base64'));
    const linear = v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4),
      coded = l => Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)),
      wanted = colours.map(([r, g, b]) => coded(0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b))),
      gap = Math.max(...read.flatMap((c, i) => c.map(v => Math.abs(v - wanted[i]))));
    await goToStep(page, 'Rendu');
    const left = await page.evaluate(() => [
      !!document.querySelector('.stage[data-values]'),
      getComputedStyle(document.querySelector('.stage > canvas')).filter,
    ]);
    say(
      before === 'none' && gap <= 3 && height >= 44 && !left[0] && left[1] === 'none' && !errors.length,
      `noir et blanc : écart ${gap} sur 255 avec la luminance (${read.map(c => c[0])} pour ${wanted}) · bouton ${height} px · en quittant l'étape, ${left[1]} ${errors.join(' | ')}`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `lumière déplacée : ${failed} en échec` : 'lumière déplacée : OK');
process.exitCode = failed ? 1 : 0;
