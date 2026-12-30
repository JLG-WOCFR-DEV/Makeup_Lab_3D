// OP-25 · guide du blush (blush-guide-v1), partie moteur : voile mesuré sur la peau, zones touchées, distance à l'œil et au
// nez, bords, frontière joue/teint, annulation unique, durée. `FACES=` (les neuf par défaut), `CPU=1` pour le repli CPU.
import { mkdirSync, writeFileSync } from 'node:fs';
import { openStudio } from './op15-studio.mjs';

const faces = (process.env.FACES ?? 'makeup-neutral,ada,aera,aoi,asha,lani,tuya,vivian,zuri').split(','),
  cpu = process.env.CPU === '1',
  product = process.env.PRODUCT ?? 'blush-rose',
  /** Contrôle négatif : chaque couche perd son milieu, « sans trou » doit échouer partout. */
  hole = process.env.HOLE === '1',
  /** `EXTREME=1` : formes aux bornes des curseurs, au lieu des formes de départ. */
  extreme = process.env.EXTREME === '1',
  failures = [],
  report = {};
const check = (name, ok, detail) => {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail === undefined ? '' : ` · ${detail}`}`);
};
for (const face of faces) {
  const { page, errors, close } = await openStudio({ product, step: 'sculpt', face, cpu });
  try {
    const out = await page.evaluate(measure, { root: process.cwd(), hole, extreme });
    report[face] = out;
    for (const [id, row] of Object.entries(out.presets)) {
      const tag = `${face} · ${id}`;
      check(
        `${tag} : joues et teint seulement`,
        row.zones.split(',').every(zone => ['faceSkin', 'leftCheek', 'rightCheek'].includes(zone)) && !row.forbidden,
        `${row.zones}, ${row.forbidden} cellules interdites`,
      );
      check(`${tag} : loin de l’œil et du sourcil`, row.over <= 0.5, `${row.over} mm au-dessus du plafond`);
      check(`${tag} : loin de l’aile du nez`, row.nose >= 7, `${row.nose} mm`);
      check(`${tag} : dans les pointillés`, row.spill <= 0.03, `${row.spill} de la matière dehors`);
      check(`${tag} : bord aussi doux que le pinceau`, row.fade >= 0.95, `${row.fade} fois le bord d’une couche seule`);
      check(
        `${tag} : sans trou ni couture`,
        row.even >= 0.85,
        `le creux le plus marqué vaut ${row.even} de ses voisins`,
      );
      check(`${tag} : deux joues pareilles`, Math.abs(row.balance - 1) <= 0.12, `rapport ${row.balance}`);
      check(`${tag} : aperçu entier`, row.missing <= 4, `${row.missing} points sans peau sur ${row.outline}`);
      check(`${tag} : points visibles de face`, !row.lost, `${row.lost} perdus`);
      check(
        `${tag} : un appui, une annulation, un retour exact`,
        row.undone && row.redone,
        `${row.strokes} gestes${row.undone && row.redone ? '' : `, annulé ${row.undone}, revenu ${row.redone}, ${row.back}`}`,
      );
      if (!cpu) check(`${tag} : moins de 0,5 s`, row.ms < 500, `${row.ms} ms, matière moyenne ${row.core}`);
    }
    check(`${face} : aucune erreur de page`, !errors.length, errors.join(' | '));
  } catch (error) {
    check(face, false, String(error.message).slice(0, 400));
  } finally {
    await close();
  }
}
mkdirSync('output/op25', { recursive: true });
writeFileSync(
  `output/op25/blush-guide-${cpu ? 'cpu' : 'gpu'}-${faces.length > 1 ? faces.length : faces[0]}.json`,
  JSON.stringify(report),
);
console.log(failures.length ? `${failures.length} échec(s)` : 'tout est bon');
if (failures.length) process.exitCode = 1;

async function measure({ root, hole, extreme }) {
  const guide = await import('/src/blush-guide.ts'),
    { BlushOverlay } = await import('/src/blush-overlay.ts'),
    { regionClassifier, REGION_IDS } = await import(`/@fs${root}/packages/face-canonical/src/model.ts`),
    { PaintAtlas } = await import(`/@fs${root}/packages/paint-engine/src/atlas.ts`),
    { lab, calm, clear, pose, wait } = window.__op15,
    overlay = new BlushOverlay(lab),
    SIDES = ['right', 'left'],
    powder = lab.exportLook().products.find(entry => entry.id === lab.options.productId).family === 'powder',
    out = { presets: {} };
  if (!overlay.refresh()) throw new Error('Joue introuvable.');
  await pose('open');
  lab.view('front');
  await wait(900);
  /** Matière déposée, lue dans la grille du calque de chaque zone. */
  const film = async () => {
    await calm();
    const look = lab.exportLook(),
      checkpoint = lab.gpu ? await lab.gpu.checkpoint(look) : lab.atlas.checkpoint(look),
      atlas = new PaintAtlas(lab.atlas.size, lab.regions.mask(look), lab.regions.gridsFor(look));
    atlas.configureSimulation(look);
    atlas.restoreCheckpoint(look, checkpoint);
    const classify = regionClassifier(lab.face, look.atlas.regionMaskVersion),
      parts = look.layers.map(layer => ({
        layer,
        grid: atlas.gridOf(layer.id),
        film: atlas.materialFields.get(layer.id),
      })),
      cells = [];
    let forbidden = 0;
    for (const { layer, grid, film } of parts)
      for (let i = 0; film && i < grid.width * grid.height; i++) {
        const laid = film[i * 4] + film[i * 4 + 1];
        if (laid <= 1e-6) continue;
        const uv = {
          u: (grid.x0 + (i % grid.width) + 0.5) / grid.resolution,
          v: 1 - (grid.y0 + Math.floor(i / grid.width) + 0.5) / grid.resolution,
        };
        if (REGION_IDS[grid.mask[i] - 1] !== layer.region || classify(uv) !== layer.region) forbidden++;
        cells.push({ ...uv, zone: layer.region, laid: laid / grid.resolution ** 2 });
      }
    return {
      forbidden,
      cells,
      zones: [...new Set(cells.map(cell => cell.zone))].sort().join(),
      // Une poudre a son grain, cellule par cellule : la mesure en lit la moyenne sur un demi-millimètre.
      at(center) {
        let total = 0;
        for (let k = 0; k < 25; k++)
          total += this.cell({ u: center.u + ((k % 5) - 2) / 2048, v: center.v + (Math.floor(k / 5) - 2) / 2048 });
        return total / 25;
      },
      cell({ u, v }) {
        let best = 0;
        for (const { grid, film } of parts) {
          const x = Math.floor(u * grid.resolution) - grid.x0,
            y = Math.floor((1 - v) * grid.resolution) - grid.y0;
          if (film && x >= 0 && y >= 0 && x < grid.width && y < grid.height)
            best = Math.max(best, film[(y * grid.width + x) * 4] + film[(y * grid.width + x) * 4 + 1]);
        }
        return best;
      },
    };
  };
  const inside = (p, ring) => {
      let odd = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
        if (
          ring[i].v > p.v !== ring[j].v > p.v &&
          p.u < ((ring[j].u - ring[i].u) * (p.v - ring[i].v)) / (ring[j].v - ring[i].v) + ring[i].u
        )
          odd = !odd;
      return odd;
    },
    mean = list => list.reduce((sum, v) => sum + v, 0) / list.length,
    sum = list => list.reduce((total, cell) => total + cell.laid, 0),
    skins = overlay.skin,
    /** Matière à un point de la joue, en mm. */
    read = (paint, side, point) => {
      const uv = skins[side].at(point);
      return paint.at(side === 'right' ? uv : { u: 1 - uv.u, v: uv.v });
    };
  /** Profil en travers du voile, moyenné sur 6 mm de long. */
  const cut = (paint, shape, side, i) => {
    const line = guide.blushLine(shape, skins),
      a = line[i - 2],
      b = line[i + 2],
      size = Math.hypot(b.x - a.x, b.y - a.y),
      [tx, ty] = [(b.x - a.x) / size, (b.y - a.y) / size],
      profile = Array.from({ length: shape.width * 2 + 1 }, (_, k) => {
        const mm = -shape.width / 2 + k / 2;
        return mean(
          [-3, -2, -1, 0, 1, 2, 3].map(s =>
            read(paint, side, { x: line[i].x + tx * s - ty * mm, y: line[i].y + ty * s + tx * mm }),
          ),
        );
      }),
      top = Math.max(...profile),
      last = share => {
        const k = profile.findLastIndex(laid => laid >= share * top);
        return (k + (profile[k] - share * top) / Math.max(1e-9, profile[k] - (profile[k + 1] ?? 0))) / 2;
      };
    return { mean: mean(profile), fade: last(0.25) - last(0.75) };
  };
  const edge = (start, height, length, lift, width) => ({ shape: { start, height, length, lift, width, depth: 1 } }),
    shapes = extreme
      ? {
          'large et haut': edge(8, 24, 54, 42, 30),
          'large et bas': edge(8, 3, 54, 0, 30),
          'court et large': edge(8, 3, 26, 0, 30),
          'court et raide': edge(30, 24, 26, 42, 30),
          'loin et haut': edge(30, 24, 54, 42, 14),
          'fin et bas': edge(8, 3, 54, 42, 14),
        }
      : guide.BLUSH_PRESETS;
  for (const [id, { shape }] of Object.entries(shapes)) {
    await clear();
    const strokes = overlay
        .strokes(shape)
        .flatMap(stroke =>
          hole
            ? [
                stroke.samples.slice(0, stroke.samples.length * 0.3),
                stroke.samples.slice(stroke.samples.length * 0.7),
              ].map(samples => ({ ...stroke, samples }))
            : [stroke],
        ),
      settings = guide.blushSettings(shape, powder),
      coats = guide.BLUSH_TRACE.coats.length;
    // Témoin : une seule couche du même pinceau, au même endroit.
    await lab.traceGuide(
      strokes.filter((_, k) => k % coats === 2),
      settings,
    );
    const alone = await film();
    await clear();
    const started = performance.now(),
      press = await lab.traceGuide(strokes, settings),
      ms = performance.now() - started;
    if (typeof press === 'string') throw new Error(press);
    const paint = await film(),
      rings = SIDES.map(side => guide.blushOutline(shape, side, skins)),
      total = sum(paint.cells),
      // Dernière rangée de la carte sous le plafond, et colonne la plus proche du nez, où il reste de la matière.
      peak = Math.max(
        ...Array.from({ length: 21 }, (_, k) => read(paint, 'right', guide.blushLine(shape, skins)[k + 6])),
      ),
      cores = { right: [], left: [] };
    let over = -Infinity,
      nose = Infinity,
      fade = Infinity,
      even = Infinity;
    for (const side of SIDES) {
      for (let x = 0; x <= 70; x++)
        for (let y = -10; y <= 64; y++)
          if (read(paint, side, { x, y }) > peak * 0.02) {
            over = Math.max(over, y - skins[side].ceiling(x));
            nose = Math.min(nose, Math.hypot(x, y));
          }
      const line = guide.blushLine(shape, skins),
        // Les bouts se fondent exprès. Un trou, lui, est plus pâle que ce qui l'entoure des deux côtés.
        along = line.slice(2, -2).map((_, i) => cut(paint, shape, side, i + 2).mean);
      even = Math.min(
        even,
        ...along.map((laid, i) => laid / Math.min(Math.max(...along.slice(0, i + 1)), Math.max(...along.slice(i)))),
      );
      for (const i of [10, 16, 22]) {
        const here = cut(paint, shape, side, i);
        fade = Math.min(fade, here.fade / cut(alone, shape, side, i).fade);
        cores[side].push(here.mean);
      }
    }
    overlay.setShape(shape);
    const drawn = overlay.frame(),
      outline = rings[0].length + rings[1].length,
      lost = SIDES.flatMap(side => [...drawn[side].outline, ...Object.values(drawn[side].handles)]).filter(
        spot => !spot?.front,
      ).length,
      journal = () => JSON.stringify(lab.exportLook().strokes),
      traced = journal(),
      count = lab.exportLook().strokes.length;
    // Annuler est refusé tant que le studio est occupé : le bouton est alors éteint.
    await calm();
    await lab.undo();
    await calm();
    const undone = lab.exportLook().strokes.length === 0;
    await lab.redo();
    await calm();
    out.presets[id] = {
      ms: Math.round(ms),
      core: +mean([...cores.right, ...cores.left]).toFixed(2),
      strokes: count,
      zones: paint.zones,
      forbidden: paint.forbidden,
      over: +over.toFixed(1),
      nose: +nose.toFixed(1),
      spill: +(sum(paint.cells.filter(cell => !rings.some(ring => inside(cell, ring)))) / total).toFixed(3),
      fade: +fade.toFixed(2),
      even: +even.toFixed(2),
      balance: +(mean(cores.right) / mean(cores.left)).toFixed(2),
      outline,
      missing: outline - drawn.right.outline.length - drawn.left.outline.length,
      lost,
      undone,
      redone: journal() === traced,
      back: `${lab.exportLook().strokes.length} gestes au retour`,
    };
  }
  return out;
}
