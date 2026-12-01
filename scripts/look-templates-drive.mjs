// Applique les recettes par le pointeur dans le vrai Studio, avec un profil Chrome vierge.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const date = new Date().toISOString().replace(/[:.]/g, '-');
const out = resolve(process.env.PROOF_OUT ?? `output/look-templates-${date}`);
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5359/?step=makeup';
const recipes = JSON.parse(
  await readFile(resolve(process.env.PROOF_RECIPES ?? 'apps/web-studio/src/data/look-templates.json'), 'utf8'),
);
const only = process.env.TEMPLATES?.split(','),
  face = process.env.FACE;
const templates = recipes.templates.filter(template => !only || only.includes(template.id));
// Teintes par carnation du visage (même table que le panneau Styles) ; CARNATION=recette pour les garder telles quelles.
const carnation = process.env.CARNATION ?? recipes.carnations?.faces[face ?? 'makeup-neutral'] ?? 'moyenne';
const substitutes = recipes.carnations?.substitutes[carnation] ?? {};
for (const template of templates)
  for (const step of template.steps)
    step.product = step.shades?.[carnation] ?? substitutes[step.product] ?? step.product;
for (const template of templates)
  for (const step of template.steps) step.coats = step.coatsBy?.[carnation] ?? step.coats;
// Forme des yeux : EYE_SHAPE=recette garde les zones d'origine.
const eyeShape = process.env.EYE_SHAPE ?? recipes.eyeShapes?.faces[face ?? 'makeup-neutral'] ?? 'degagee';
const eyeAdjust = recipes.eyeShapes?.adjust[eyeShape];
for (const [name, k] of Object.entries(eyeAdjust?.compress ?? {}))
  recipes.zones[name].paths = recipes.zones[name].paths.map(path =>
    path.map(([u, v]) => [u, eyeAdjust.root + (v - eyeAdjust.root) * k]),
  );
// eye-shape-adapt-v1 : les zones de pli et de transition remontent vers le plafond sans le dépasser (même formule que tests/makeup-rules.test.ts).
const lift = eyeAdjust?.lift;
for (const name of lift?.zones ?? [])
  recipes.zones[name].paths = recipes.zones[name].paths.map(path =>
    path.map(([u, v]) => [u, v < lift.ceiling ? v + (lift.ceiling - v) * lift.amount : v]),
  );
if (templates.length === 0 || only?.some(id => !templates.some(template => template.id === id)))
  throw new Error('Style inconnu.');
await mkdir(out, { recursive: true });
const browserOptions = {
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
};
const report = { face: face ?? 'makeup-neutral', carnation, eyeShape, recipe: recipes.templatesVersion, templates: [] };
const suffix = face ? `-${face}` : '';
const writeReport = () => writeFile(`${out}/report${suffix}.json`, JSON.stringify(report, null, 2));

/**
 * mascara-v2 : la brosse zigzague à l'écran, perpendiculairement à l'axe racine → pointe, sur la première part
 * (`reach`) du tracé, puis tire jusqu'à la pointe. Les points du chemin au-delà de cette part sont gardés.
 */
function zigzagScreen(points, { turns = 4, amplitudePx = 6, reach = 0.3 }) {
  const a = points[0],
    b = points.at(-1),
    length = Math.hypot(b.x - a.x, b.y - a.y);
  if (points.length < 2 || !(length > 1)) return points;
  const t = { x: (b.x - a.x) / length, y: (b.y - a.y) / length },
    n = { x: -t.y, y: t.x };
  const zig = [a];
  for (let k = 1; k <= turns; k++) {
    const along = (length * reach * k) / turns,
      side = (k % 2 ? 1 : -1) * amplitudePx;
    zig.push({ x: a.x + t.x * along + n.x * side, y: a.y + t.y * along + n.y * side });
  }
  const along = point => (point.x - a.x) * t.x + (point.y - a.y) * t.y;
  return [...zig, ...points.slice(1, -1).filter(point => along(point) > length * reach), b];
}

async function paint(page, points, step) {
  // Une paire de points est parcourue entre 4 et 14 échantillons selon sa longueur écran.
  await page.mouse.move(points[0].x, points[0].y);
  await page.mouse.down();
  try {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const count = Math.max(4, Math.min(14, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3)));
      if (!step.holdMs) {
        // Playwright interpole et transmet le même nombre de mouvements de souris au navigateur.
        await page.mouse.move(b.x, b.y, { steps: count });
        continue;
      }
      for (let sample = 1; sample <= count; sample++) {
        const mix = sample / count;
        await page.mouse.move(a.x + (b.x - a.x) * mix, a.y + (b.y - a.y) * mix);
        await page.waitForTimeout(step.holdMs);
      }
    }
  } finally {
    await page.mouse.up();
  }
}

async function run(template, entry) {
  // Un processus par style libère la mémoire du contexte GPU après chaque recette.
  const browser = await chromium.launch(browserOptions);
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    if (face) await context.addInitScript(id => localStorage.setItem('makeup-lab.face.v1', id), face);
    const page = await context.newPage();
    page.on('pageerror', error => {
      entry.errors.push(String(error));
      console.error(String(error));
    });
    page.on('console', message => {
      if (message.type() === 'error') console.error(message.text());
    });
    await page.goto(url);
    const ready = () =>
      page.waitForFunction(
        () => {
          const lab = window.__makeupLab;
          const error = lab?.diagnostics().error;
          if (error) throw new Error(error);
          return lab?.canMutate() && window.__lookTemplateModules?.inspectPoint;
        },
        null,
        { timeout: 180000, polling: 100 },
      );
    const settled = async (render, groom = false) => {
      try {
        await page.waitForFunction(
          ({ render, groom }) => {
            const s = window.__makeupLab.diagnostics();
            return (
              s.interactive &&
              !window.__makeupLab.layerJob &&
              (!render || !s.gpuInspectionPending) &&
              (!groom || !s.fiberContactsPending)
            );
          },
          { render, groom },
          { timeout: 60_000, polling: 100 },
        );
      } catch (error) {
        entry.waitState = await page
          .evaluate(() => {
            const lab = window.__makeupLab,
              s = lab?.diagnostics();
            return (
              s && {
                productId: lab.options.productId,
                interactive: s.interactive,
                error: s.error,
                layerPending: !!lab.layerJob,
                layerFailure: lab.layerFailure,
                preparingShaders: s.preparingShaders,
                gpuInspectionPending: s.gpuInspectionPending,
                fiberContactsPending: s.fiberContactsPending,
              }
            );
          })
          .catch(() => null);
        throw error;
      }
    };
    const currentCount = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    const pin = pose => page.evaluate(pose => window.__lookTemplateModules.pinPose(window.__makeupLab, pose), pose);
    await ready();
    await page.evaluate(profile => {
      const lab = window.__makeupLab;
      lab.setOptions({
        ...lab.options,
        hairMotion: false,
        jewelryMotion: false,
        ...(profile === 'off' ? { mascaraProfile: undefined } : {}),
      });
      if (lab.diagnostics().simulationPlaying) lab.toggleSimulation();
    }, process.env.MASCARA_PROFILE);
    await settled(true, true);
    const box = await page.locator('.stage canvas').first().boundingBox();
    const width = Math.min(460, box.width),
      height = Math.min(500, box.height);
    const clip = { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
    const park = () => page.mouse.move(box.x + 12, box.y + 12);
    const prefix = `${template.id}${suffix}`;
    const shots = `${out}/${prefix}-etapes`;
    await mkdir(shots, { recursive: true });
    const capture = async (file, framing = clip) => {
      await park();
      await settled(true, true);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.screenshot({ path: file, clip: framing });
    };
    await pin('open');
    await capture(`${shots}/00-nu.png`);
    if (template.steps.some(step => step.product.startsWith('fond-teint-'))) {
      await captureSkinRegions(page, capture, `${shots}/00-nu`);
    }
    const details = template.proofDetails ?? detailByStyle[template.id] ?? [];
    const primaryDetail = template.id === 'smoky' ? 'eyes' : template.id === 'douyin' ? 'lips' : null;
    entry.details = { before: {}, after: {} };
    for (const detail of details) {
      entry.details.before[detail] = await captureDetail(page, capture, pin, detail, `${shots}/00-nu`);
    }
    if (primaryDetail) entry.detailBefore = entry.details.before[primaryDetail];
    if (template.eyelashes) {
      await page.evaluate(eyelashes => {
        const lab = window.__makeupLab;
        lab.setOptions({ ...lab.options, eyelashes });
      }, template.eyelashes);
      await settled(true, true);
      entry.eyelashes = template.eyelashes;
      await capture(`${shots}/00-faux-cils.png`);
    }
    entry.simulationTick = await page.evaluate(() => window.__makeupLab.exportLook().simulation?.tick ?? null);
    console.log(`Début : ${template.label}`);
    for (const [index, step] of template.steps.entries()) {
      await ready();
      const log = { product: step.product, tool: step.tool, zones: step.zones.join(' + '), paths: [] };
      entry.steps.push(log);
      const added = await page.evaluate(
        async ({ id, tool, radius, applicator, settings, emptyBrush }) => {
          const lab = window.__makeupLab;
          const { catalog, application, presets } = window.__lookTemplateModules;
          const source = catalog.catalogEntry(id);
          if (!source) return { error: 'absent du catalogue' };
          const product = application.skinApplicationProduct(source.product);
          try {
            if (!lab.getProducts().some(item => item.id === product.id)) await lab.addProduct(product);
          } catch (error) {
            return { error: String(error.message ?? error) };
          }
          const brush = presets.productBrushOptions(product);
          if (applicator) {
            const alternate = presets.brushPreset(applicator);
            if (!alternate || !presets.brushCompatible(alternate, product))
              return { error: 'Applicateur incompatible avec le produit' };
            Object.assign(brush, alternate.settings, { brush: alternate.id, brushAngle: 0 });
          }
          lab.setOptions({
            ...lab.options,
            ...brush,
            radius,
            ...settings,
            productId: product.id,
            tool,
            before: false,
            view: 'material',
            brushUnlimited: !emptyBrush,
            ...(emptyBrush ? { brushLoad: 0 } : {}),
          });
          if (emptyBrush && !lab.refillBrush()) return { error: 'Réserve vide indisponible' };
          const { brush: brushId, pressure, flow, brushLoad } = lab.options;
          return { brush: brushId, pressure, flow, brushLoad, radius, allowedRegions: product.allowedRegions };
        },
        {
          id: step.product,
          tool: step.tool,
          radius: step.radius,
          applicator: step.brush,
          settings: step.settings,
          emptyBrush: step.emptyBrush,
        },
      );
      if (added.error) {
        log.refused = added.error;
        console.log(JSON.stringify(log));
        await writeReport();
        continue;
      }
      log.brush = added.brush;
      log.settings = { radius: added.radius, load: added.brushLoad, flow: added.flow, pressure: added.pressure };
      const highlight =
        step.tool === 'deposit' && step.product.startsWith('highlighter-') && step.zones.includes('haut_pommette');
      const frame = String(index + 1).padStart(2, '0');
      if (highlight)
        log.highlighter = {
          before: (await captureDetail(page, capture, pin, 'highlighter', `${shots}/${frame}-avant`)).open,
        };
      const before = await currentCount();
      let lastPose;
      for (let coat = 0; coat < step.coats; coat++) {
        for (const name of step.zones) {
          const zone = recipes.zones[name],
            pose = zone.pose ?? 'open',
            target = zone.surface ?? 'skin';
          const expectedRegions =
            zone.regions?.filter(region => added.allowedRegions.includes(region)) ?? added.allowedRegions;
          if (pose !== lastPose) {
            await pin(pose);
            lastPose = pose;
          }
          await page.evaluate(faceTarget => {
            const lab = window.__makeupLab;
            if (lab.options.faceTarget !== faceTarget) lab.setOptions({ ...lab.options, faceTarget });
          }, zone.faceTarget ?? 'all');
          const paths = zone.mirror
            ? [...zone.paths, ...zone.paths.map(path => path.map(([u, v]) => [1 - u, v]))]
            : zone.paths;
          for (const [index, path] of paths.entries()) {
            await settled(false, target === 'eyelashes');
            const radius = zone.pathRadii?.[index % zone.paths.length] ?? step.radius;
            const at = await page.evaluate(
              ({ path, target, radius }) => {
                const lab = window.__makeupLab;
                if (lab.options.radius !== radius) lab.setOptions({ ...lab.options, radius });
                return path.map(([u, v]) => {
                  const point = lab.screenPoint({ u, v }, target);
                  const hit = point && window.__lookTemplateModules.inspectPoint(lab, point);
                  return { uv: [u, v], point, hit, delta: hit?.uv ? Math.hypot(hit.uv.u - u, hit.uv.v - v) : null };
                });
              },
              { path, target, radius },
            );
            for (const anchor of at) {
              anchor.failure = !anchor.point
                ? 'UV sans projection'
                : anchor.hit?.surface !== target
                  ? 'Autre surface au premier rayon'
                  : !expectedRegions.includes(anchor.hit.region)
                    ? 'Région inattendue'
                    : null;
            }
            const trace = {
              zone: name,
              pose,
              target,
              radius,
              expectedRegions,
              coat: coat + 1,
              index,
              at,
              strokes: 0,
              regions: [],
              samples: 0,
            };
            log.paths.push(trace);
            const pathStart = await currentCount();
            const runs = [[]];
            for (const anchor of at) {
              if (!anchor.failure) runs.at(-1).push(anchor.point);
              else if (runs.at(-1).length) runs.push([]);
            }
            for (const valid of runs.filter(run => run.length)) {
              await paint(page, zone.zigzag ? zigzagScreen(valid, zone.zigzag) : valid, step);
            }
            await settled(false);
            Object.assign(trace, await strokeSummary(page, pathStart));
          }
        }
      }
      Object.assign(log, await strokeSummary(page, before));
      log.unusableAnchors = log.paths.reduce(
        (count, path) => count + path.at.filter(anchor => anchor.failure).length,
        0,
      );
      if (step.product.startsWith('mascara-') && log.strokes)
        log.lashCoating = await measureLashCoating(page, step.product);
      if (step.emptyBrush && log.strokes) log.browFilm = await measureBrowFilm(page, step.product);
      if (highlight) {
        log.highlighter.after = (
          await captureDetail(page, capture, pin, 'highlighter', `${shots}/${frame}-apres`)
        ).open;
        if (lastPose && lastPose !== 'open') await pin(lastPose);
      }
      await capture(`${shots}/${frame}-${step.product}-${lastPose}.png`);
      if (step.product.startsWith('fond-teint-'))
        await captureSkinRegions(page, capture, `${shots}/${frame}-${step.product}`);
      if (lastPose !== 'open') {
        await pin('open');
        await capture(`${shots}/${frame}-${step.product}-open.png`);
      }
      if (step.tool === 'smudge')
        log.blenderReserve = await page.evaluate(() => window.__makeupLab.diagnostics().blenderReserve);
      console.log(JSON.stringify({ ...log, paths: log.paths.length }));
      await writeReport();
    }
    await pin('open');
    await capture(`${out}/${prefix}.png`);
    for (const detail of details) {
      entry.details.after[detail] = await captureDetail(page, capture, pin, detail, `${out}/${prefix}`);
    }
    if (primaryDetail) entry.detailAfter = entry.details.after[primaryDetail];
    // CLOSEUP=1 : gros plan des yeux (cadrage Yeux du studio), œil ouvert puis regard levé, pour juger cils et mascara.
    if (process.env.CLOSEUP === '1') {
      await page.evaluate(() => window.__makeupLab.view('eyes'));
      for (const pose of ['open', 'up']) {
        await pin(pose);
        await capture(`${out}/${prefix}-gros-plan-yeux-${pose}.png`, box);
      }
      await page.evaluate(() => window.__makeupLab.view('front'));
      await pin('open');
    }
    if (template.id === 'old-hollywood') {
      await page.evaluate(() => window.__makeupLab.view('right'));
      await capture(`${out}/${prefix}-trois-quarts.png`);
    }
    const look = await page.evaluate(() => window.__makeupLab.exportLook());
    await writeFile(`${out}/${prefix}.look.json`, JSON.stringify(look));
    const diagnostics = await page.evaluate(() => {
      const d = window.__makeupLab.diagnostics();
      return { paintingBackend: d.paintingBackend, backend: d.backend, cells: d.gpuCells };
    });
    Object.assign(entry, {
      totalStrokes: look.strokes.length,
      layers: look.layers.length,
      products: look.products.length,
      schema: look.schemaVersion,
      ...diagnostics,
    });
  } finally {
    await browser.close();
  }
}

async function captureSkinRegions(page, capture, prefix) {
  const regions = await page.evaluate(() => {
    const lab = window.__makeupLab;
    return [
      { name: 'front', v: 0.8, width: 290, height: 124 },
      { name: 'nez', v: 0.53, width: 146, height: 118 },
    ]
      .map(({ name, v, width, height }) => {
        const center = lab.screenPoint({ u: 0.5, v }, 'skin');
        return center && { name, framing: { x: center.x - width / 2, y: center.y - height / 2, width, height } };
      })
      .filter(Boolean);
  });
  for (const region of regions) await capture(`${prefix}-${region.name}.png`, region.framing);
}

const detailByStyle = {
  'clean-girl': ['cheeks', 'brows', 'lips'],
  smoky: ['eyes', 'lips'],
  'old-hollywood': ['eyes', 'cheeks', 'lips'],
  latte: ['eyes', 'cheeks', 'lips'],
  'soft-glam': ['eyes', 'cheeks'],
  douyin: ['eyes', 'cheeks', 'lips'],
};

const detailTargets = {
  eyes: {
    center: [0.5, 0.643],
    width: 275,
    height: 96,
    name: 'yeux',
    groups: {
      externe: [
        [0.312, 0.655],
        [0.323, 0.663],
        [0.34, 0.662],
      ],
      racine: [
        [0.306536, 0.643887],
        [0.325223, 0.647727],
        [0.348527, 0.649563],
      ],
      corps: [
        [0.346, 0.6524],
        [0.358, 0.653],
        [0.372, 0.651],
      ],
      interne: [
        [0.392, 0.65],
        [0.406, 0.645],
      ],
      // Profil vertical au tiers externe, de la racine des cils vers le sourcil (règles de couleur de
      // knowledge/maquillage) : profil0 à la racine, profil3-4 = transition au-dessus du pli.
      profil0: [[0.3, 0.648]],
      profil1: [[0.3, 0.658]],
      profil2: [[0.3, 0.668]],
      profil3: [[0.3, 0.678]],
      profil4: [[0.3, 0.688]],
      profil5: [[0.3, 0.698]],
    },
  },
  lips: {
    center: [0.5, 0.298],
    width: 161,
    height: 84,
    name: 'levres',
    groups: {
      centre: [
        [0.483, 0.323],
        [0.5, 0.319],
        [0.517, 0.323],
        [0.483, 0.295],
        [0.5, 0.293],
        [0.517, 0.295],
      ],
      bord: [
        [0.435, 0.324],
        [0.565, 0.324],
        [0.435, 0.286],
        [0.565, 0.286],
      ],
      // Règle levres.rouge-plein (knowledge/maquillage) : un rouge va jusqu'aux commissures et au contour.
      commissures: [
        [0.392, 0.308],
        [0.608, 0.308],
        [0.396, 0.301],
        [0.604, 0.301],
      ],
      arc: [
        [0.47, 0.345],
        [0.5, 0.344],
        [0.53, 0.345],
      ],
      // Entre les chemins : la bande pâle qu'un rayon utile supposé trop large laissait passer.
      entreHaut: [
        [0.45, 0.3305],
        [0.5, 0.331],
        [0.55, 0.3305],
      ],
      entreBas: [
        [0.45, 0.2835],
        [0.5, 0.2805],
        [0.55, 0.2835],
      ],
      bas: [
        [0.48, 0.267],
        [0.5, 0.266],
        [0.52, 0.267],
      ],
    },
  },
  highlighter: {
    center: [0.5, 0.54],
    width: 292,
    height: 140,
    name: 'enlumineur',
    groups: {
      relief: [
        [0.302, 0.578],
        [0.28, 0.5875],
        [0.26, 0.596],
      ],
      creux: [
        [0.23, 0.48],
        [0.27, 0.455],
        [0.31, 0.44],
      ],
    },
  },
  cheeks: {
    center: [0.5, 0.49],
    width: 292,
    height: 113,
    name: 'joues',
    groups: {
      pommette: [
        [0.29, 0.548],
        [0.33, 0.545],
        [0.36, 0.54],
      ],
      contour: [
        [0.28, 0.5],
        [0.33, 0.49],
        [0.36, 0.49],
      ],
      // Sur le chemin creux_joue des recettes (sous la pommette), pour la règle teint.contour-plus-fonce.
      creux: [
        [0.23, 0.48],
        [0.27, 0.455],
        [0.31, 0.44],
      ],
    },
  },
  brows: {
    center: [0.5, 0.733],
    width: 262,
    height: 62,
    name: 'sourcils',
    groups: {
      fibre: [
        [0.335, 0.733],
        [0.36, 0.738],
        [0.382, 0.733],
      ],
    },
  },
};

async function captureDetail(page, capture, pin, detail, prefix) {
  const target = detailTargets[detail],
    poses = detail === 'eyes' ? ['open', 'closed'] : ['open'];
  const measurements = {};
  for (const pose of poses) {
    await pin(pose);
    const samples = await page.evaluate(
      ({ center, width, height, groups, mirror, verifySkin }) => {
        const lab = window.__makeupLab;
        const centerScreen = lab.screenPoint({ u: center[0], v: center[1] }, 'skin');
        if (!centerScreen) return null;
        const framing = { x: centerScreen.x - width / 2, y: centerScreen.y - height / 2, width, height };
        const anchors = Object.fromEntries(
          Object.entries(groups).map(([name, points]) => [
            name,
            (mirror ? [...points, ...points.map(([u, v]) => [1 - u, v])] : points)
              .map(([u, v]) => {
                const at = lab.screenPoint({ u, v }, 'skin');
                if (!at || !verifySkin) return at;
                const hit = window.__lookTemplateModules.inspectPoint(lab, at);
                return hit.surface === 'skin' && hit.uv && Math.hypot(hit.uv.u - u, hit.uv.v - v) <= 0.012
                  ? { ...at, site: [u, v].join('/') }
                  : null;
              })
              .filter(Boolean),
          ]),
        );
        return { framing, anchors };
      },
      { ...target, mirror: detail !== 'lips', verifySkin: detail === 'highlighter' },
    );
    if (!samples) continue;
    const file = `${prefix}-${target.name}-${pose}.png`;
    await capture(file, samples.framing);
    measurements[pose] = await page.evaluate(
      async ({ viewport, anchors }) => {
        const image = new Image();
        image.src = window.__makeupLab.screenshot();
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const scaleX = image.width / viewport.width,
          scaleY = image.height / viewport.height;
        return Object.fromEntries(
          Object.entries(anchors).map(([name, points]) => {
            const rgb = [0, 0, 0];
            const lumas = [];
            for (const point of points) {
              const x = Math.round((point.x - viewport.x) * scaleX),
                y = Math.round((point.y - viewport.y) * scaleY);
              const pixels = ctx.getImageData(x - 2, y - 2, 5, 5).data;
              for (let i = 0; i < pixels.length; i += 4) {
                for (let c = 0; c < 3; c++) rgb[c] += pixels[i + c];
                lumas.push(0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]);
              }
            }
            if (!points.length) return [name, null];
            const [r, g, b] = rgb.map(sum => sum / (25 * points.length));
            lumas.sort((a, b) => a - b);
            // CIELAB (D65) de la couleur moyenne affichée, pour les règles de couleur : L* clarté, C* saturation.
            const lin = c => {
              c /= 255;
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            };
            const [lr, lg, lb] = [r, g, b].map(lin);
            const xyz = [
              (0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047,
              0.2126 * lr + 0.7152 * lg + 0.0722 * lb,
              (0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883,
            ];
            const f = t => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
            const [fx, fy, fz] = xyz.map(f),
              L = 116 * fy - 16,
              A = 500 * (fx - fy),
              B = 200 * (fy - fz);
            return [
              name,
              {
                luma: 0.2126 * r + 0.7152 * g + 0.0722 * b,
                lumaP95: lumas[Math.ceil(lumas.length * 0.95) - 1],
                rougeMoinsVert: r - g,
                sites: points.length,
                ...(points[0]?.site && { visibleSites: points.map(point => point.site) }),
                lab: [L, A, B].map(value => Math.round(value * 100) / 100),
                chroma: Math.round(Math.hypot(A, B) * 100) / 100,
              },
            ];
          }),
        );
      },
      { viewport: await page.locator('.stage canvas').first().boundingBox(), anchors: samples.anchors },
    );
  }
  await pin('open');
  return measurements;
}

async function strokeSummary(page, start) {
  return page.evaluate(start => {
    const lab = window.__makeupLab,
      look = lab.exportLook(),
      strokes = look.strokes.slice(start);
    const regions = [...new Set(strokes.map(stroke => look.layers.find(layer => layer.id === stroke.layerId).region))];
    const contactRegions = window.__lookTemplateModules.sampleRegions?.(lab, strokes);
    return {
      strokes: strokes.length,
      regions,
      contactRegions,
      samples: strokes.reduce((count, stroke) => count + stroke.samples.length, 0),
      grooming: strokes.some(stroke => stroke.grooming),
      pickupGestures: strokes.filter(stroke => stroke.pickup).length,
      pickupModels: [...new Set(strokes.map(stroke => stroke.pickup?.model).filter(Boolean))],
      layerFailure: lab.layerFailure ?? undefined,
      transferModels: [...new Set(strokes.map(stroke => stroke.transfer?.model).filter(Boolean))],
      continuousGestures: strokes.filter(stroke => stroke.surface).length,
      boundaryGestures: strokes.filter(stroke => stroke.surface?.boundary).length,
    };
  }, start);
}

function measureLashCoating(page, productId) {
  // Lecture du checkpoint en mémoire. Aucune archive ni étude courante n'est écrite.
  return page.evaluate(async productId => {
    const { look, checkpoint } = await window.__makeupLab.captureProject();
    const layers = look.layers.filter(
      layer => layer.productId === `${productId}-free` && layer.region.endsWith('Eyelashes'),
    );
    return layers.map(layer => {
      const tile = checkpoint.layout.tiles.find(tile => tile.id === layer.id);
      const resolution = tile.resolution ?? checkpoint.layout.size;
      let cellsWithPigment = 0,
        pigment = 0;
      for (let i = tile.offset; i < tile.offset + tile.width * tile.height; i++) {
        const amount = checkpoint.material[i * 4];
        if (amount > 0) cellsWithPigment++;
        pigment += amount;
      }
      return { region: layer.region, cellsWithPigment, pigmentIntegralUV: pigment / (resolution * resolution) };
    });
  }, productId);
}

function measureBrowFilm(page, productId) {
  return page.evaluate(async productId => {
    const { look, checkpoint } = await window.__makeupLab.captureProject();
    return look.layers
      .filter(layer => layer.productId === `${productId}-free` && layer.region.endsWith('Eyebrow'))
      .map(layer => {
        const tile = checkpoint.layout.tiles.find(tile => tile.id === layer.id);
        let cellsWithFilm = 0;
        for (let i = tile.offset; i < tile.offset + tile.width * tile.height; i++) {
          if (
            checkpoint.scalar[i] ||
            checkpoint.material[i * 4] ||
            checkpoint.material[i * 4 + 1] ||
            checkpoint.material[i * 4 + 2] ||
            checkpoint.material[i * 4 + 3]
          )
            cellsWithFilm++;
        }
        return { region: layer.region, cellsWithFilm };
      });
  }, productId);
}

for (const template of templates) {
  const entry = { id: template.id, label: template.label, steps: [], errors: [] };
  report.templates.push(entry);
  try {
    await run(template, entry);
  } catch (error) {
    entry.errors.push(String(error));
    console.error(error);
    process.exitCode = 1;
  } finally {
    await writeReport();
  }
}

const failed = report.templates.flatMap(template =>
  template.steps.filter(
    step =>
      step.refused ||
      step.layerFailure ||
      !step.strokes ||
      (step.product.startsWith('mascara-') &&
        (!step.grooming ||
          !['rightEyelashes', 'leftEyelashes'].every(side => step.regions.includes(side)) ||
          step.regions.some(region => !region.endsWith('Eyelashes')) ||
          !['rightEyelashes', 'leftEyelashes'].every(side =>
            step.lashCoating?.some(layer => layer.region === side && layer.pigmentIntegralUV > 0),
          ))),
  ),
);
for (const step of failed) console.error(`Dépôt ou support manquant : ${step.product} (${step.zones})`);
if (
  failed.length ||
  report.templates.some(template => template.errors.length || template.paintingBackend !== 'WebGPU compute')
)
  process.exitCode = 1;
