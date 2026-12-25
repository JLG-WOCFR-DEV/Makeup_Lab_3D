// OP-15 · guide de liner (liner-guide-v1), partie moteur : forme et dépôt mesurés en mm sur la peau, annulation unique,
// côtés indépendants, reprise, verrous. `FACE=` (défaut Neutre), `CPU=1` pour le repli CPU.
import { mkdirSync, writeFileSync } from 'node:fs';
import { openStudio } from './op15-studio.mjs';

const face = process.env.FACE ?? 'makeup-neutral',
  cpu = process.env.CPU === '1',
  { page, errors, close } = await openStudio({ product: 'eyeliner-creme-noir', face, cpu }),
  failures = [];
const check = (name, ok, detail) => {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail === undefined ? '' : ` · ${detail}`}`);
};
try {
  await page.evaluate(async root => {
    const guide = await import('/src/liner-guide.ts'),
      { linerSkins, LINER_BOXES } = await import('/src/liner-skin.ts'),
      { PaintAnchorIndex, anchorPoint } = await import('/src/surface-picking.ts'),
      { PaintAtlas } = await import(`/@fs${root}/packages/paint-engine/src/atlas.ts`),
      { SEAM_NEIGHBOURS } = await import(`/@fs${root}/packages/paint-engine/src/grid.ts`);
    const { lab, calm, mm } = window.__op15,
      index = new PaintAnchorIndex(lab.guideSurface.mesh, LINER_BOXES),
      started = performance.now(),
      skins = linerSkins(index),
      built = performance.now() - started,
      // Point affiché (pose comprise), cherché seulement parmi les triangles du tour des yeux.
      world = uv => {
        const anchor = index.find(uv);
        return anchor && anchorPoint(index.mesh, anchor).applyMatrix4(index.mesh.matrixWorld);
      },
      flip = p => ({ u: 1 - p.u, v: p.v }),
      on = (side, p) => (side === 'right' ? p : flip(p));
    /** Matière affichée à un point de l'atlas, calques de sa zone confondus, avec la lecture du rendu aux raccords. */
    const reader = async () => {
      await calm();
      const look = lab.exportLook(),
        checkpoint = lab.gpu ? await lab.gpu.checkpoint(look) : lab.atlas.checkpoint(look),
        atlas = new PaintAtlas(lab.atlas.size, lab.regions.mask(look), lab.regions.gridsFor(look));
      atlas.configureSimulation(look);
      atlas.restoreCheckpoint(look, checkpoint);
      const size = lab.atlas.size,
        parts = look.layers.map(layer => ({
          grid: atlas.gridOf(layer.id),
          film: atlas.materialFields.get(layer.id),
        }));
      return ({ u, v }) => {
        const px = Math.min(size - 1, Math.floor(u * size)),
          py = Math.min(size - 1, Math.floor((1 - v) * size)),
          region = atlas.mask[py * size + px];
        let best = 0;
        for (const { grid, film } of parts) {
          if (!film) continue;
          const matter = at => film[at * 4] + film[at * 4 + 1],
            mine = (x, y) =>
              x >= 0 &&
              y >= 0 &&
              x < grid.width &&
              y < grid.height &&
              region &&
              grid.mask[y * grid.width + x] === region;
          if (grid.resolution < size) {
            // layer-filter-v1 : tuile plus grossière que l'atlas, bilinéaire sur les cellules de la même région.
            const fx = u * grid.resolution - 0.5 - grid.x0,
              fy = (1 - v) * grid.resolution - 0.5 - grid.y0,
              x0 = Math.floor(fx),
              y0 = Math.floor(fy);
            let sum = 0,
              value = 0;
            for (let corner = 0; corner < 4; corner++) {
              const dx = corner & 1,
                dy = corner >> 1,
                weight = (dx ? fx - x0 : 1 - fx + x0) * (dy ? fy - y0 : 1 - fy + y0);
              if (!mine(x0 + dx, y0 + dy)) continue;
              sum += weight;
              value += weight * matter((y0 + dy) * grid.width + x0 + dx);
            }
            if (sum > 1e-6) {
              best = Math.max(best, value / sum);
              continue;
            }
          }
          const x = Math.floor(u * grid.resolution) - grid.x0,
            y = Math.floor((1 - v) * grid.resolution) - grid.y0;
          for (const [dx, dy] of SEAM_NEIGHBOURS) {
            if (!mine(x + dx, y + dy)) continue;
            best = Math.max(best, matter((y + dy) * grid.width + x + dx));
            break;
          }
        }
        return best;
      };
    };
    window.__guide = {
      guide,
      skins,
      index,
      built,
      reader,
      strokes: (shapes, sides = ['right', 'left']) =>
        sides.flatMap(side => guide.linerStrokes(shapes[side], side, skins[side])),
      /** Largeur de la forme et du dépôt, en mm sur la peau, le long du trait. */
      profile(shape, side, amount) {
        const { lower, upper } = guide.linerEdges(shape, skins[side]);
        return lower.map((a, i) => {
          const b = upper[i],
            du = b.u - a.u,
            dv = b.v - a.v,
            size = Math.hypot(du, dv);
          let wanted = 0,
            laid = 0,
            strongest = 0,
            hollow = 0,
            open = 0,
            faint = 9,
            weakest = 9,
            inside = false,
            last = null;
          // Un peu au-delà des deux bords, pour voir ce qui déborde.
          const over = 0.004,
            steps = 60;
          for (let k = 0; k <= steps; k++) {
            const s = -over + ((size + 2 * over) * k) / steps,
              x = size > 1e-9 ? du / size : 0,
              y = size > 1e-9 ? dv / size : 1,
              uv = on(side, { u: a.u + x * s, v: a.v + y * s }),
              p = world(uv);
            if (p && last) {
              const d = mm(p, last);

              const q = amount?.(uv) ?? 0;
              if (q >= 0.3) laid += d;
              // Vide entre deux parties couvertes, à l'intérieur de la forme : une aile fendue.
              if (q >= 0.3) {
                if (inside && open > hollow) [hollow, weakest] = [open, faint];
                inside = true;
                open = 0;
                faint = 9;
              } else if (s > 0 && s < size) {
                open += d;
                faint = Math.min(faint, q);
              }
              strongest = Math.max(strongest, q);
            }
            last = p;
          }
          for (let k = 1; k <= 40; k++) {
            const at = n => world(on(side, { u: a.u + (du * n) / 40, v: a.v + (dv * n) / 40 }));
            wanted += mm(at(k), at(k - 1));
          }
          return { wanted, laid, strongest, hollow, weakest };
        });
      },
      /** Dernière matière le long de l'aile, rapportée à la pointe voulue, en mm : négatif = trait trop court. */
      end(shape, side, amount) {
        const { lower, upper } = guide.linerEdges(shape, skins[side]),
          angle = (shape.lift * Math.PI) / 180,
          covered = uv => [-0.0008, 0, 0.0008].some(dv => amount(on(side, { u: uv.u, v: uv.v + dv })) >= 0.3);
        for (let over = 3; over > 0; over -= 0.25)
          if (covered(skins[side].at(Math.cos(angle) * (shape.length + over), Math.sin(angle) * (shape.length + over))))
            return over;
        for (let i = lower.length - 1; i > 24; i--)
          if (
            [0, 0.25, 0.5, 0.75, 1].some(k =>
              covered({ u: lower[i].u + (upper[i].u - lower[i].u) * k, v: lower[i].v + (upper[i].v - lower[i].v) * k }),
            )
          )
            return -shape.length * (1 - (i - 24) / (lower.length - 25));
        return -shape.length;
      },
      wing(shape, side) {
        const corner = world(on(side, guide.LINER_CORNER)),
          tip = world(on(side, guide.linerTip(shape, skins[side])));
        return { length: mm(corner, tip), rise: (tip.y - corner.y) * 10 };
      },
    };
  }, process.cwd());

  const shapes = await page.evaluate(async () => {
    const { pose, calm, clear, lab } = window.__op15,
      g = window.__guide,
      out = { built: Math.round(g.built), triangles: g.index.size };
    for (const [id, { shape }] of Object.entries(g.guide.LINER_PRESETS)) {
      await pose('open');
      await clear();
      const both = { right: shape, left: shape },
        strokes = g.strokes(both),
        t = performance.now(),
        press = await lab.traceGuide(strokes, g.guide.LINER_TRACE),
        ms = performance.now() - t;
      await calm();
      const amount = await g.reader(),
        row = {
          press,
          ms: Math.round(ms),
          strokes: strokes.length,
          samples: strokes.flatMap(stroke => stroke.samples).length,
          laid: lab.exportLook().strokes.length,
        };
      for (const eyes of ['open', 'closed']) {
        await pose(eyes);
        for (const side of ['right', 'left'])
          row[`${eyes}.${side}`] = {
            wing: g.wing(shape, side),
            profile: g.profile(shape, side, amount),
            end: g.end(shape, side, amount),
          };
      }
      out[id] = { shape, ...row };
    }
    return out;
  });
  const round = v => +v.toFixed(1);
  for (const [id, row] of Object.entries(shapes)) {
    if (!row.shape) continue;
    const all = ['open.right', 'open.left', 'closed.right', 'closed.left'].map(key => row[key]),
      // Du quart du trait à la mi-aile : le début s'efface exprès, et la fin de l'aile est plus fine qu'une cellule.
      body = ({ profile }) => profile.slice(6, 33),
      gaps = [all[0], all[1]].flatMap(side => body(side).map(p => Math.abs(p.laid - p.wanted))).sort((x, y) => x - y),
      holes = [all[0], all[1]].flatMap(side => body(side).filter(p => p.strongest < 0.3)).length,
      forks = all.flatMap(side => side.profile.filter(p => p.hollow > 0.5)).length,
      belly = [all[0], all[1]].map(side => side.profile[17].wanted),
      stretch = all[2].profile[17].wanted / all[0].profile[17].wanted,
      reach = [all[0], all[1]].map(side => side.end);
    row.summary = {
      ms: row.ms,
      gestes: row.laid,
      ecartMedian: round(gaps[gaps.length >> 1]),
      ecartP90: round(gaps[Math.floor(gaps.length * 0.9)]),
      trous: holes,
      fourches: forks,
      epaisseur: belly.map(round),
      aile: [all[0], all[1]].map(side => round(side.wing.length)),
      pointePosee: reach.map(round),
      fermeSurOuvert: +stretch.toFixed(2),
    };
    console.log(id, JSON.stringify(row.summary));
    check(
      `${id} : aile à la longueur demandée`,
      all.slice(0, 2).every(side => Math.abs(side.wing.length - row.shape.length) <= 0.5),
    );
    check(
      `${id} : épaisseur demandée sur la paupière`,
      belly.every(v => Math.abs(v - row.shape.thickness) <= 0.6),
    );
    check(
      `${id} : dépôt fidèle à la forme`,
      gaps[gaps.length >> 1] <= 0.6,
      `médiane ${round(gaps[gaps.length >> 1])} mm`,
    );
    check(
      `${id} : pointe posée à moins de 1,5 mm`,
      reach.every(v => Math.abs(v) <= 1.5),
      reach.map(round).join(' '),
    );
    check(`${id} : trait continu`, holes <= 2, `${holes} creux sur ${gaps.length}`);
    check(
      `${id} : aile d'un seul tenant, yeux ouverts et fermés`,
      !forks,
      `${forks} sections fendues de plus de 0,5 mm`,
    );
  }
  console.log('repères', shapes.built, 'ms ·', shapes.triangles, 'triangles');
  mkdirSync('output/op15', { recursive: true });
  writeFileSync(`output/op15/guide-${face}-${cpu ? 'cpu' : 'gpu'}.json`, JSON.stringify(shapes));
  check('aucune erreur de page', !errors.length, errors.join(' | '));
} finally {
  await close();
}
if (failures.length) process.exitCode = 1;
