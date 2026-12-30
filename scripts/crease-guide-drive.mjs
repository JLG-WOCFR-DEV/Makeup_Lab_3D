// OP-25 · guide du creux (crease-guide-v1), partie moteur : fondu mesuré sur la peau, zones touchées, part visible yeux
// ouverts, annulation unique, durée. `FACES=` (les neuf par défaut), `CPU=1` pour le repli CPU.
import { mkdirSync, writeFileSync } from 'node:fs';
import { openStudio } from './op15-studio.mjs';

const faces = (process.env.FACES ?? 'makeup-neutral,ada,aera,aoi,asha,lani,tuya,vivian,zuri').split(','),
  cpu = process.env.CPU === '1',
  failures = [],
  report = {};
const check = (name, ok, detail) => {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail === undefined ? '' : ` · ${detail}`}`);
};
for (const face of faces) {
  const { page, errors, close } = await openStudio({ product: 'fard-chocolat', face, cpu });
  try {
    const out = await page.evaluate(measure, process.cwd());
    report[face] = out;
    for (const [id, row] of Object.entries(out.presets)) {
      const tag = `${face} · ${id}`;
      check(
        `${tag} : paupières et tempe seulement`,
        row.zones.split(',').every(zone => ['faceSkin', 'leftEyelid', 'rightEyelid'].includes(zone)) && !row.forbidden,
        `${row.zones}, ${row.forbidden} cellules interdites`,
      );
      check(`${tag} : sourcil libre`, row.brow >= 1, `${row.brow} mm sous le sourcil`);
      check(`${tag} : dans les pointillés`, row.spill <= 0.03, `${row.spill} de la matière dehors`);
      check(`${tag} : visible yeux ouverts`, row.seen >= 0.9, `${row.seen} de la matière`);
      // Couches empilées : le bord du haut ne doit pas être plus raide que celui de l'estompe seule.
      check(`${tag} : bord aussi doux que l’estompe`, row.fade >= 0.95, `${row.fade} fois le bord d’une couche seule`);
      check(`${tag} : paupière mobile libre`, row.lid <= 0.25, `${row.lid} du cœur à 3 mm sous le repli`);
      check(`${tag} : sans trou`, row.even >= 0.4, `le plus pâle vaut ${row.even} du milieu`);
      check(`${tag} : plus soutenu dehors`, row.outer >= 1, `tiers externe ${row.outer} fois l’interne`);
      check(`${tag} : deux yeux pareils`, Math.abs(row.balance - 1) <= 0.12, `rapport ${row.balance}`);
      check(`${tag} : aperçu entier`, row.missing <= 4, `${row.missing} points sans peau sur ${row.outline}`);
      check(`${tag} : aperçu, yeux fermés`, row.shut === 0, `${row.shut} points perdus`);
      check(`${tag} : un appui, une annulation, un retour exact`, row.undone && row.redone, `${row.strokes} gestes`);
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
  `output/op25/crease-guide-${cpu ? 'cpu' : 'gpu'}-${faces.length > 1 ? faces.length : faces[0]}.json`,
  JSON.stringify(report),
);
console.log(failures.length ? `${failures.length} échec(s)` : 'tout est bon');
if (failures.length) process.exitCode = 1;

async function measure(root) {
  const guide = await import('/src/crease-guide.ts'),
    { CreaseOverlay, CREASE_BOXES } = await import('/src/crease-overlay.ts'),
    { PaintAnchorIndex, skinSpot } = await import('/src/surface-picking.ts'),
    { regionClassifier, REGION_IDS } = await import(`/@fs${root}/packages/face-canonical/src/model.ts`),
    { PaintAtlas } = await import(`/@fs${root}/packages/paint-engine/src/atlas.ts`),
    { lab, calm, clear, pose, wait } = window.__op15,
    index = new PaintAnchorIndex(lab.guideSurface.mesh, CREASE_BOXES),
    overlay = new CreaseOverlay(lab),
    SIDES = ['right', 'left'],
    out = { presets: {} };
  if (!overlay.refresh()) throw new Error('Repli introuvable.');
  await pose('open');
  lab.view('eyes');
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
      // Un fard poudre a son grain, cellule par cellule : la mesure en lit la moyenne le long du fondu. Jamais en
      // travers : au bord du repli, deux cellules y font déjà deux millimètres.
      at(center) {
        let total = 0;
        for (let k = -3; k <= 3; k++) total += this.cell({ u: center.u + k / 2048, v: center.v });
        return total / 7;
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
    visible = uv => {
      const anchor = index.find(uv),
        spot = anchor && skinSpot(lab.guideSurface, anchor),
        hit = spot?.front && lab.skinAt(spot.x, spot.y);
      return !!hit && Math.hypot(hit.u - uv.u, hit.v - uv.v) < 0.004;
    },
    mean = list => list.reduce((sum, v) => sum + v, 0) / list.length,
    sum = list => list.reduce((total, cell) => total + cell.laid, 0);
  /** En travers du fondu, à une place de sa ligne, chaque hauteur moyennée sur 8 mm de long. */
  const cut = (paint, shape, side, i) => {
    const skin = overlay.skin[side],
      line = guide.creaseLine(shape, skin),
      at = mm =>
        mean(
          [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(k => {
            const uv = skin.climb(line[i + k], { u: 0, v: Math.sign(mm) || 1 }, Math.abs(mm));
            return paint.at(side === 'right' ? uv : { u: 1 - uv.u, v: uv.v });
          }),
        ),
      profile = Array.from({ length: Math.ceil(shape.width * 4) + 1 }, (_, k) => at(-shape.width / 2 + k / 4)),
      top = Math.max(...profile),
      last = share => {
        const k = profile.findLastIndex(laid => laid >= share * top);
        return (k + (profile[k] - share * top) / Math.max(1e-9, profile[k] - (profile[k + 1] ?? 0))) / 4;
      };
    return {
      mean: mean(profile),
      /** Longueur du fondu vers le sourcil, de 75 % à 25 % du plus fort, en mm. */
      fade: last(0.25) - last(0.75),
      /** Ce qui reste à 3 mm sous le repli. */
      lid: at(-shape.height - shape.width / 2 - 3) / top,
    };
  };
  for (const [id, { shape }] of Object.entries(guide.CREASE_PRESETS)) {
    await clear();
    const strokes = overlay.strokes(shape),
      coats = guide.CREASE_TRACE.coats.length;
    // Témoin : une seule couche de la même estompe, au même endroit.
    await lab.traceGuide(
      strokes.filter((_, k) => k % coats === 1),
      guide.creaseSettings(shape),
    );
    const alone = await film();
    await clear();
    const started = performance.now(),
      press = await lab.traceGuide(strokes, guide.creaseSettings(shape)),
      ms = performance.now() - started;
    if (typeof press === 'string') throw new Error(press);
    const paint = await film(),
      rings = SIDES.map(side => guide.creaseOutline(shape, side, overlay.skin[side])),
      total = sum(paint.cells),
      sampled = paint.cells.filter((_, i) => i % 23 === 0),
      cores = { right: [], left: [] };
    let tick = 0,
      brow = Infinity,
      fade = Infinity,
      lid = 0,
      outer = Infinity,
      even = Infinity;
    for (const side of SIDES) {
      const skin = overlay.skin[side],
        flip = uv => (side === 'right' ? uv : { u: 1 - uv.u, v: uv.v }),
        line = guide.creaseLine(shape, skin),
        // Matière sur toute la largeur du fondu : la ligne du milieu seule verrait ses crêtes, pas ce que l'œil voit.
        core = line.map((_, i) => (i >= 6 && i <= line.length - 7 ? cut(paint, shape, side, i).mean : 0)),
        middle = core.slice(8, -8);
      even = Math.min(even, Math.min(...middle) / mean(middle));
      outer = Math.min(outer, mean(core.slice(24, 34)) / mean(core.slice(6, 16)));
      for (const i of [12, 20, 28]) {
        const here = cut(paint, shape, side, i);
        fade = Math.min(fade, here.fade / cut(alone, shape, side, i).fade);
        lid = Math.max(lid, here.lid);
        cores[side].push(here.mean);
      }
      for (const cell of paint.cells) {
        const uv = flip(cell);
        if (uv.u > 0.46 || tick++ % 11) continue;
        const edge = guide.browAbove(uv.u);
        let mm = 0;
        for (let k = 0; k < 8 && mm < brow; k++)
          mm += skin.span(
            { u: uv.u, v: uv.v + ((edge - uv.v) * k) / 8 },
            { u: uv.u, v: uv.v + ((edge - uv.v) * (k + 1)) / 8 },
          );
        if (edge < uv.v) mm = 0;
        brow = Math.min(brow, mm);
      }
    }
    overlay.setShape(shape);
    const lost = () => {
        const frame = overlay.frame();
        return SIDES.flatMap(side => [...frame[side].outline, ...Object.values(frame[side].handles)]).filter(
          spot => !spot?.front,
        ).length;
      },
      drawn = overlay.frame(),
      outline = rings[0].length + rings[1].length,
      seen = sum(sampled.filter(visible)) / sum(sampled);
    await pose('closed');
    const shut = lost();
    await pose('open');
    const journal = () => JSON.stringify(lab.exportLook().strokes),
      traced = journal(),
      count = lab.exportLook().strokes.length;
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
      brow: +brow.toFixed(1),
      spill: +(sum(paint.cells.filter(cell => !rings.some(ring => inside(cell, ring)))) / total).toFixed(3),
      seen: +seen.toFixed(2),
      fade: +fade.toFixed(2),
      lid: +lid.toFixed(2),
      even: +even.toFixed(2),
      outer: +outer.toFixed(2),
      balance: +(mean(cores.right) / mean(cores.left)).toFixed(2),
      outline,
      missing: outline - drawn.right.outline.length - drawn.left.outline.length,
      shut,
      undone,
      redone: journal() === traced,
    };
  }
  return out;
}
