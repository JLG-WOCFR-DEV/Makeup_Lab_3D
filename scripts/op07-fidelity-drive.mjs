// OP-07 · fidélité d'un visage à l'autre, dans le vrai studio (Chrome sans fenêtre, aucune capture d'écran).
// Pour chaque visage : dix trajectoires au pointeur réel (page.mouse) à partir des ancres de look projetées
// par `screenPoint`, sur une étude neuve à un seul produit ; puis les champs exacts (`captureProject`) sont
// recomposés dans la page par le moteur CPU pour compter les dépôts hors région permise, les baisses de
// couverture le long du tracé, la symétrie gauche/droite et le bilan de masse de dix estompes.
// Profils : PROOF_PROFILE=gpu (WebGPU compute, défaut) ou cpu (`?paint=cpu`). Serveur Vite via Portly
// (PROOF_URL, défaut http://localhost:5194/). FACES=id,id pour restreindre. TIMING=screen (défaut, 16 ms par pas
// d'écran) ou surface (0,09 mm/ms sur la peau, comme le banc Node). Résultat : output/op07/<profil>[-surface]-browser.json.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir, loadavg } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://localhost:5194/';
const profile = process.env.PROOF_PROFILE ?? 'gpu';
const TIMING = process.env.TIMING ?? 'screen';
// TRAJ=T02,T10 : rejouer seulement ces trajectoires (diagnostic ; la campagne complète n'utilise pas ce filtre).
const ONLY = process.env.TRAJ?.split(',');
// PROBE=1 : relever l'état du studio à chaque pas du glisser (gestes, file d'attente, réservation de calques).
const PROBE = process.env.PROBE === '1';
// PROBE=end : relever seulement au relâchement puis au calme (sans ralentir le glisser).
const PROBE_END = PROBE || process.env.PROBE === 'end';
assert.ok(['gpu', 'cpu'].includes(profile), `profil inconnu : ${profile}`);
const root = `/@fs${process.cwd()}`;
const FACES = (process.env.FACES ?? 'makeup-neutral,vivian,aoi,lani,zuri,aera,asha,ada,tuya')
  .split(',')
  .filter(Boolean);
assert.ok(FACES.length, 'aucun visage sélectionné');

const mirror = points => points.map(p => ({ u: 1 - p.u, v: p.v }));
const RIGHT_TEMPLE = [
  { u: 0.26, v: 0.44 },
  { u: 0.16, v: 0.5 },
  { u: 0.08, v: 0.58 },
  { u: 0.06, v: 0.64 },
];
const RIGHT_LID = [
  { u: 0.29, v: 0.665 },
  { u: 0.35, v: 0.68 },
  { u: 0.42, v: 0.67 },
];
const SIDES = ['right', 'left'];
// Mêmes ancres que tests/op07-face-fidelity.test.ts ; les vues sont celles du studio.
const TRAJECTORIES = [
  {
    id: 'T01',
    product: 'fond-teint-dore',
    brush: 'kabuki',
    radius: 0.06,
    eyes: 'open',
    views: SIDES,
    anchors: RIGHT_TEMPLE,
  },
  {
    id: 'T02',
    product: 'fond-teint-dore',
    brush: 'kabuki',
    radius: 0.06,
    eyes: 'open',
    views: SIDES,
    anchors: mirror(RIGHT_TEMPLE),
  },
  {
    id: 'T03',
    product: 'fard-taupe',
    brush: 'shader',
    radius: 0.03,
    eyes: 'closed',
    views: ['eyes', 'front'],
    anchors: RIGHT_LID,
  },
  {
    id: 'T04',
    product: 'fard-taupe',
    brush: 'shader',
    radius: 0.03,
    eyes: 'closed',
    views: ['eyes', 'front'],
    anchors: mirror(RIGHT_LID),
  },
  {
    id: 'T05',
    product: 'fond-teint-dore',
    brush: 'concealer',
    radius: 0.035,
    eyes: 'open',
    views: ['front', 'lips'],
    anchors: [
      { u: 0.5, v: 0.6 },
      { u: 0.5, v: 0.5 },
      { u: 0.455, v: 0.43 },
    ],
  },
  {
    id: 'T06',
    product: 'teint-cou-dore',
    brush: 'kabuki',
    radius: 0.06,
    eyes: 'open',
    views: ['under-chin', 'neck', 'front'],
    anchors: [
      { u: 0.5, v: 0.2 },
      { u: 0.5, v: 0.12 },
      { u: 0.09, v: 0.1 },
      { u: 0.09, v: 0.05 },
    ],
  },
  {
    id: 'T07',
    product: 'rouge-framboise',
    brush: 'lip',
    radius: 0.018,
    eyes: 'open',
    views: ['mouth-front', 'lips', 'front'],
    anchors: [
      { u: 0.392, v: 0.318 },
      { u: 0.45, v: 0.327 },
      { u: 0.55, v: 0.327 },
      { u: 0.608, v: 0.318 },
    ],
  },
  {
    id: 'T08',
    product: 'gloss-clear',
    brush: 'lip',
    radius: 0.018,
    eyes: 'open',
    views: ['mouth-front', 'lips', 'front'],
    anchors: [
      { u: 0.4, v: 0.292 },
      { u: 0.5, v: 0.284 },
      { u: 0.6, v: 0.292 },
    ],
  },
  {
    id: 'T09',
    product: 'fond-teint-dore',
    brush: 'concealer',
    radius: 0.02,
    eyes: 'open',
    views: ['mouth-front', 'lips', 'front'],
    anchors: [
      { u: 0.38, v: 0.33 },
      { u: 0.44, v: 0.362 },
      { u: 0.56, v: 0.362 },
      { u: 0.62, v: 0.33 },
    ],
  },
  {
    id: 'T10',
    product: 'teint-cou-dore',
    brush: 'kabuki',
    radius: 0.06,
    eyes: 'open',
    views: [...SIDES, 'neck'],
    anchors: [
      { u: 0.2, v: 0.3 },
      { u: 0.17, v: 0.24 },
      { u: 0.05, v: 0.1 },
      { u: 0.05, v: 0.05 },
    ],
  },
];
const BLENDS = [
  {
    family: 'poudre',
    product: 'poudre-libre-beige',
    brush: 'powder',
    radius: 0.06,
    anchors: RIGHT_TEMPLE.slice(0, 3),
    views: SIDES,
  },
  {
    family: 'crème',
    product: 'fond-teint-dore',
    brush: 'kabuki',
    radius: 0.06,
    anchors: RIGHT_TEMPLE.slice(0, 3),
    views: SIDES,
  },
  {
    family: 'gloss',
    product: 'gloss-clear',
    brush: 'lip',
    radius: 0.018,
    anchors: TRAJECTORIES[7].anchors,
    views: ['mouth-front', 'lips', 'front'],
  },
];
const STEPS = 14;

const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = {
  model: 'op07-face-fidelity-v1',
  profile,
  timing: TIMING,
  url,
  loadavgStart: loadavg().map(v => +v.toFixed(2)),
  faces: {},
};

/** Aides de page : étude neuve à un produit, pose des yeux, vue, et métriques sur les champs exacts. */
async function install(page) {
  await page.evaluate(async root => {
    const domain = await import(`${root}/packages/domain/src/index.ts`),
      { PaintAtlas } = await import(`${root}/packages/paint-engine/src/atlas.ts`),
      { RegionMasks } = await import(`${root}/apps/web-studio/src/region-masks.ts`),
      model = await import(`${root}/packages/face-canonical/src/model.ts`),
      lab = window.__makeupLab;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const calm = async () => {
      for (let i = 0; i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders || lab.layerJob); i++)
        await wait(20);
    };
    const SIZE = 1024;
    const regionOf = code => (code ? model.REGION_IDS[code - 1] : null);
    const cellOf = uv =>
      Math.min(SIZE - 1, Math.max(0, Math.floor((1 - uv.v) * SIZE))) * SIZE +
      Math.min(SIZE - 1, Math.max(0, Math.floor(uv.u * SIZE)));
    const regions = new RegionMasks(lab.face);
    window.__op07 = {
      wait,
      calm,
      maps: {},
      /** Étude vide, un seul produit libre, outil de dépôt et pose demandée. */
      study: async (id, brush, radius, eyes) => {
        const product = domain.skinApplicationProduct(domain.catalogEntry(id).product);
        // clear() rend false et setKit() lève une erreur pendant une réservation de calques (préchauffage du produit
        // précédent, ou celui du démarrage) : on vérifie l'étude obtenue et on recommence au calme.
        let attempts = 0;
        for (;;) {
          attempts++;
          await calm();
          lab.clear();
          await calm();
          await lab.setKit([product]).catch(() => {});
          await calm();
          const look = lab.exportLook();
          if (look.strokes.length === 0 && look.products.length === 1 && look.products[0].id === product.id) break;
          if (attempts >= 5) throw new Error(`Étude ${product.id} impossible à préparer.`);
          await wait(500);
        }
        window.__op07.studyAttempts = attempts;
        const faceMotion = {
          intensity: 1,
          eyeSteps: true,
          lipFinish: true,
          ...lab.options.faceMotion,
          eyes,
        };
        window.__op07.wanted = { productId: product.id, tool: 'deposit', brush, radius, view: 'material' };
        lab.setOptions({ ...lab.options, ...window.__op07.wanted, faceMotion });
        await wait(900);
        return product.id;
      },
      /** Changer d'outil en cours de banc (estompe) en le retenant comme option voulue. */
      want: patch => {
        Object.assign(window.__op07.wanted, patch);
        lab.setOptions({ ...lab.options, ...patch });
      },
      /**
       * L'interface React renvoie ses propres options au studio à chaque changement de son état (App.tsx) : elle peut
       * écraser l'outil ou le produit du banc. Relever l'écart puis réappliquer les options voulues avant un glisser.
       */
      ensure: () => {
        const wanted = window.__op07.wanted,
          drift = Object.keys(wanted).filter(key => lab.options[key] !== wanted[key]);
        if (!drift.length) return null;
        const seen = Object.fromEntries(drift.map(key => [key, lab.options[key]]));
        lab.setOptions({ ...lab.options, ...wanted });
        return seen;
      },
      /** Première vue où chaque ancre est visible et retrouve sa coordonnée par le picking réel du studio. */
      frame: async (views, anchors) => {
        const tried = [];
        for (const view of views) {
          lab.view(view);
          await wait(700);
          const points = anchors.map(uv => lab.screenPoint(uv, 'skin'));
          // Visible = le rayon du pixel touche la peau au point d'ancrage (< 0,1 unité, environ 1 mm), quelle que
          // soit la coordonnée de peinture retenue au bord d'un îlot (peau périphérique, raccord du cou).
          const checks = points.map((point, i) => {
            if (!point) return null;
            const hit = lab.hit(point.x, point.y),
              world = lab.surface.paintWorldPoint(anchors[i], 'skin');
            const uv = hit ? lab.surface.paintUV(hit) : null;
            return {
              distance: hit && world ? +hit.point.distanceTo(world).toFixed(4) : null,
              uv: uv ? +Math.hypot(uv.u - anchors[i].u, uv.v - anchors[i].v).toFixed(5) : null,
            };
          });
          tried.push({ view, checks });
          if (checks.every(c => c && c.distance != null && c.distance < 0.1)) return { view, points, tried };
        }
        return { view: null, points: null, tried };
      },
      /** Délais par pas pour une vitesse constante sur la peau (TIMING=surface), comme le banc Node. */
      surfaceDelays: (points, steps, speed) => {
        const mmPerUnit = 10 / lab.mesh.matrixWorld.getMaxScaleOnAxis();
        const at = (x, y) => lab.hit(x, y)?.point ?? null;
        const delays = [];
        let previous = at(points[0].x, points[0].y);
        for (let i = 0; i + 1 < points.length; i++)
          for (let k = 1; k <= steps; k++) {
            const a = points[i],
              b = points[i + 1];
            const point = at(a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps);
            const mm = point && previous ? point.distanceTo(previous) * mmPerUnit : null;
            delays.push(mm == null ? 16 : Math.min(48, Math.max(4, mm / speed)));
            if (point) previous = point;
          }
        return delays;
      },
      strokes: () => lab.exportLook().strokes.length,
      probe: () => ({
        strokes: lab.exportLook().strokes.length,
        layers: lab.exportLook().layers.length,
        layerJob: !!lab.layerJob,
        held: lab.heldSamples?.length ?? null,
        press: lab.press ?? null,
        canMutate: lab.canMutate(),
        preparing: !!lab.snapshot.preparingShaders,
        hover: lab.snapshot.hover ?? null,
        tool: lab.options.tool,
        productId: lab.options.productId,
      }),
      /** Champs exacts du studio recomposés sur CPU : couverture, dépôts hors région permise, baisses. */
      measure: async key => {
        await calm();
        const { look, checkpoint } = await lab.captureProject();
        const atlas = new PaintAtlas(SIZE, regions.mask(look), regions.gridsFor(look));
        atlas.restoreCheckpoint(look, checkpoint);
        atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
        const cover = new Uint8Array(SIZE * SIZE);
        for (let i = 0; i < cover.length; i++)
          cover[i] = Math.max(atlas.color[i * 4 + 3], 255 - atlas.surface[i * 4 + 2]);
        window.__op07.maps[key] = cover;
        const product = look.products[0];
        const allowed = new Set(product.allowedRegions);
        if (allowed.has('neck')) allowed.add('outerSkin');
        const mask = atlas.mask;
        let forbidden = 0,
          covered = 0;
        const forbiddenByRegion = {};
        for (let i = 0; i < cover.length; i++) {
          if (cover[i] <= 2) continue;
          covered++;
          const region = regionOf(mask[i]);
          if (!region || !allowed.has(region)) {
            forbidden++;
            forbiddenByRegion[region ?? 'ouverture'] = (forbiddenByRegion[region ?? 'ouverture'] ?? 0) + 1;
          }
        }
        const samples = look.strokes.flatMap(stroke => stroke.samples.map(sample => sample.uv));
        const kept = samples.filter(uv => allowed.has(regionOf(mask[cellOf(uv)])));
        const values = kept.map(uv => cover[cellOf(uv)]);
        const sorted = [...values].sort((a, b) => a - b),
          median = sorted[Math.floor(sorted.length / 2)] ?? 0,
          interior = values.slice(2, -2);
        const released = atlas.materialTotals().released,
          brush = [...atlas.brushFields.values()].reduce((sum, f) => sum + f.reduce((a, b) => a + b, 0), 0);
        return {
          schema: look.schemaVersion,
          products: look.products.map(entry => entry.id),
          studyAttempts: window.__op07.studyAttempts,
          strokes: look.strokes.length,
          samples: samples.length,
          layers: [...new Set(look.layers.map(layer => layer.region))],
          strayLayers: look.layers.filter(layer => !allowed.has(layer.region)).map(layer => layer.region),
          coveredTexels: covered,
          forbiddenTexels: forbidden,
          forbiddenByRegion,
          coverageMedian: median,
          coverageMin: interior.length ? Math.min(...interior) : null,
          gaps: interior.filter(v => v < 0.25 * median).length,
          gapSamples: values
            .map((v, i) => ({
              i,
              v,
              uv: kept[i],
              region: regionOf(mask[cellOf(kept[i])]),
            }))
            .filter(g => g.i >= 2 && g.i < values.length - 2 && g.v < 0.25 * median),
          mass: atlas.mass(),
          conserved: released + atlas.mass() + brush,
        };
      },
      /** IoU de couverture entre un tracé et le miroir u → 1 − u d'un autre, sur les régions du visage. */
      mirrorIoU: (a, b, codes) => {
        const ma = window.__op07.maps[a],
          mb = window.__op07.maps[b],
          mask = regions.mask(lab.exportLook());
        let inter = 0,
          union = 0;
        for (let y = 0; y < SIZE; y++)
          for (let x = 0; x < SIZE; x++) {
            const i = y * SIZE + x;
            if (!codes.includes(mask[i])) continue;
            const ca = ma[i] > 8,
              cb = mb[y * SIZE + (SIZE - 1 - x)] > 8;
            if (ca || cb) union++;
            if (ca && cb) inter++;
          }
        return union ? inter / union : null;
      },
      mainCodes: () =>
        [
          'faceSkin',
          'rightCheek',
          'leftCheek',
          'rightEyelid',
          'leftEyelid',
          'rightEyebrow',
          'leftEyebrow',
          'upperLip',
          'lowerLip',
        ].map(region => model.REGION_IDS.indexOf(region) + 1),
    };
  }, root);
}

/** Glisser réel : appui sur la première ancre, interpolation écran, 16 ms entre deux déplacements. */
// Vitesse sur la peau du banc Node (tests/op07-face-fidelity.test.ts), en mm/ms.
const SURFACE_SPEED_MM_PER_MS = 0.09;

const probe = [];
async function drag(page, points) {
  probe.length = 0;
  const delays =
    TIMING === 'surface'
      ? await page.evaluate(b => window.__op07.surfaceDelays(b.points, b.steps, b.speed), {
          points,
          steps: STEPS,
          speed: SURFACE_SPEED_MM_PER_MS,
        })
      : null;
  let step = 0;
  await page.mouse.move(points[0].x, points[0].y);
  await page.waitForTimeout(60);
  await page.mouse.down();
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i],
      b = points[i + 1];
    for (let k = 1; k <= STEPS; k++) {
      await page.mouse.move(a.x + ((b.x - a.x) * k) / STEPS, a.y + ((b.y - a.y) * k) / STEPS);
      await page.waitForTimeout(delays ? delays[step] : 16);
      step++;
      if (PROBE) probe.push(await page.evaluate(() => window.__op07.probe()));
    }
  }
  await page.mouse.up();
  if (PROBE_END) {
    probe.push(await page.evaluate(() => window.__op07.probe()));
    await page.evaluate(() => window.__op07.calm());
    probe.push(await page.evaluate(() => window.__op07.probe()));
  }
  await page.evaluate(() => window.__op07.calm());
}

for (const face of FACES) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  await context.addInitScript(id => localStorage.setItem('makeup-lab.face.v1', id), face);
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error).slice(0, 300)));
  await page.goto(`${url}?step=makeup${profile === 'cpu' ? '&paint=cpu' : ''}`);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.error ||
      (window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.snapshot.completingStartup),
    null,
    { timeout: 300_000 },
  );
  const boot = await page.evaluate(() => ({
    error: window.__makeupLab.snapshot.error,
    face: localStorage.getItem('makeup-lab.face.v1'),
    engine: window.__makeupLab.gpu ? 'webgpu-compute' : 'cpu',
  }));
  assert.equal(boot.error, null, `${face} : ${boot.error}`);
  await install(page);
  const faceReport = {
    engine: boot.engine,
    trajectories: {},
    blends: {},
    symmetry: {},
    pageErrors: errors,
  };
  report.faces[face] = faceReport;
  for (const traj of TRAJECTORIES) {
    if (ONLY && !ONLY.includes(traj.id)) continue;
    await page.evaluate(t => window.__op07.study(t.product, t.brush, t.radius, t.eyes), traj);
    const framing = await page.evaluate(t => window.__op07.frame(t.views, t.anchors), traj);
    if (!framing.view) {
      faceReport.trajectories[traj.id] = {
        framing: framing.tried,
        status: 'non cadré',
      };
      continue;
    }
    const optionsDrift = await page.evaluate(() => window.__op07.ensure());
    await drag(page, framing.points);
    const measure = await page.evaluate(key => window.__op07.measure(key), traj.id);
    faceReport.trajectories[traj.id] = {
      view: framing.view,
      optionsDrift,
      anchors: framing.tried.at(-1).checks,
      ...measure,
      ...(PROBE_END ? { probe: [...probe] } : {}),
    };
  }
  await page.evaluate(() => window.__op07.study('fond-teint-dore', 'kabuki', 0.06, 'open'));
  const codes = await page.evaluate(() => window.__op07.mainCodes());
  for (const [a, b] of [
    ['T01', 'T02'],
    ['T03', 'T04'],
  ]) {
    const ta = faceReport.trajectories[a],
      tb = faceReport.trajectories[b];
    if (!ta?.mass || !tb?.mass) continue;
    faceReport.symmetry[`${a}/${b}`] = {
      coverageIoU: await page.evaluate(([a, b, codes]) => window.__op07.mirrorIoU(a, b, codes), [a, b, codes]),
      massRatio: Math.min(ta.mass, tb.mass) / Math.max(ta.mass, tb.mass),
    };
  }
  for (const blend of BLENDS) {
    await page.evaluate(b => window.__op07.study(b.product, b.brush, b.radius, 'open'), blend);
    const framing = await page.evaluate(b => window.__op07.frame(b.views, b.anchors), blend);
    if (!framing.view) {
      faceReport.blends[blend.family] = {
        status: 'non cadré',
        framing: framing.tried,
      };
      continue;
    }
    const optionsDrift = [await page.evaluate(() => window.__op07.ensure())];
    await drag(page, framing.points);
    const deposited = await page.evaluate(key => window.__op07.measure(key), `${blend.family}-depot`);
    await page.evaluate(() => window.__op07.want({ tool: 'smudge', brush: 'blending' }));
    for (let pass = 0; pass < 10; pass++) {
      optionsDrift.push(await page.evaluate(() => window.__op07.ensure()));
      await drag(page, pass % 2 ? [...framing.points].reverse() : framing.points);
    }
    const after = await page.evaluate(key => window.__op07.measure(key), `${blend.family}-estompe`);
    faceReport.blends[blend.family] = {
      view: framing.view,
      deposited: deposited.conserved,
      afterTenBlends: after.conserved,
      relativeDrift: (after.conserved - deposited.conserved) / deposited.conserved,
      strokes: after.strokes,
      fieldMassAfter: after.mass,
      forbiddenTexels: after.forbiddenTexels,
      optionsDrift: optionsDrift.filter(Boolean),
    };
  }
  const t = Object.values(faceReport.trajectories);
  faceReport.summary = {
    framed: t.filter(entry => entry.view).length,
    forbidden: t.reduce((sum, entry) => sum + (entry.forbiddenTexels ?? 0) + (entry.strayLayers?.length ?? 0), 0),
    gaps: t.reduce((sum, entry) => sum + (entry.gaps ?? 0), 0),
    // Tracé cadré mais sans geste enregistré : ne compte aucun trou, il doit donc échouer à part.
    empty: t.filter(entry => entry.view && !entry.samples).length,
    // Options du banc écrasées par l'interface avant un glisser (réappliquées) : relevé, pas un échec.
    optionsDrift:
      t.filter(entry => entry.optionsDrift).length +
      Object.values(faceReport.blends).reduce((sum, entry) => sum + (entry.optionsDrift?.length ?? 0), 0),
    blendsMeasured: Object.values(faceReport.blends).filter(entry => Number.isFinite(entry.relativeDrift)).length,
    maxBlendDrift: Math.max(...Object.values(faceReport.blends).map(entry => Math.abs(entry.relativeDrift ?? 0))),
  };
  console.log(face, JSON.stringify(faceReport.summary), errors.length ? `erreurs ${errors.length}` : '');
  await context.close();
}
report.loadavgEnd = loadavg().map(v => +v.toFixed(2));
await browser.close();
await mkdir('output/op07', { recursive: true });
await writeFile(
  `output/op07/${profile}${TIMING === 'surface' ? '-surface' : ''}${ONLY || PROBE_END ? '-diagnostic' : ''}-browser.json`,
  JSON.stringify(report, null, 2),
);
const all = Object.values(report.faces);
const failures = all.filter(
  face =>
    face.summary.framed < TRAJECTORIES.length ||
    face.summary.forbidden ||
    face.summary.gaps ||
    face.summary.empty ||
    face.summary.blendsMeasured < BLENDS.length ||
    face.summary.maxBlendDrift > 0.02,
);
console.log(`${profile} : ${all.length - failures.length}/${all.length} visages conformes`);
process.exitCode = failures.length ? 1 : 0;
