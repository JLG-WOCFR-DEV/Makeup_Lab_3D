// OP-25 · guide des lèvres (lip-guide-v1), partie moteur : dépôt mesuré en mm sur la peau, zones touchées, annulation
// unique, durée, bouche fermée et ouverte. `FACES=` (les neuf par défaut), `CPU=1` pour le repli CPU.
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
  const { page, errors, close } = await openStudio({ product: 'crayon-levres-nude', face, cpu });
  try {
    const out = await page.evaluate(measure, process.cwd());
    report[face] = out;
    for (const [id, row] of Object.entries(out.presets)) {
      const tag = `${face} · ${id}`;
      check(
        `${tag} : lèvres seulement`,
        row.zones === 'lowerLip,upperLip' && !row.forbidden,
        `${row.zones}, ${row.forbidden} cellules interdites`,
      );
      check(`${tag} : trait continu`, !row.holes, `${row.holes} creux sur ${row.points}`);
      check(
        `${tag} : largeur fidèle`,
        row.gap <= 0.6 && row.worst <= 1.2,
        `écart médian ${row.gap} mm, au pire ${row.worst} mm`,
      );
      check(`${tag} : aperçu entier`, row.missing <= 2, `${row.missing} points sans peau sur ${row.outline}`);
      check(`${tag} : régulier`, row.even >= 0.6, `le plus pâle vaut ${row.even} du milieu`);
      check(`${tag} : deux moitiés pareilles`, Math.abs(row.balance - 1) <= 0.12, `rapport ${row.balance}`);
      check(
        `${tag} : aperçu, bouche fermée et ouverte`,
        row.shut === 0 && row.open === 0,
        `${row.shut} et ${row.open} points perdus`,
      );
      check(`${tag} : un appui, une annulation, un retour exact`, row.undone && row.redone, `${row.strokes} gestes`);
      if (!cpu) check(`${tag} : moins de 0,5 s`, row.ms < 500, `${row.ms} ms`);
    }
    check(`${face} : la bouche s’ouvre pendant l’essai`, out.gape > 2, `${out.gape} mm`);
    check(`${face} : aucune erreur de page`, !errors.length, errors.join(' | '));
  } catch (error) {
    check(face, false, String(error.message).slice(0, 400));
  } finally {
    await close();
  }
}
mkdirSync('output/op25', { recursive: true });
writeFileSync(
  `output/op25/lip-guide-${cpu ? 'cpu' : 'gpu'}-${faces.length > 1 ? faces.length : faces[0]}.json`,
  JSON.stringify(report),
);
console.log(failures.length ? `${failures.length} échec(s)` : 'tout est bon');
if (failures.length) process.exitCode = 1;

async function measure(root) {
  const guide = await import('/src/lip-guide.ts'),
    { LipOverlay, LIP_BOXES } = await import('/src/lip-overlay.ts'),
    { PaintAnchorIndex, anchorPoint } = await import('/src/surface-picking.ts'),
    { FACE_MOTION_CHANNELS } = await import('/src/face-motion.ts'),
    { regionClassifier, REGION_IDS } = await import(`/@fs${root}/packages/face-canonical/src/model.ts`),
    { PaintAtlas } = await import(`/@fs${root}/packages/paint-engine/src/atlas.ts`),
    { lab, calm, clear, mm, wait } = window.__op15,
    // Cherché seulement parmi les triangles de la bouche.
    index = new PaintAnchorIndex(lab.guideSurface.mesh, LIP_BOXES),
    world = uv => {
      const anchor = index.find(uv);
      return anchor && anchorPoint(index.mesh, anchor).applyMatrix4(index.mesh.matrixWorld);
    },
    overlay = new LipOverlay(lab),
    out = { presets: {} };
  if (!overlay.refresh()) throw new Error('Lèvres introuvables.');
  lab.view('mouth-front');
  await wait(900);
  const jaw = new Float32Array(FACE_MOTION_CHANNELS.length);
  jaw[FACE_MOTION_CHANNELS.indexOf('jawRelax')] = 1;
  const lips = () => mm(world({ u: 0.5, v: 0.32 }), world({ u: 0.5, v: 0.285 }));
  /** Matière déposée, lue dans la grille du calque de chaque zone. */
  const film = async () => {
    await calm();
    const look = lab.exportLook(),
      checkpoint = lab.gpu ? await lab.gpu.checkpoint(look) : lab.atlas.checkpoint(look),
      atlas = new PaintAtlas(lab.atlas.size, lab.regions.mask(look), lab.regions.gridsFor(look));
    atlas.configureSimulation(look);
    atlas.restoreCheckpoint(look, checkpoint);
    const classify = regionClassifier(lab.face, look.atlas.regionMaskVersion);
    const parts = look.layers.map(layer => ({
      layer,
      grid: atlas.gridOf(layer.id),
      film: atlas.materialFields.get(layer.id),
    }));
    let forbidden = 0;
    for (const { layer, grid, film } of parts)
      for (let i = 0; film && i < grid.width * grid.height; i++) {
        if (film[i * 4] + film[i * 4 + 1] <= 1e-6) continue;
        const uv = {
          u: (grid.x0 + (i % grid.width) + 0.5) / grid.resolution,
          v: 1 - (grid.y0 + Math.floor(i / grid.width) + 0.5) / grid.resolution,
        };
        if (REGION_IDS[grid.mask[i] - 1] !== layer.region || classify(uv) !== layer.region) forbidden++;
      }
    return {
      forbidden,
      zones: look.layers
        .filter(l => look.strokes.some(s => s.layerId === l.id))
        .map(l => l.region)
        .sort()
        .join(),
      at({ u, v }) {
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
  for (const [id, { shape }] of Object.entries(guide.LIP_PRESETS)) {
    await clear();
    const strokes = overlay.strokes(shape),
      started = performance.now(),
      press = await lab.traceGuide(strokes, guide.LIP_TRACE),
      ms = performance.now() - started;
    if (typeof press === 'string') throw new Error(press);
    const paint = await film(),
      gaps = [],
      tones = [],
      halves = [[], []];
    let holes = 0;
    for (const side of guide.LIP_SIDES) {
      const { outer, inner } = guide.lipEdges(shape, side, overlay.skin);
      // Les bouts du trait s'effacent exprès : ils ne comptent pas dans la largeur.
      for (let i = 3; i < outer.length - 3; i++) {
        const [a, b] = [outer[i], inner[i]],
          size = Math.hypot(b.u - a.u, b.v - a.v),
          way = { u: (b.u - a.u) / size, v: (b.v - a.v) / size };
        let laid = 0,
          wanted = 0,
          peak = 0,
          last = null;
        for (let s = -0.004; s <= size + 0.006; s += 0.00025) {
          const uv = { u: a.u + way.u * s, v: a.v + way.v * s },
            p = world(uv),
            d = last && p ? mm(p, last) : 0,
            q = paint.at(uv);
          last = p;
          if (s > 0 && s <= size) wanted += d;
          if (q >= 0.3) laid += d;
          peak = Math.max(peak, q);
        }
        if (peak < 0.3) holes++;
        gaps.push(Math.abs(laid - wanted));
        tones.push(peak);
        if (i !== (outer.length - 1) / 2) halves[i < outer.length / 2 ? 0 : 1].push(peak);
      }
    }
    gaps.sort((x, y) => x - y);
    tones.sort((x, y) => x - y);
    const lost = () => {
      const { outlines, handles } = overlay.frame();
      return [...outlines.upper, ...outlines.lower, ...Object.values(handles)].filter(spot => !spot?.front).length;
    };
    overlay.setShape(shape);
    const drawn = overlay.frame().outlines,
      outline = guide.LIP_SIDES.flatMap(side => guide.lipOutline(shape, side, overlay.skin)).length;
    lab.pinFaceMotion(new Float32Array(FACE_MOTION_CHANNELS.length));
    await wait(150);
    const rest = lips(),
      shut = lost();
    lab.pinFaceMotion(jaw);
    await wait(150);
    out.gape = +(lips() - rest).toFixed(1);
    const open = lost();
    lab.pinFaceMotion(null);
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
      samples: strokes.flatMap(s => s.samples).length,
      strokes: count,
      zones: paint.zones,
      outline,
      missing: outline - drawn.upper.length - drawn.lower.length,
      forbidden: paint.forbidden,
      points: gaps.length,
      holes,
      gap: +gaps[gaps.length >> 1].toFixed(2),
      worst: +gaps.at(-1).toFixed(2),
      even: +(tones[0] / tones[tones.length >> 1]).toFixed(2),
      balance: +(halves[0].reduce((sum, v) => sum + v, 0) / halves[1].reduce((sum, v) => sum + v, 0)).toFixed(2),
      shut,
      open,
      undone,
      redone: journal() === traced,
    };
  }
  return out;
}
