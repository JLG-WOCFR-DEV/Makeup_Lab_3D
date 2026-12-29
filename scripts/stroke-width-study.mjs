// OP-26 · Largeur réelle d'un trait, en mm sur la peau au repos, zone par zone et visage par visage. Lecture seule, sans
// navigateur ni image. Compare la largeur d'aujourd'hui (constante dans l'atlas) à quatre corrections possibles.
// FACES=makeup-neutral,zuri  JSON=benchmarks/….json
import { readFileSync, writeFileSync } from 'node:fs';
import { SKIN_WIDTH } from '../packages/domain/src/skin-width.ts';
import { skinWidths } from '../apps/web-studio/src/skin-width.ts';
import { paintUV, readFaceMotion, readGlb } from './paint-uv-repair/paint-mesh.mjs';

const FACES = (process.env.FACES ?? 'makeup-neutral,vivian,tuya,asha,zuri,ada,aera,aoi,lani').split(','),
  ROOT = new URL('../apps/web-studio/public/assets/avatars/', import.meta.url).pathname,
  N = 2048,
  /** Échelle annoncée par l'interface (`formatBrushDiameter`). */
  REF = 210,
  read = path => JSON.parse(readFileSync(path, 'utf8'));
const guides = new Map(
  read(new URL('../packages/domain/catalog/face-subzones.v1.json', import.meta.url)).map(z => [z.id, z]),
);
const box = (u0, u1, v0, v1) => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];
/** Densité de la grille : `atlas-density-v4`. Côté droit seulement : l'atlas est symétrique. */
const ZONES = [
  ['Front', 'forehead', 0.5],
  ['Tempe', 'rightTemple', 0.5],
  ['Pommette', 'rightCheekbone', 0.75],
  ['Creux de joue', 'rightHollow', 0.75],
  ['Arête du nez', 'noseBridge', 0.5],
  ['Aile du nez', 'rightNoseWing', 0.5],
  ['Menton', 'chin', 0.5],
  ['Mâchoire', 'rightJaw', 0.5],
  ['Dessous de l’œil', 'rightUnderEye', 0.5],
  ['Paupière mobile', 'rightLid', 2],
  ['Creux de paupière', 'rightCrease', 2],
  ['Coin interne', 'rightInnerEye', 0.5],
  ['Coin externe', box(0.26, 0.292, 0.625, 0.665), 0.5],
  ['Lèvres', box(0.42, 0.58, 0.31, 0.355), 2],
].map(([label, zone, density]) => ({
  label,
  density,
  polygon: typeof zone === 'string' ? guides.get(zone).polygon : zone,
}));
const BRUSHES = [
  ['Liner fin', 0.006],
  ['Plat paupière', 0.014],
  ['Biseauté', 0.035],
];
const inside = (polygon, u, v) => {
  let odd = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i],
      [c, d] = polygon[j];
    if (b > v !== d > v && u < ((c - a) * (v - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
};
const quantile = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];

/** Une cellule de peinture, en unité d'atlas, là où l'étude la voit ; la grille large ailleurs. */
const cellAt = (u, v) => {
  const side = Math.min(u, 1 - u),
    zone = ZONES.find(z => z.density > 0.5 && (inside(z.polygon, side, v) || inside(z.polygon, u, v)));
  return 1 / (1024 * (zone?.density ?? 0.5));
};
const tables = [];

/** Peau dépliée : position au repos en mm de chaque nœud de l'atlas. */
function unfold(face) {
  const dir = `${ROOT}${face}/`,
    manifest = read(`${dir}manifest.json`),
    skin = readGlb(dir + manifest.geometry),
    { uv, valid } = paintUV(skin, readFaceMotion(dir, skin.sha256)),
    repair = read(`${dir}paint-uv-repair.json`),
    bytes = readFileSync(dir + repair.file),
    moved = new Uint32Array(bytes.buffer, bytes.byteOffset, repair.count),
    fixed = new Float32Array(bytes.buffer, bytes.byteOffset + repair.layout.coordinates, repair.count * 2);
  moved.forEach((id, k) => {
    uv.set([fixed[k * 2], fixed[k * 2 + 1]], id * 2);
    valid[id] = 1;
  });
  const grid = new Float32Array(N * N * 3).fill(NaN);
  for (let t = 0; t < skin.index.length; t += 3) {
    const v = [0, 1, 2].map(k => skin.index[t + k]);
    if (!v.every(i => valid[i])) continue;
    const x = v.map(i => uv[i * 2] * (N - 1)),
      y = v.map(i => (1 - uv[i * 2 + 1]) * (N - 1)),
      area = (x[0] - x[2]) * (y[1] - y[2]) - (y[0] - y[2]) * (x[1] - x[2]);
    if (Math.abs(area) < 1e-9) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(...y))); j <= Math.min(N - 1, Math.max(...y)); j++)
      for (let i = Math.max(0, Math.ceil(Math.min(...x))); i <= Math.min(N - 1, Math.max(...x)); i++) {
        const a = ((i - x[2]) * (y[1] - y[2]) - (j - y[2]) * (x[1] - x[2])) / area,
          b = ((x[0] - x[2]) * (j - y[2]) - (y[0] - y[2]) * (i - x[2])) / area,
          c = 1 - a - b;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
        for (let k = 0; k < 3; k++)
          grid[(j * N + i) * 3 + k] =
            10 * (skin.position[v[0] * 3 + k] * a + skin.position[v[1] * 3 + k] * b + skin.position[v[2] * 3 + k] * c);
      }
  }
  // Table livrée (skin-width-v1), avec les mêmes triangles et la grille de peinture de chaque zone.
  const ids = [],
    coords = [];
  for (let t = 0; t < skin.index.length; t += 3) {
    const v = [0, 1, 2].map(k => skin.index[t + k]);
    if (!v.every(i => valid[i])) continue;
    ids.push(...v);
    for (const i of v) coords.push(uv[i * 2], 1 - uv[i * 2 + 1]);
  }
  const started = performance.now(),
    widths = skinWidths({ ids, coords }, skin.position, 10, cellAt, SKIN_WIDTH);
  tables.push(performance.now() - started);
  const at = (u, v) => {
    const x = u * (N - 1),
      y = v * (N - 1),
      i = Math.floor(x),
      j = Math.floor(y),
      out = [0, 0, 0];
    if (!(i >= 0 && j >= 0 && i < N - 1 && j < N - 1)) return null;
    for (const [di, dj, w] of [
      [0, 0, (1 - x + i) * (1 - y + j)],
      [1, 0, (x - i) * (1 - y + j)],
      [0, 1, (1 - x + i) * (y - j)],
      [1, 1, (x - i) * (y - j)],
    ])
      for (let k = 0; k < 3; k++) out[k] += w * grid[((j + dj) * N + i + di) * 3 + k];
    return Number.isNaN(out[0]) ? null : out;
  };
  return Object.assign(at, { widths });
}
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Métrique de la peau autour d'un point, en mm² par unité² : [E, F, G], lue sur ± h. */
function metric(skin, u, v, h) {
  const a = skin(u + h, v),
    b = skin(u - h, v),
    c = skin(u, v + h),
    d = skin(u, v - h);
  if (!a || !b || !c || !d) return null;
  const x = a.map((n, k) => (n - b[k]) / (2 * h)),
    y = c.map((n, k) => (n - d[k]) / (2 * h)),
    dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return [dot(x, x), dot(x, y), dot(y, y)];
}
/** Valeurs et axe propres d'une métrique symétrique. */
function eigen([e, f, g]) {
  const mean = (e + g) / 2,
    gap = Math.hypot((e - g) / 2, f);
  return { large: mean + gap, small: Math.max(1e-9, mean - gap), axis: 0.5 * Math.atan2(2 * f, e - g) };
}
/** Fonction d'une métrique par ses valeurs propres. */
function through(m, fn) {
  const { large, small, axis } = eigen(m),
    c = Math.cos(axis),
    s = Math.sin(axis),
    p = fn(large),
    q = fn(small);
  return [p * c * c + q * s * s, (p - q) * c * s, p * s * s + q * c * c];
}
/** Empreintes à essayer : matrice symétrique appliquée au disque unité du pinceau. */
const round = m => {
  const { large, small } = eigen(m),
    k = REF / Math.sqrt(Math.sqrt(large * small));
  return [k, 0, k];
};
const shaped = m => through(m, value => REF / Math.sqrt(value));

/** Largeur sur la peau de l'empreinte dans la direction `angle`, en suivant la surface. */
function width(skin, u, v, radius, [e, f, g], angle) {
  const x = Math.cos(angle) * radius,
    y = Math.sin(angle) * radius,
    du = e * x + f * y,
    dv = f * x + g * y,
    steps = 16;
  let last = null,
    total = 0;
  for (let k = -steps; k <= steps; k++) {
    const p = skin(u + (du * k) / steps, v + (dv * k) / steps);
    if (!p) return null;
    if (last) total += apart(p, last);
    last = p;
  }
  return total;
}

const skins = new Map(FACES.map(face => [face, unfold(face)]));
/** Moyenne des neuf visages au même point : ce que donnerait une table fixe, sans rien ajouter au geste. */
const shared = (u, v, h) => {
  let count = 0;
  const sum = [0, 0, 0];
  for (const skin of skins.values()) {
    const m = metric(skin, u, v, h);
    if (!m) continue;
    count++;
    through(m, Math.log).forEach((n, k) => (sum[k] += n));
  }
  if (!count) return null;
  return through(
    sum.map(n => n / count),
    Math.exp,
  );
};
const NAMES = ['actuel', 'rond, table', 'rond, visage', 'ovale, table', 'ovale, visage', 'livré'],
  rows = [];
for (const { label, polygon, density } of ZONES) {
  const us = polygon.map(p => p[0]),
    vs = polygon.map(p => p[1]),
    spots = [];
  for (let i = 0; i <= 14; i++)
    for (let j = 0; j <= 14; j++) {
      const u = Math.min(...us) + ((Math.max(...us) - Math.min(...us)) * (i + 0.5)) / 15,
        v = Math.min(...vs) + ((Math.max(...vs) - Math.min(...vs)) * (j + 0.5)) / 15;
      if (inside(polygon, u, v)) spots.push([u, v]);
    }
  for (const [brush, radius] of BRUSHES) {
    const h = Math.max(0.002, radius * 0.5),
      wanted = 2 * radius * REF;
    const common = spots.map(([u, v]) => shared(u, v, h));
    for (const [face, skin] of skins) {
      const ratios = NAMES.map(() => []);
      let cell = 0,
        lost = 0;
      spots.forEach(([u, v], n) => {
        const own = metric(skin, u, v, h);
        if (!own || !common[n]) return void lost++;
        cell = Math.max(cell, Math.sqrt(eigen(own).large) / (1024 * density));
        [
          [1, 0, 1],
          round(common[n]),
          round(own),
          shaped(common[n]),
          shaped(own),
          skin.widths.at(u, v, radius) ?? [1, 0, 1],
        ].forEach((shape, k) => {
          for (let a = 0; a < 4; a++) {
            const got = width(skin, u, v, radius, shape, (a * Math.PI) / 4);
            if (got !== null) ratios[k].push(got / wanted);
          }
        });
      });
      rows.push({
        zone: label,
        brush,
        face,
        spots: spots.length - lost,
        lost,
        cellMm: +cell.toFixed(2),
        ...Object.fromEntries(
          NAMES.map((name, k) => {
            const list = ratios[k].sort((a, b) => a - b);
            return [
              name,
              list.length && {
                p5: +quantile(list, 0.05).toFixed(2),
                p50: +quantile(list, 0.5).toFixed(2),
                p95: +quantile(list, 0.95).toFixed(2),
                within15: +(list.filter(r => Math.abs(r - 1) <= 0.15).length / list.length).toFixed(3),
              },
            ];
          }),
        ),
      });
    }
  }
}
/** Tous visages confondus : du plus étroit au plus large (largeur obtenue / largeur annoncée), part à ±15 %. */
for (const [brush, radius] of BRUSHES) {
  console.log(`\n${brush}, ${(2 * radius * REF).toFixed(1).replace('.', ',')} mm annoncés`);
  console.log(['zone'.padEnd(18), 'cellule', ...NAMES.map(n => n.padEnd(19))].join(' '));
  for (const { label } of ZONES) {
    const list = rows.filter(r => r.brush === brush && r.zone === label);
    console.log(
      [
        label.padEnd(18),
        `${Math.max(...list.map(r => r.cellMm)).toFixed(1)} mm`.padStart(7),
        ...NAMES.map(name => {
          const got = list.map(r => r[name]).filter(Boolean),
            low = Math.min(...got.map(r => r.p5)),
            high = Math.max(...got.map(r => r.p95)),
            good = got.reduce((s, r) => s + r.within15, 0) / got.length;
          return `${low.toFixed(2)}–${high.toFixed(2)} ${String(Math.round(good * 100)).padStart(3)} %`.padEnd(19);
        }),
      ].join(' '),
    );
  }
}
console.log(`\nTable par visage : ${tables.map(ms => ms.toFixed(0)).join(', ')} ms`);
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({ ref: REF, faces: FACES, rows }));
