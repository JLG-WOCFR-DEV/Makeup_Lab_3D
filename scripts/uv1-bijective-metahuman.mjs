// Étude hors ligne (lot 5.2, 28 novembre 2026), suite de `uv1-bijective-study.mjs` : l'UV1 réellement peint, celui de la
// peau MetaHuman (transfert par projection frontale, `pipeline/metahuman/canonical-mapping.json`), est-il injectif ? Puis un
// plongement de Tutte (poids de valeur moyenne, bord sur un cercle) de la partie maquillable, pour mesurer la distorsion
// et le déplacement qu'imposerait un mapping bijectif. Lecture seule : aucun asset, look ni mapping n'est modifié.
// Usage : node scripts/uv1-bijective-metahuman.mjs [glb] [sortie.json]
import { readFileSync, writeFileSync } from 'node:fs';

const file =
  process.argv[2] ||
  new URL('../apps/web-studio/public/assets/avatars/makeup-neutral/makeup-neutral.eeb593114cfd.glb', import.meta.url)
    .pathname;
const glb = readFileSync(file),
  jsonLength = glb.readUInt32LE(12),
  gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
const bin = glb.subarray(20 + jsonLength + 8);
const read = index => {
  const accessor = gltf.accessors[index],
    view = gltf.bufferViews[accessor.bufferView],
    size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
  const offset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0),
    stride = view.byteStride ?? 0;
  const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[accessor.componentType];
  if (stride && stride !== size * Type.BYTES_PER_ELEMENT) throw new Error('Accesseur entrelacé non pris en charge.');
  return new Type(
    bin.buffer.slice(bin.byteOffset + offset, bin.byteOffset + offset + accessor.count * size * Type.BYTES_PER_ELEMENT),
  );
};
// La peau : la primitive du matériau de peau (la plus grande).
const primitive = gltf.meshes
  .flatMap(mesh => mesh.primitives)
  .filter(p => p.attributes.TEXCOORD_1)
  .sort((a, b) => gltf.accessors[b.attributes.POSITION].count - gltf.accessors[a.attributes.POSITION].count)[0];
const position = read(primitive.attributes.POSITION),
  uv1 = read(primitive.attributes.TEXCOORD_1),
  index = read(primitive.indices);
// Blender inverse V à l'export glTF : le look lit (u, 1 − v).
const U = i => [uv1[i * 2], 1 - uv1[i * 2 + 1]],
  mapped = i => uv1[i * 2] >= 0 && uv1[i * 2 + 1] >= 0;

// Soudure par position (glTF sépare les sommets aux coutures d'UV0) pour retrouver la connectivité.
const weld = new Map(),
  id = new Int32Array(position.length / 3),
  welded = [];
for (let i = 0; i < id.length; i++) {
  const key = `${Math.round(position[i * 3] * 1e6)},${Math.round(position[i * 3 + 1] * 1e6)},${Math.round(position[i * 3 + 2] * 1e6)}`;
  if (!weld.has(key)) {
    weld.set(key, welded.length);
    welded.push(i);
  }
  id[i] = weld.get(key);
}
const P = welded.map(i => [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]]);
// Correctif du 28 novembre (uv1-local-repair.mjs) : représentant UV pris sur une instance projetée (UV1 ≥ 0) ; la
// première instance pouvait être non projetée et placer un sommet en (−1 ; 2), d'où des recouvrements fictifs.
const firstMapped = new Int32Array(welded.length).fill(-1);
for (let i = 0; i < id.length; i++) if (mapped(i) && firstMapped[id[i]] < 0) firstMapped[id[i]] = i;
let uvConflicts = 0;
const UV = welded.map((i, w) => U(firstMapped[w] >= 0 ? firstMapped[w] : i));
for (let i = 0; i < id.length; i++)
  if (mapped(i) && (Math.abs(U(i)[0] - UV[id[i]][0]) > 1e-6 || Math.abs(U(i)[1] - UV[id[i]][1]) > 1e-6)) uvConflicts++;
const F = [];
for (let t = 0; t < index.length; t += 3)
  if (mapped(index[t]) && mapped(index[t + 1]) && mapped(index[t + 2]))
    F.push([id[index[t]], id[index[t + 1]], id[index[t + 2]]]);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm = a => Math.hypot(...a),
  dist = (a, b) => norm(sub(a, b));
const area2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function measure(Q, faces) {
  const areas3 = faces.map(([a, b, c]) => norm(cross(sub(P[b], P[a]), sub(P[c], P[a]))) / 2);
  const signed = faces.map(([a, b, c]) => area2(Q[a], Q[b], Q[c]) / 2);
  const orientation = Math.sign(signed.reduce((s, x, i) => s + Math.sign(x) * areas3[i], 0));
  const total3 = areas3.reduce((a, b) => a + b, 0),
    totalU = signed.reduce((s, x) => s + Math.abs(x), 0),
    k2 = totalU / total3;
  let flipped = 0,
    flippedArea = 0,
    areaLog = 0,
    tiny = 0;
  const ratios = [];
  faces.forEach((f, t) => {
    if (signed[t] * orientation <= 0) {
      flipped++;
      flippedArea += areas3[t];
    }
    const r = Math.abs(signed[t]) / (areas3[t] * k2);
    ratios.push(r);
    if (r < 0.05) tiny++;
    areaLog += areas3[t] * Math.abs(Math.log(Math.max(r, 1e-9)));
  });
  ratios.sort((a, b) => a - b);
  return {
    triangles: faces.length,
    flipped,
    flippedAreaShare: +(flippedArea / total3).toFixed(4),
    compressedBelow5pc: tiny,
    areaDistortion: +(areaLog / total3).toFixed(3),
    areaRatioP1: +ratios[Math.floor(ratios.length * 0.01)].toFixed(3),
    areaRatioP99: +ratios[Math.floor(ratios.length * 0.99)].toFixed(2),
    ...overlaps(Q, faces),
  };
}
// Recouvrements : paires de triangles non voisins dont les intérieurs se chevauchent (grille 512², axes séparateurs).
function overlaps(Q, faces) {
  const G = 512,
    cells = new Map(),
    boxes = faces.map(f => {
      const xs = f.map(v => Q[v][0]),
        ys = f.map(v => Q[v][1]);
      return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    });
  boxes.forEach((b, t) => {
    for (let x = Math.floor(b[0] * G); x <= Math.floor(b[1] * G); x++)
      for (let y = Math.floor(b[2] * G); y <= Math.floor(b[3] * G); y++) {
        const k = x * 4096 + y;
        (cells.get(k) ?? cells.set(k, []).get(k)).push(t);
      }
  });
  const pairs = new Set();
  let count = 0;
  const involved = new Set();
  for (const list of cells.values())
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i],
          b = list[j],
          key = a < b ? a * 1e6 + b : b * 1e6 + a;
        if (pairs.has(key)) continue;
        pairs.add(key);
        const A = boxes[a],
          B = boxes[b];
        if (A[1] <= B[0] || B[1] <= A[0] || A[3] <= B[2] || B[3] <= A[2] || faces[a].some(v => faces[b].includes(v)))
          continue;
        if (
          overlap(
            faces[a].map(v => Q[v]),
            faces[b].map(v => Q[v]),
          )
        ) {
          count++;
          involved.add(a);
          involved.add(b);
        }
      }
  return { overlappingPairs: count, overlappingTriangles: involved.size, involved };
}
function overlap(A, B) {
  for (const tri of [A, B])
    for (let k = 0; k < 3; k++) {
      const p = tri[k],
        q = tri[(k + 1) % 3],
        nx = q[1] - p[1],
        ny = p[0] - q[0];
      const pa = A.map(v => v[0] * nx + v[1] * ny),
        pb = B.map(v => v[0] * nx + v[1] * ny);
      if (Math.max(...pa) <= Math.min(...pb) + 1e-12 || Math.max(...pb) <= Math.min(...pa) + 1e-12) return false;
    }
  return true;
}

const report = {
  date: '2026-11-28',
  glb: file.split('/').slice(-2).join('/'),
  weldedVertices: P.length,
  uvConflictsAfterWeld: uvConflicts,
};
const current = measure(UV, F);
// Localisation des recouvrements : centre UV moyen par paquet de 0,05.
const spots = new Map();
for (const t of current.involved) {
  const c = [0, 1].map(k => F[t].reduce((s, v) => s + UV[v][k], 0) / 3),
    key = c.map(x => (Math.round(x * 20) / 20).toFixed(2)).join(',');
  spots.set(key, (spots.get(key) ?? 0) + 1);
}
delete current.involved;
report.current = { ...current, overlapSpots: Object.fromEntries([...spots].sort((a, b) => b[1] - a[1]).slice(0, 12)) };

// --- Topologie de la partie maquillable : composantes, bord, arêtes non manifold ---
const edges = new Map(),
  key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
for (const f of F)
  for (let k = 0; k < 3; k++) edges.set(key(f[k], f[(k + 1) % 3]), (edges.get(key(f[k], f[(k + 1) % 3])) ?? 0) + 1);
report.topology = { nonManifoldEdges: [...edges.values()].filter(c => c > 2).length };
const neighbours = new Map();
for (const f of F)
  for (const v of f) for (const u of f) if (u !== v) (neighbours.get(v) ?? neighbours.set(v, new Set()).get(v)).add(u);
const component = new Map();
let components = 0;
const sizes = [];
for (const v of neighbours.keys()) {
  if (component.has(v)) continue;
  const stack = [v];
  component.set(v, components);
  let size = 0;
  while (stack.length) {
    const x = stack.pop();
    size++;
    for (const u of neighbours.get(x))
      if (!component.has(u)) {
        component.set(u, components);
        stack.push(u);
      }
  }
  sizes.push(size);
  components++;
}
const main = sizes.indexOf(Math.max(...sizes));
report.topology.components = sizes.sort((a, b) => b - a).slice(0, 8);
const FM = F.filter(f => component.get(f[0]) === main);
// Bord orienté ; un sommet de bord partagé par deux éventails (« papillon ») rend le bord ambigu : on le compte.
const next = new Map();
let bowties = 0;
for (const f of FM)
  for (let k = 0; k < 3; k++) {
    const a = f[k],
      b = f[(k + 1) % 3];
    if (edges.get(key(a, b)) === 1) {
      if (next.has(a)) bowties++;
      next.set(a, b);
    }
  }
const loops = [],
  seen = new Set();
for (const start of next.keys()) {
  if (seen.has(start)) continue;
  const loop = [];
  let v = start;
  while (v !== undefined && !seen.has(v)) {
    seen.add(v);
    loop.push(v);
    v = next.get(v);
  }
  loops.push(loop);
}
const loopLength = loop => loop.reduce((s, v, i) => s + dist(P[v], P[loop[(i + 1) % loop.length]]), 0);
loops.sort((a, b) => loopLength(b) - loopLength(a));
report.topology.boundaryLoops = loops.length;
report.topology.bowtieVertices = bowties;
report.topology.holeSizes = loops.slice(1, 12).map(l => l.length);

// --- Tutte sur la composante principale (trous bouchés), gradient conjugué préconditionné (Jacobi), poids symétrisés ---
const outer = loops[0],
  holes = loops.slice(1),
  PV = [...P],
  FV = FM.map(f => [...f]);
for (const hole of holes) {
  const c = [0, 1, 2].map(k => hole.reduce((s, v) => s + P[v][k], 0) / hole.length),
    v = PV.length;
  PV.push(c);
  for (let i = 0; i < hole.length; i++) FV.push([hole[(i + 1) % hole.length], hole[i], v]);
}
const W = new Map();
for (const f of FV)
  for (let k = 0; k < 3; k++) {
    const i = f[k],
      j = f[(k + 1) % 3],
      l = f[(k + 2) % 3],
      eij = sub(PV[j], PV[i]),
      eil = sub(PV[l], PV[i]);
    const t = Math.tan(Math.acos(Math.max(-1, Math.min(1, dot(eij, eil) / (norm(eij) * norm(eil))))) / 2);
    const row = W.get(i) ?? W.set(i, new Map()).get(i);
    row.set(j, (row.get(j) ?? 0) + t / Math.max(norm(eij), 1e-12));
    row.set(l, (row.get(l) ?? 0) + t / Math.max(norm(eil), 1e-12));
  }
// Poids symétrisés (w_ij + w_ji) / 2 : toujours positifs, donc le théorème de Tutte-Floater s'applique encore, et la
// matrice devient symétrique définie positive pour le gradient conjugué (les poids bruts ne le sont pas).
for (const [i, row] of W)
  for (const [j, w] of row)
    if (i < j) {
      const back = W.get(j)?.get(i) ?? 0,
        mean = (w + back) / 2;
      row.set(j, mean);
      (W.get(j) ?? W.set(j, new Map()).get(j)).set(i, mean);
    }
// Bord sur un cercle, par longueur d'arc 3D, orienté et placé comme l'UV1 actuel.
const centre = [0, 1].map(k => outer.reduce((s, v) => s + UV[v][k], 0) / outer.length),
  perimeter = loopLength(outer);
const sense = Math.sign(outer.reduce((s, v, i) => s + area2(centre, UV[v], UV[outer[(i + 1) % outer.length]]), 0));
let arc = 0;
const start = Math.atan2(UV[outer[0]][1] - centre[1], UV[outer[0]][0] - centre[0]);
const fixed = new Map(
  outer.map((v, i) => {
    if (i) arc += dist(P[outer[i - 1]], P[v]);
    const a = start + (sense * 2 * Math.PI * arc) / perimeter;
    return [v, [Math.cos(a), Math.sin(a)]];
  }),
);
const free = [...W.keys()].filter(v => !fixed.has(v)),
  slot = new Map(free.map((v, i) => [v, i]));
const solve = axis => {
  const m = free.length,
    b = new Float64Array(m),
    diag = new Float64Array(m);
  free.forEach((v, r) => {
    for (const [u, w] of W.get(v)) {
      diag[r] += w;
      if (fixed.has(u)) b[r] += w * fixed.get(u)[axis];
    }
  });
  const apply = (x, y) =>
    free.forEach((v, r) => {
      let s = diag[r] * x[r];
      for (const [u, w] of W.get(v)) if (!fixed.has(u)) s -= w * x[slot.get(u)];
      y[r] = s;
    });
  const x = new Float64Array(m),
    r = Float64Array.from(b),
    z = r.map((v, i) => v / diag[i]),
    p = Float64Array.from(z),
    Ap = new Float64Array(m);
  let rz = r.reduce((s, v, i) => s + v * z[i], 0),
    iterations = 0;
  for (; iterations < 20000; iterations++) {
    apply(p, Ap);
    const alpha = rz / p.reduce((s, v, i) => s + v * Ap[i], 0);
    for (let i = 0; i < m; i++) {
      x[i] += alpha * p[i];
      r[i] -= alpha * Ap[i];
    }
    if (Math.sqrt(r.reduce((s, v) => s + v * v, 0)) < 1e-12 * Math.sqrt(b.reduce((s, v) => s + v * v, 0) || 1)) break;
    for (let i = 0; i < m; i++) z[i] = r[i] / diag[i];
    const next = r.reduce((s, v, i) => s + v * z[i], 0);
    for (let i = 0; i < m; i++) p[i] = z[i] + (next / rz) * p[i];
    rz = next;
  }
  return { x, iterations };
};
const sx = solve(0),
  sy = solve(1);
const Q = PV.map((_, v) =>
  fixed.has(v) ? fixed.get(v) : slot.has(v) ? [sx.x[slot.get(v)], sy.x[slot.get(v)]] : [NaN, NaN],
);
// Même centre et même aire que l'UV1 actuel de la composante.
const areaOf = (R, faces) => faces.reduce((s, [a, b, c]) => s + Math.abs(area2(R[a], R[b], R[c])) / 2, 0);
const s = Math.sqrt(areaOf(UV, FM) / areaOf(Q, FM)),
  qc = [0, 1].map(k => outer.reduce((t, v) => t + Q[v][k], 0) / outer.length);
const fitted = Q.map(([x, y]) => [centre[0] + (x - qc[0]) * s, centre[1] + (y - qc[1]) * s]);
const tutte = measure(fitted, FM);
delete tutte.involved;
const shifts = [...new Set(FM.flat())]
  .map(v => Math.hypot(fitted[v][0] - UV[v][0], fitted[v][1] - UV[v][1]) * 1024)
  .sort((a, b) => a - b);
report.tutteCircle = {
  ...tutte,
  solverIterations: [sx.iterations, sy.iterations],
  shiftTexels: {
    median: +shifts[shifts.length >> 1].toFixed(1),
    p95: +shifts[Math.floor(shifts.length * 0.95)].toFixed(1),
    max: +shifts.at(-1).toFixed(1),
  },
};
const mainCurrent = measure(UV, FM);
delete mainCurrent.involved;
report.currentMainComponent = mainCurrent;
const out = process.argv[3];
if (out) writeFileSync(out, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
