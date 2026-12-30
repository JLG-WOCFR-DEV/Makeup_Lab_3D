// OP-26 · Largeur constante sur la peau (brush-contact-v4), dans le vrai studio. Chrome sans fenêtre, nombres seulement.
// PART=gpu,faces,app   FACES=makeup-neutral,zuri   TOOLS=kabuki,liner   SKIN=off : rayon constant dans l'atlas, pour comparer.
import { readFileSync } from 'node:fs';
import { openStudio } from './op15-studio.mjs';

const started = Date.now(),
  log = text => process.env.VERBOSE && console.log(`      ${((Date.now() - started) / 1000).toFixed(1)} s ${text}`);
const PARTS = (process.env.PART ?? 'gpu,faces,app').split(','),
  FACES = (process.env.FACES ?? 'makeup-neutral').split(','),
  OFF = process.env.SKIN === 'off',
  /** Tolérance de la feuille de route, hors coins de l'œil et ailes du nez. */
  WIDTH = 0.15,
  AMOUNT = 0.02;
let failed = 0;
const check = (name, ok, value = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}`, value);
};

/** Centres des traits, en unité d'atlas. */
const ZONES = [
    ['front', 0.44, 0.83],
    ['pommette', 0.27, 0.5],
    ['joue', 0.33, 0.4],
    ['nez', 0.5, 0.56],
    ['menton', 0.5, 0.17],
  ],
  WAYS = [
    ['—', 1, 0],
    ['|', 0, 1],
  ],
  /**
   * Pinceau, rayon d'atlas (0,006 = 2,5 mm). Le liner, dont la mèche plate ne couvre que deux cellules de peau, est affiché
   * sans être jugé : sa finesse dépend de la grille, pas de la taille du pinceau.
   */
  TOOLS = [
    ['kabuki', 0.014, true],
    ['liner', 0.006, false],
  ].filter(([brush]) => (process.env.TOOLS ?? 'kabuki').split(',').includes(brush));

/** Outils de mesure de la page : tracé en mm sur la peau, film peint sous un point, largeur à mi-hauteur. */
async function measuring(page) {
  await page.evaluate(async off => {
    const { lab, calm, clear, wanted, product, wait } = window.__op15,
      world = uv => lab.surface.paintWorldPoint(uv, 'skin');
    const reset = async skinWidth => {
      await clear();
      Object.assign(wanted, { skinWidth });
      lab.setOptions({ ...lab.options, ...wanted });
      await lab.setKit([lab.exportLook().products.find(entry => entry.id === product)]);
      await calm();
      lab.simulationPlaying = false;
      return lab.exportLook().schemaVersion;
    };
    /** Déplacement de l'atlas qui fait `mm` sur la peau, dans la direction (x, y). */
    const step = (uv, x, y, mm) => {
      const h = 0.002,
        length =
          world({ u: uv.u - x * h, v: uv.v - y * h }).distanceTo(world({ u: uv.u + x * h, v: uv.v + y * h })) * 10;
      return (mm / length) * 2 * h;
    };
    const film = async () => {
      const { layout, material } = await lab.gpu.checkpoint(lab.exportLook());
      let total = 0;
      for (const value of material) total += value;
      return {
        total,
        at: ({ u, v }) => {
          let sum = 0;
          for (const tile of layout.tiles) {
            const size = tile.resolution ?? layout.size,
              x = u * size - 0.5 - tile.x,
              y = (1 - v) * size - 0.5 - tile.y,
              i = Math.floor(x),
              j = Math.floor(y);
            if (i < 0 || j < 0 || i >= tile.width - 1 || j >= tile.height - 1) continue;
            for (const [di, dj, w] of [
              [0, 0, (1 - x + i) * (1 - y + j)],
              [1, 0, (x - i) * (1 - y + j)],
              [0, 1, (1 - x + i) * (y - j)],
              [1, 1, (x - i) * (y - j)],
            ])
              sum += w * material[(tile.offset + (j + dj) * tile.width + i + di) * 4];
          }
          return sum;
        },
      };
    };
    /** Coupe du trait en `uv`, à angle droit sur la peau : film au milieu et largeur à mi-hauteur, en mm. */
    const section = (paint, uv, x, y) => {
      const h = 0.002,
        along = world({ u: uv.u + x * h, v: uv.v + y * h }).sub(world({ u: uv.u - x * h, v: uv.v - y * h })),
        du = world({ u: uv.u + h, v: uv.v }).sub(world({ u: uv.u - h, v: uv.v })),
        dv = world({ u: uv.u, v: uv.v + h }).sub(world({ u: uv.u, v: uv.v - h })),
        // n·along = 0 : la perpendiculaire sur la peau n'est pas celle de l'atlas.
        a = -dv.dot(along),
        b = du.dot(along),
        n = Math.hypot(a, b),
        unit = step(uv, a / n, b / n, 0.1),
        points = [];
      for (let k = -60; k <= 60; k++) {
        const t = k * unit,
          at = { u: uv.u + (a / n) * t, v: uv.v + (b / n) * t };
        points.push({ film: paint.at(at), p: world(at) });
      }
      const peak = Math.max(...points.slice(50, 71).map(point => point.film)),
        middle = points.findIndex(point => point.film === peak);
      let width = 0;
      for (const way of [-1, 1])
        for (let i = middle; points[i + way] && points[i].film >= peak / 2; i += way)
          width += points[i].p.distanceTo(points[i + way].p) * 10;
      return { peak, width };
    };
    window.__width = { lab, reset, step, film, section, world, wait, off };
  }, OFF);
}
async function draw(page, points) {
  await page.mouse.move(points[0].x, points[0].y);
  await page.mouse.down();
  for (const at of points.slice(1)) {
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  await page.evaluate(async () => {
    await window.__op15.wait(60);
    await window.__op15.calm();
    window.__op15.lab.simulationPlaying = false;
  });
}
/** Trajet à l'écran d'un trait de `mm` millimètres centré en (u, v). */
const track = (page, u, v, x, y, mm = 18) =>
  page.evaluate(
    ([u, v, x, y, mm]) => {
      const { lab, step } = window.__width,
        half = step({ u, v }, x, y, mm / 2);
      return Array.from({ length: 25 }, (_, i) => {
        const t = half * (i / 12 - 1);
        return lab.screenPoint({ u: u + x * t, v: v + y * t }, 'skin');
      });
    },
    [u, v, x, y, mm],
  );
/** Largeur à mi-hauteur du même pinceau sur une peau non étirée et une grille fine, en part du diamètre annoncé. */
const flatWidth = (page, way) =>
  page.evaluate(
    async ([root, [, x, y]]) => {
      const { regionCode } = await import(`${root}/packages/face-canonical/src/model.ts`),
        { PaintAtlas } = await import(`${root}/packages/paint-engine/src/atlas.ts`),
        look = window.__width.lab.exportLook(),
        stroke = structuredClone(look.strokes[0]),
        layer = look.layers.find(entry => entry.id === stroke.layerId),
        product = look.products.find(entry => entry.id === layer.productId),
        size = 1024,
        half = size / 2,
        atlas = new PaintAtlas(size, new Uint8Array(size * size).fill(regionCode(layer.region)));
      delete look.atlasDensity;
      look.layers = [layer];
      look.strokes = [];
      atlas.configureSimulation(look);
      stroke.radiusUV = 0.05;
      stroke.surface.layerIds = [layer.id];
      delete stroke.surface.continuation;
      stroke.samples = Array.from({ length: 21 }, (_, i) => {
        const { footprint, ...sample } = stroke.samples[0];
        return {
          ...sample,
          ...(footprint && { footprint: [1, 0, 1] }),
          uv: { u: 0.5 + x * 0.02 * (i - 10), v: 0.5 + y * 0.02 * (i - 10) },
          tMs: i * 16,
        };
      });
      atlas.applyStroke(stroke, product, layer);
      const film = atlas.materialFields.get(layer.id),
        cut = Array.from({ length: size }, (_, k) => film[(x ? k * size + half : half * size + k) * 4]),
        peak = Math.max(...cut);
      return cut.filter(value => value >= peak / 2).length / size / 0.1;
    },
    [`/@fs${process.cwd()}`, way],
  );

if (PARTS.includes('gpu')) {
  const { page, close, errors } = await openStudio({ product: 'fond-teint-dore' });
  try {
    const result = await page.evaluate(
      async root => (await import(`${root}/scripts/stroke-width-qualification.ts`)).qualifyStrokeWidth(),
      `/@fs${process.cwd()}`,
    );
    check('carte graphique = processeur, chaque geste', result.field <= 1e-5 && result.tool <= 1e-6, {
      gestes: result.strokes,
      champ: result.field.toExponential(2),
      outil: result.tool.toExponential(2),
    });
    check('de la matière est déposée', result.painted > 0, result.painted);
    check('rejeu identique au bit près', result.changed === 0, result.changed);
    check('empreintes groupées ou une par une : mêmes bits', result.split === 0 && result.together > 0, {
      cellules: result.split,
      groupées: result.together,
    });
    check('aucune erreur de la carte graphique', !result.errors.length && !errors.length, [
      ...result.errors,
      ...errors,
    ]);
  } finally {
    await close();
  }
}

if (PARTS.includes('faces'))
  for (const face of FACES) {
    const { page, close, errors } = await openStudio({ product: 'fond-teint-dore', face });
    try {
      await measuring(page);
      await page.evaluate(async () => {
        const { lab, wait } = window.__width;
        lab.view('front');
        await wait(900);
      });
      for (const [brush, radius, judged] of TOOLS) {
        const ratios = [],
          labels = [];
        let version = '';
        for (const way of WAYS) {
          const [mark, x, y] = way;
          version = await page.evaluate(
            ([brush, radius]) => {
              Object.assign(window.__op15.wanted, {
                brush,
                radius,
                flow: 1,
                pressure: 0.8,
                brushUnlimited: true,
                brushSymmetry: false,
                brushStabilization: 'off',
              });
              return window.__width.reset(window.__width.off ? undefined : 'brush-contact-v4');
            },
            [brush, radius],
          );
          log(`${brush} ${mark} prêt`);
          for (const [, u, v] of ZONES) await draw(page, await track(page, u, v, x, y));
          log('peint');
          const flat = await flatWidth(page, way),
            widths = await page.evaluate(
              async ([zones, x, y]) => {
                const { film, section } = window.__width,
                  paint = await film();
                return zones.map(([, u, v]) => section(paint, { u, v }, x, y).width);
              },
              [ZONES, x, y],
            );
          log('mesuré');
          widths.forEach((width, i) => {
            ratios.push(width / (2 * radius * 210 * flat));
            labels.push(`${ZONES[i][0]} ${mark} ${ratios.at(-1).toFixed(2)}`);
          });
        }
        check(`${face} : format de l'étude`, version === (OFF ? '0.24.0' : '0.26.0'), version);
        const range = `${Math.min(...ratios).toFixed(2)} à ${Math.max(...ratios).toFixed(2)}`;
        console.log(`      ${brush} ${(radius * 420).toFixed(1)} mm · ${labels.join(' · ')}`);
        if (judged)
          check(
            `${face}, ${brush} : largeur à ±15 %`,
            ratios.every(r => Math.abs(r - 1) <= WIDTH),
            range,
          );
        else console.log(`info  ${face}, ${brush} :`, range);
      }
      console.log(`      table : ${(await page.evaluate(() => window.__width.lab.skinWidthTable.cost)).toFixed(0)} ms`);
      check(`${face} : aucune erreur`, !errors.length, errors);
    } finally {
      await close();
    }
  }
if (PARTS.includes('app')) {
  const { page, close, errors } = await openStudio({ product: 'fond-teint-dore' });
  try {
    await measuring(page);
    const styles = JSON.parse(readFileSync('apps/web-studio/src/assets/style-examples/clean-girl.look.json', 'utf8'));
    await page.evaluate(async () => {
      const { lab, reset, wait } = window.__width;
      Object.assign(window.__op15.wanted, {
        brush: 'kabuki',
        radius: 0.014,
        flow: 1,
        pressure: 0.8,
        brushSymmetry: false,
        brushStabilization: 'off',
      });
      await reset('brush-contact-v4');
      lab.view('front');
      await wait(900);
      window.__bits = async () => {
        const { material, scalar } = await lab.gpu.checkpoint(lab.exportLook());
        return [material, scalar].map(field => new Uint32Array(field.buffer.slice(0)));
      };
      window.__same = (a, b) =>
        a.every((field, i) => field.length === b[i].length && field.every((v, k) => v === b[i][k]));
    });
    const cheek = await track(page, 0.33, 0.45, 0, 1);
    await draw(page, cheek);
    const history = await page.evaluate(async () => {
      const { lab } = window.__width,
        { calm } = window.__op15,
        painted = await window.__bits(),
        look = lab.exportLook();
      await lab.undo();
      await calm();
      lab.simulationPlaying = false;
      const undone = await window.__bits(),
        left = lab.exportLook().strokes.length;
      await lab.redo();
      await calm();
      lab.simulationPlaying = false;
      const redone = await window.__bits();
      await lab.load(JSON.parse(JSON.stringify(look)));
      await calm();
      lab.simulationPlaying = false;
      const loaded = await window.__bits(),
        stroke = look.strokes[0];
      return {
        model: stroke.contact.model,
        shaped: stroke.samples.every(sample => sample.footprint?.length === 3),
        left,
        empty: undone.every(field => field.every(value => value === 0)),
        redo: window.__same(painted, redone),
        reload: window.__same(painted, loaded),
        picked: lab.exportLook().schemaVersion,
      };
    });
    check('le geste porte son ovale', history.model === 'brush-contact-v4' && history.shaped, history.model);
    check('annuler efface tout', history.left === 0 && history.empty);
    check('rétablir rend les mêmes champs au bit près', history.redo);
    check('rouvrir le look rend les mêmes champs au bit près', history.reload, history.picked);

    await page.evaluate(async () => {
      Object.assign(window.__op15.wanted, { brushSymmetry: false });
      await window.__width.reset('brush-contact-v4');
      Object.assign(window.__op15.wanted, { brushSymmetry: true });
      const { lab } = window.__width;
      lab.setOptions({ ...lab.options, ...window.__op15.wanted });
    });
    await draw(page, await track(page, 0.33, 0.45, 0, 1));
    const mirror = await page.evaluate(async () => {
      const { lab, film } = window.__width;
      await window.__op15.wait(500);
      await window.__op15.calm();
      lab.simulationPlaying = false;
      const { strokes } = lab.exportLook(),
        paint = await film(),
        sides = [0, 0];
      for (let i = 0; i < 160; i++)
        for (let j = 0; j < 160; j++) {
          const u = 0.27 + (0.12 * i) / 160,
            v = 0.36 + (0.18 * j) / 160;
          sides[0] += paint.at({ u, v });
          sides[1] += paint.at({ u: 1 - u, v });
        }
      return {
        strokes: strokes.length,
        ratio: sides[1] / sides[0],
        turned: strokes[1]?.samples[0].footprint?.[1] === -strokes[0].samples[0].footprint[1],
      };
    });
    check('symétrie : ovale retourné', mirror.strokes === 2 && mirror.turned, mirror.strokes);
    check('symétrie : même matière à ±2 %', Math.abs(mirror.ratio - 1) <= AMOUNT, mirror.ratio.toFixed(4));

    const older = await page.evaluate(async look => {
      const { lab } = window.__width;
      Object.assign(window.__op15.wanted, { brushSymmetry: false });
      await lab.load(look);
      await window.__op15.calm();
      const product = lab.exportLook().products[0].id;
      Object.assign(window.__op15.wanted, { productId: product });
      lab.setOptions({ ...lab.options, ...window.__op15.wanted });
      return { version: lab.exportLook().schemaVersion, strokes: lab.exportLook().strokes.length };
    }, styles);
    await draw(page, await track(page, 0.33, 0.45, 0, 1));
    const kept = await page.evaluate(() => {
      const look = window.__width.lab.exportLook(),
        last = look.strokes.at(-1);
      return {
        version: look.schemaVersion,
        strokes: look.strokes.length,
        model: last.contact?.model,
        shaped: last.samples.some(sample => sample.footprint),
      };
    });
    check(
      'une ancienne étude garde son format et son contact',
      kept.version === older.version &&
        kept.strokes > older.strokes &&
        kept.model !== 'brush-contact-v4' &&
        !kept.shaped,
      kept,
    );
    check('aucune erreur', !errors.length, errors);
  } finally {
    await close();
  }
}

if (failed) console.error(`${failed} contrôle(s) en échec`);
process.exit(failed ? 1 : 0);
