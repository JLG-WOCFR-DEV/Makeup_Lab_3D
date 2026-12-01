// skin-uv1-repair-v1 : topologie de la partie peignable et triangles fautifs (retournés ou qui se recouvrent) de l'UV de
// peinture. Les sommets sont soudés deux fois : par position (voisinage réel de la peau) et par position + UV (inconnues du
// correctif ; une couture d'UV y reste une fente figée).
export function paintMesh(skin, paint) {
  const { position, index } = skin,
    count = position.length / 3,
    { uv, valid } = paint;
  const pkey = i =>
    `${Math.round(position[i * 3] * 1e6)},${Math.round(position[i * 3 + 1] * 1e6)},${Math.round(position[i * 3 + 2] * 1e6)}`;
  const pweld = new Map(),
    pnode = new Int32Array(count),
    rweld = new Map(),
    rnode = new Int32Array(count).fill(-1),
    nodes = [];
  for (let i = 0; i < count; i++) {
    const pk = pkey(i);
    if (!pweld.has(pk)) pweld.set(pk, pweld.size);
    pnode[i] = pweld.get(pk);
    if (!valid[i]) continue;
    const rk = `${pk}|${uv[i * 2]}|${uv[i * 2 + 1]}`;
    if (!rweld.has(rk)) {
      rweld.set(rk, nodes.length);
      nodes.push({
        p: [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]],
        uv: [uv[i * 2], 1 - uv[i * 2 + 1]],
        pnode: pnode[i],
        instances: [],
      });
    }
    rnode[i] = rweld.get(rk);
    nodes[rnode[i]].instances.push(i);
  }
  const variants = new Map();
  for (const n of nodes) variants.set(n.pnode, (variants.get(n.pnode) ?? 0) + 1);
  const seam = nodes.map(n => variants.get(n.pnode) > 1);
  const faces = [],
    faceIndex = [];
  for (let t = 0; t < index.length; t += 3)
    if (valid[index[t]] && valid[index[t + 1]] && valid[index[t + 2]]) {
      const f = [rnode[index[t]], rnode[index[t + 1]], rnode[index[t + 2]]];
      if (f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) continue;
      faces.push(f);
      faceIndex.push(t / 3);
    }
  return { nodes, faces, faceIndex, seam, rnode, pnode };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => Math.hypot(...a);
export const area2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const area3 = (P, [a, b, c]) => norm(cross(sub(P[b], P[a]), sub(P[c], P[a]))) / 2;

function overlap(A, B) {
  for (const tri of [A, B])
    for (let k = 0; k < 3; k++) {
      const p = tri[k],
        q = tri[(k + 1) % 3],
        nx = q[1] - p[1],
        ny = p[0] - q[0];
      const pa = A.map(v => v[0] * nx + v[1] * ny),
        pb = B.map(v => v[0] * nx + v[1] * ny);
      // Tolérance relative : deux triangles qui ne font que se toucher ne se recouvrent pas.
      const scale = 1e-9 * Math.hypot(nx, ny);
      if (Math.max(...pa) <= Math.min(...pb) + scale || Math.max(...pb) <= Math.min(...pa) + scale) return false;
    }
  return true;
}
/** Paires de triangles sans sommet commun (soudure par position) dont les intérieurs se recouvrent. */
export function overlaps(Q, faces, pnodeOf) {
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
  const pairs = new Set(),
    involved = new Set();
  let count = 0;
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
        if (A[1] <= B[0] || B[1] <= A[0] || A[3] <= B[2] || B[3] <= A[2]) continue;
        const pa = faces[a].map(v => pnodeOf[v]),
          pb = faces[b].map(v => pnodeOf[v]);
        if (pa.some(v => pb.includes(v))) continue;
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
  return { pairs: count, involved };
}
/** Orientation majoritaire pondérée par l'aire 3D, calculée une fois sur l'UV d'origine. */
export function orientationOf(P, Q, faces) {
  return Math.sign(faces.reduce((s, f) => s + Math.sign(area2(Q[f[0]], Q[f[1]], Q[f[2]])) * area3(P, f), 0));
}
export function faults(P, Q, faces, pnodeOf, orientation) {
  const { pairs, involved } = overlaps(Q, faces, pnodeOf),
    flipped = new Set();
  faces.forEach((f, t) => {
    if (area2(Q[f[0]], Q[f[1]], Q[f[2]]) * orientation <= 0) flipped.add(t);
  });
  const all = new Set([...involved, ...flipped]);
  return { flipped, overlapping: involved, pairs, all };
}
/** Boucles de bord orientées (arêtes portées par un seul triangle), la plus longue en 3D d'abord. */
export function boundaryLoops(P, faces) {
  const edges = new Map(),
    key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const f of faces)
    for (let k = 0; k < 3; k++) edges.set(key(f[k], f[(k + 1) % 3]), (edges.get(key(f[k], f[(k + 1) % 3])) ?? 0) + 1);
  const next = new Map();
  let bowties = 0;
  for (const f of faces)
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
  const length = loop => loop.reduce((s, v, i) => s + norm(sub(P[v], P[loop[(i + 1) % loop.length]])), 0);
  loops.sort((a, b) => length(b) - length(a));
  return { loops, bowties, nonManifold: [...edges.values()].filter(c => c > 2).length };
}
/** Composantes connexes par triangles (voisinage par position). */
export function components(faces, pnodeOf) {
  const parent = new Map(),
    find = x => {
      while (parent.get(x) !== x) {
        parent.set(x, parent.get(parent.get(x)));
        x = parent.get(x);
      }
      return x;
    };
  for (const f of faces) for (const v of f) if (!parent.has(pnodeOf[v])) parent.set(pnodeOf[v], pnodeOf[v]);
  for (const f of faces) {
    const a = find(pnodeOf[f[0]]);
    for (const v of f.slice(1)) {
      const b = find(pnodeOf[v]);
      if (a !== b) parent.set(b, a);
    }
  }
  return faces.map(f => find(pnodeOf[f[0]]));
}
