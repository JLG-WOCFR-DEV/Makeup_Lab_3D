// Prépare les mèches Epic pour le navigateur : pose sur MakeupNeutral, échantillon réparti, positions sur 16 bits.
// Entrée : scripts/run-groom-strand-export.py. Sortie locale, ignorée par git : …/makeup-neutral/hair/strands/.
// node scripts/prepare-epic-strands.mjs [style …]
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { CENTRE, GRID, HAIR, ROOT, loadGroom, locate, sample, scalpRadii } from './hair-strands/epic-groom.mjs';
import { encode, simplify, spread } from './hair-strands/mts1.mjs';

export const PREPARE = {
  model: 'epic-strands-v1',
  strands: 20_000,
  /**
   * Largeur minimale d'une mèche, en mètres, quand les 20 000 sont affichées. Plusieurs grooms sont plus fins et comptent dans Unreal sur un cuir chevelu teint : sans ce plancher, leur dessus laisse voir la peau.
   */
  leastWidth: 0.0005,
  /** Racine sous la peau, pour qu'elle sorte du crâne sans jour. */
  root: -0.0004,
  /** Plancher adouci du reste de la mèche. */
  floor: 0.0006,
  /** La correction du crâne s'éteint entre ces deux hauteurs au-dessus de la peau. */
  fade: [0.015, 0.06],
  /** Écart maximal, en mètres, entre la mèche et sa version simplifiée. */
  tolerance: 0.00035,
  points: [4, 32],
};
const STYLES = [
  'bob',
  'waves',
  'bun',
  'pixie',
  'coils',
  'cornrows',
  'ponytail',
  'updo-braids',
  'bob-bangs',
  'bob-curly',
  'side-fringe',
  'long-straight',
  'long-bangs',
  'long-messy',
  'long-afro',
];
const { columns, rows, row } = GRID,
  nodes = row * (rows + 1),
  median = list => list.sort((a, b) => a - b)[list.length >> 1];
/** Hauteur du gabarit Epic : celle qui pose le plus de racines contre le crâne (même idée que les cartes). */
function fitHeight(roots) {
  let best = [0, 0];
  for (let step = -60; step <= 60; step++) {
    let score = 0;
    for (let i = 0; i < roots.length; i += 3) {
      const at = locate(roots[i], roots[i + 1] + step * 0.001, roots[i + 2]);
      if (at.polar > 1.3) continue;
      const gap = at.radius - sample(scalpRadii, at);
      if (gap > -0.005 && gap < 0.005) score++;
    }
    if (score > best[0]) best = [score, step * 0.001];
  }
  return best[1];
}
/** Écart lisse entre le crâne du gabarit (vu par les racines) et celui de MakeupNeutral, par direction. */
function scalpOffset(roots) {
  const near = Array.from({ length: nodes }, () => []);
  for (let i = 0; i < roots.length; i += 3) {
    const at = locate(roots[i], roots[i + 1], roots[i + 2]);
    if (at.polar > 1.95) continue;
    const gap = at.radius - sample(scalpRadii, at);
    // Les racines d'un nœud ou d'une queue ne décrivent pas le crâne.
    if (Math.abs(gap) > 0.018) continue;
    // Près du sommet les colonnes se resserrent : on élargit le voisinage en longitude.
    const wide = Math.min(columns >> 1, Math.ceil(1.2 / Math.max(0.05, Math.sin(at.polar))));
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -wide; dx <= wide; dx++) {
        const y = Math.round(at.v) + dy,
          x = (Math.round(at.u) + dx + columns) % columns;
        if (y >= 0 && y <= rows) near[y * row + x].push(gap);
      }
  }
  const known = near.map(list => list.length >= 25),
    map = Float64Array.from(near, (list, i) => (known[i] ? median(list) : 0));
  const seam = () => {
    for (let y = 0; y <= rows; y++) map[y * row + columns] = map[y * row];
    let pole = 0;
    for (let x = 0; x < columns; x++) pole += map[x] / columns;
    map.fill(pole, 0, row);
  };
  const relax = (free, passes) => {
    for (let pass = 0; pass < passes; pass++) {
      seam();
      const from = map.slice();
      for (let y = 0; y <= rows; y++)
        for (let x = 0; x < columns; x++) {
          const i = y * row + x;
          if (!free(i)) continue;
          const left = y * row + ((x + columns - 1) % columns),
            up = Math.max(0, y - 1) * row + x,
            down = Math.min(rows, y + 1) * row + x;
          map[i] = (from[left] + from[i + 1] + from[up] + from[down] + from[i]) / 5;
        }
    }
  };
  relax(i => !known[i], 400);
  relax(() => true, 3);
  seam();
  return map;
}
function prepare(style) {
  const groom = loadGroom(style),
    roots = new Float64Array(groom.strands * 3);
  const readRoots = () => {
    for (let s = 0; s < groom.strands; s++)
      for (let c = 0; c < 3; c++) roots[s * 3 + c] = groom.points[groom.starts[s] * 3 + c];
  };
  readRoots();
  const height = fitHeight(roots);
  for (let i = 1; i < groom.points.length; i += 3) groom.points[i] += height;
  readRoots();
  const offset = scalpOffset(roots),
    chosen = spread(groom, PREPARE.strands);
  const counts = [],
    out = [],
    before = [],
    after = [];
  let width = 0;
  for (const s of chosen) {
    const from = groom.starts[s],
      count = groom.starts[s + 1] - from,
      path = groom.points.slice(from * 3, (from + count) * 3);
    for (let i = 0; i < count; i++) {
      const at = locate(path[i * 3], path[i * 3 + 1], path[i * 3 + 2]),
        // Le profil ne décrit le crâne qu'au-dessus de 1,85 rad : la correction s'y éteint.
        low = Math.max(0, Math.min(1, (1.95 - at.polar) / 0.15));
      if (!low) continue;
      const gap = at.radius - sample(scalpRadii, at),
        [near, far] = PREPARE.fade,
        t = Math.max(0, Math.min(1, (far - gap) / (far - near))),
        seated = gap - sample(offset, at) * t * t * (3 - 2 * t);
      if (!i && at.polar < 1.2 && Math.abs(gap) < 0.018) before.push(gap);
      if (!i && at.polar < 1.2 && Math.abs(gap) < 0.018) after.push(seated);
      const { root, floor } = PREPARE,
        // La racine va sur la peau ; au-delà, plancher adouci qui garde l'ordre des couches.
        soft = floor * Math.log1p(Math.exp(Math.min(30, seated / floor))),
        target = i || Math.abs(seated) > 0.006 ? (seated > floor * 12 ? seated : soft) : root,
        scale = 1 + ((target - gap) * low) / at.radius;
      for (let c = 0; c < 3; c++) path[i * 3 + c] = CENTRE[c] + (path[i * 3 + c] - CENTRE[c]) * scale;
    }
    const keep = simplify(path, count, PREPARE);
    counts.push(keep.length);
    for (const i of keep) out.push(path[i * 3], path[i * 3 + 1], path[i * 3 + 2]);
    width += groom.radii[from + (count >> 1)] * 0.02;
  }
  // Largeur qui garde la surface du groom complet.
  const own = (width / chosen.length) * (groom.strands / chosen.length),
    least = Math.max(PREPARE.leastWidth, own);
  const file = encode(counts, out, least),
    packed = gzipSync(file, { level: 9 }),
    sha = createHash('sha256').update(file).digest('hex'),
    name = `${style}.${sha.slice(0, 12)}.bin`,
    quantiles = list =>
      [0.05, 0.5, 0.95].map(q => +(1000 * list.sort((a, b) => a - b)[Math.floor(q * (list.length - 1))]).toFixed(2));
  writeFileSync(`${HAIR}strands/${name}`, file);
  // Seule la version courante de la coupe reste : ce dossier n'est écrit que par ce script.
  for (const old of readdirSync(`${HAIR}strands`))
    if (old !== name && old.startsWith(`${style}.`) && /^[\w-]+\.[0-9a-f]{12}\.bin$/.test(old))
      rmSync(`${HAIR}strands/${old}`);
  return {
    file: name,
    sha256: sha,
    bytes: file.length,
    gzipBytes: packed.length,
    sourceStrands: groom.strands,
    strands: counts.length,
    points: out.length / 3,
    sourceWidthMillimetres: +(own * 1000).toFixed(4),
    widthMillimetres: +(Math.fround(least) * 1000).toFixed(4),
    heightCorrectionMetres: height,
    rootGapMillimetres: { before: quantiles(before), after: quantiles(after) },
  };
}

mkdirSync(`${HAIR}strands`, { recursive: true });
const asked = process.argv.slice(2),
  report = `${ROOT}pipeline/metahuman/hair-strands.json`;
for (const style of asked.length ? asked : STYLES) {
  const entry = prepare(style),
    path = `${HAIR}strands/${style}.json`;
  writeFileSync(path, JSON.stringify(entry));
  console.log(style.padEnd(14), JSON.stringify(entry).replace(/"(file|sha256)":"[^"]+",/g, ''));
}
// Manifeste rassemblé depuis les fiches : plusieurs coupes peuvent se préparer en parallèle.
const styles = Object.fromEntries(
  STYLES.filter(s => existsSync(`${HAIR}strands/${s}.json`)).map(s => [
    s,
    JSON.parse(readFileSync(`${HAIR}strands/${s}.json`, 'utf8')),
  ]),
);
const text = JSON.stringify({ model: PREPARE.model, settings: PREPARE, styles }, null, 2) + '\n';
writeFileSync(report, text);
writeFileSync(`${HAIR}strands/manifest.json`, text);
