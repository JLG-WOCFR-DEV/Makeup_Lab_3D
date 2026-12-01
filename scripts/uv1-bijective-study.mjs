// Étude hors ligne (lot 5.2, 28 novembre 2026) : un mapping UV1 bijectif du maillage canonique est-il possible, et à
// quel prix ? Rien n'est écrit dans le studio : ni le look, ni le mapping utilisé, ni les assets ne changent.
// Usage : node scripts/uv1-bijective-study.mjs [sortie.json]
// Le script lit l'OBJ canonique (468 sommets, 898 triangles), mesure le mapping actuel (projection frontale de
// MediaPipe) puis calcule deux plongements de Tutte (poids de valeur moyenne de Floater, positifs) :
//  A. bord extérieur sur un cercle, paramétré par la longueur d'arc 3D : bijectif par le théorème de Tutte-Floater ;
//  B. bord extérieur fixé à sa position UV1 actuelle : raccord direct avec l'atlas actuel, sans garantie (bord non convexe) ;
//  C. comme A, puis relaxation locale/globale « as-rigid-as-possible » avec recherche linéaire qui refuse tout
//     retournement : moins de distorsion, bijectivité conservée.
// Les trous (yeux, bouche) sont bouchés par un sommet virtuel au barycentre 3D de leur bord, retiré ensuite.
import { readFileSync, writeFileSync } from 'node:fs';

const obj = readFileSync(
  new URL('../apps/web-studio/public/assets/canonical/canonical_face_model.obj', import.meta.url),
  'utf8',
);
const P = [],
  T = [],
  F = [];
const vt = [],
  map = new Map();
for (const row of obj.split(/\r?\n/)) {
  const [tag, ...parts] = row.trim().split(/\s+/);
  if (tag === 'v') P.push(parts.map(Number));
  if (tag === 'vt') vt.push(parts.map(Number));
  if (tag === 'f')
    F.push(
      parts.map(part => {
        const [v, t] = part.split('/').map(n => Number(n) - 1);
        map.set(v, t);
        return v;
      }),
    );
}
for (let i = 0; i < P.length; i++) T.push(vt[map.get(i)]);
const n = P.length;

// --- Topologie : arêtes de bord et boucles ---
const edgeUse = new Map(),
  key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
for (const f of F)
  for (let k = 0; k < 3; k++) {
    const a = f[k],
      b = f[(k + 1) % 3];
    edgeUse.set(key(a, b), (edgeUse.get(key(a, b)) ?? 0) + 1);
  }
const next = new Map(); // arête orientée de bord a → b (sens des faces)
for (const f of F)
  for (let k = 0; k < 3; k++) {
    const a = f[k],
      b = f[(k + 1) % 3];
    if (edgeUse.get(key(a, b)) === 1) next.set(a, b);
  }
const loops = [],
  seen = new Set();
for (const start of next.keys()) {
  if (seen.has(start)) continue;
  const loop = [];
  let v = start;
  while (!seen.has(v)) {
    seen.add(v);
    loop.push(v);
    v = next.get(v);
  }
  loops.push(loop);
}
const length3 = loop => loop.reduce((sum, v, i) => sum + dist(P[v], P[loop[(i + 1) % loop.length]]), 0);
function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
loops.sort((a, b) => length3(b) - length3(a));
const outer = loops[0],
  holes = loops.slice(1);

// Maillage bouché : un sommet virtuel par trou.
const PV = P.map(p => [...p]),
  FV = F.map(f => [...f]);
for (const hole of holes) {
  const c = [0, 1, 2].map(k => hole.reduce((s, v) => s + P[v][k], 0) / hole.length),
    id = PV.length;
  PV.push(c);
  // Le bord d'un trou tourne dans le sens opposé aux faces voisines : on ferme dans le sens inverse.
  for (let i = 0; i < hole.length; i++) FV.push([hole[(i + 1) % hole.length], hole[i], id]);
}
const N = PV.length;

// --- Mesures d'un mapping ---
const area2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function measure(U, faces = F) {
  let total3 = 0,
    totalU = 0;
  const rows = [];
  for (const [a, b, c] of faces) {
    const e1 = sub(P[b], P[a]),
      e2 = sub(P[c], P[a]),
      A3 = norm(cross(e1, e2)) / 2;
    // Repère local 2D du triangle 3D.
    const x = scale(e1, 1 / norm(e1)),
      z = cross(e1, e2),
      y = cross(scale(z, 1 / norm(z)), x);
    const p1 = [norm(e1), 0],
      p2 = [dot(e2, x), dot(e2, y)];
    const u1 = [U[b][0] - U[a][0], U[b][1] - U[a][1]],
      u2 = [U[c][0] - U[a][0], U[c][1] - U[a][1]];
    // Jacobienne J tel que J·p = u : J = [u1 u2]·[p1 p2]^-1
    const det = p1[0] * p2[1] - p1[1] * p2[0];
    const J = [
      (u1[0] * p2[1] - u2[0] * p1[1]) / det,
      (u2[0] * p1[0] - u1[0] * p2[0]) / det,
      (u1[1] * p2[1] - u2[1] * p1[1]) / det,
      (u2[1] * p1[0] - u1[1] * p2[0]) / det,
    ];
    const signed = J[0] * J[3] - J[1] * J[2];
    const s = singular(J);
    total3 += A3;
    totalU += Math.abs(area2(U[a], U[b], U[c])) / 2;
    rows.push({ A3, signed, s });
  }
  const k = Math.sqrt(totalU / total3); // échelle globale : aire UV totale ↔ aire 3D totale
  const orientation = Math.sign(rows.reduce((s, r) => s + r.signed * r.A3, 0));
  let flipped = 0,
    degenerate = 0,
    conformal = 0,
    areaLog = 0,
    worstConformal = 0,
    stretch = [];
  for (const r of rows) {
    if (r.signed * orientation < 0) flipped++;
    if (Math.abs(r.signed) < 1e-12) degenerate++;
    const [s1, s2] = r.s,
      q = s2 > 1e-12 ? s1 / s2 : Infinity;
    conformal += r.A3 * Math.min(q, 1e3);
    worstConformal = Math.max(worstConformal, q);
    areaLog += r.A3 * Math.abs(Math.log(Math.max(s1 * s2, 1e-12) / (k * k)));
    stretch.push(s1 / k);
  }
  stretch.sort((a, b) => a - b);
  return {
    flipped,
    degenerate,
    conformalMean: +(conformal / total3).toFixed(3),
    conformalMax: +worstConformal.toFixed(1),
    areaDistortion: +(areaLog / total3).toFixed(3),
    stretchP99: +stretch[Math.floor(stretch.length * 0.99)].toFixed(2),
    overlaps: countOverlaps(U, faces),
  };
}
function singular([a, b, c, d]) {
  const e = (a + d) / 2,
    f = (a - d) / 2,
    g = (c + b) / 2,
    h = (c - b) / 2;
  const q = Math.hypot(e, h),
    r = Math.hypot(f, g);
  return [q + r, Math.abs(q - r)];
}
// Paires de triangles non voisins dont les intérieurs UV se recouvrent (test par axes séparateurs).
function countOverlaps(U, faces) {
  const boxes = faces.map(f => {
    const xs = f.map(v => U[v][0]),
      ys = f.map(v => U[v][1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  });
  let count = 0;
  for (let i = 0; i < faces.length; i++)
    for (let j = i + 1; j < faces.length; j++) {
      const a = boxes[i],
        b = boxes[j];
      if (a[1] <= b[0] || b[1] <= a[0] || a[3] <= b[2] || b[3] <= a[2]) continue;
      if (faces[i].some(v => faces[j].includes(v))) continue;
      if (
        trianglesOverlap(
          faces[i].map(v => U[v]),
          faces[j].map(v => U[v]),
        )
      )
        count++;
    }
  return count;
}
function trianglesOverlap(A, B) {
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
function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a) {
  return Math.hypot(...a);
}
function scale(a, s) {
  return a.map(x => x * s);
}

// --- Poids de valeur moyenne (Floater), positifs, sur le maillage bouché ---
function meanValueWeights() {
  const W = Array.from({ length: N }, () => new Map());
  for (const f of FV)
    for (let k = 0; k < 3; k++) {
      const i = f[k],
        j = f[(k + 1) % 3],
        l = f[(k + 2) % 3];
      // Angles en i dans le triangle (i, j, l) : contribution tan(α/2) / |ij| à w_ij et à w_il.
      const eij = sub(PV[j], PV[i]),
        eil = sub(PV[l], PV[i]);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot(eij, eil) / (norm(eij) * norm(eil)))));
      const t = Math.tan(angle / 2);
      W[i].set(j, (W[i].get(j) ?? 0) + t / norm(eij));
      W[i].set(l, (W[i].get(l) ?? 0) + t / norm(eil));
    }
  return W;
}
// Résout L·x = b pour les sommets libres (Gauss-Seidel préconditionné → gradient conjugué serait plus rapide ; Gauss dense suffit ici).
function solveTutte(W, fixed) {
  const free = [...Array(N).keys()].filter(v => !fixed.has(v)),
    index = new Map(free.map((v, i) => [v, i])),
    m = free.length;
  const A = Array.from({ length: m }, () => new Float64Array(m)),
    bx = new Float64Array(m),
    by = new Float64Array(m);
  free.forEach((v, r) => {
    let sum = 0;
    for (const [u, w] of W[v]) {
      sum += w;
      if (fixed.has(u)) {
        const [x, y] = fixed.get(u);
        bx[r] += w * x;
        by[r] += w * y;
      } else A[r][index.get(u)] -= w;
    }
    A[r][r] += sum;
  });
  const [x, y] = gauss(A, [bx, by]);
  const U = Array.from({ length: N }, (_, v) =>
    fixed.has(v) ? [...fixed.get(v)] : [x[index.get(v)], y[index.get(v)]],
  );
  return U;
}
function gauss(A, rhs) {
  const m = A.length,
    B = rhs.map(b => Float64Array.from(b));
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (const b of B) [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < m; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < m; k++) A[r][k] -= f * A[c][k];
      for (const b of B) b[r] -= f * b[c];
    }
  }
  return B.map(b => {
    const x = new Float64Array(m);
    for (let r = m - 1; r >= 0; r--) {
      let s = b[r];
      for (let k = r + 1; k < m; k++) s -= A[r][k] * x[k];
      x[r] = s / A[r][r];
    }
    return x;
  });
}

// Normalise un plongement dans le carré UV actuel : même centre et même aire que le mapping actuel.
function fit(U, reference) {
  const real = U.slice(0, n),
    centre = c => [0, 1].map(k => c.reduce((s, p) => s + p[k], 0) / c.length);
  const area = c => F.reduce((s, [a, b, d]) => s + Math.abs(area2(c[a], c[b], c[d])) / 2, 0);
  const [cx, cy] = centre(real),
    [rx, ry] = centre(reference),
    s = Math.sqrt(area(reference) / area(real));
  return U.map(([x, y]) => [rx + (x - cx) * s, ry + (y - cy) * s]);
}

const report = {
  date: '2026-11-28',
  mesh: { vertices: n, triangles: F.length, holes: holes.map(h => h.length), outer: outer.length },
};
report.current = measure(T);

const W = meanValueWeights();
// A : cercle, longueur d'arc 3D, orienté comme le mapping actuel.
const perimeter = length3(outer);
let arc = 0;
const startAngle = Math.atan2(T[outer[0]][1] - 0.5, T[outer[0]][0] - 0.5),
  sense = Math.sign(
    area2(T[outer[0]], T[outer[Math.floor(outer.length / 3)]], T[outer[Math.floor((2 * outer.length) / 3)]]),
  );
const circle = new Map(
  outer.map((v, i) => {
    if (i) arc += dist(P[outer[i - 1]], P[v]);
    const t = startAngle + (sense * 2 * Math.PI * arc) / perimeter;
    return [v, [0.5 + 0.5 * Math.cos(t), 0.5 + 0.5 * Math.sin(t)]];
  }),
);
const tutteCircle = fit(solveTutte(W, circle), T);
report.tutteCircle = measure(tutteCircle);
// B : bord actuel.
const tutteBorder = solveTutte(W, new Map(outer.map(v => [v, T[v]])));
report.tutteBorder = measure(tutteBorder);

// C : relaxation ARAP locale/globale à partir de A, pas accepté seulement sans retournement (bord libre).
function arap(U0, iterations = 30) {
  let U = U0.map(p => [...p]);
  const orientation = Math.sign(F.reduce((s, [a, b, c]) => s + area2(U[a], U[b], U[c]), 0));
  const valid = V => F.every(([a, b, c]) => area2(V[a], V[b], V[c]) * orientation > 1e-14);
  // Cotangentes 3D (clippées) pour l'étape globale.
  const cot = (a, b, c) => {
    const u = sub(P[a], P[c]),
      v = sub(P[b], P[c]);
    return Math.max(dot(u, v) / norm(cross(u, v)), 1e-3);
  };
  const local = F.map(([a, b, c]) => {
    const e1 = sub(P[b], P[a]),
      e2 = sub(P[c], P[a]),
      x = scale(e1, 1 / norm(e1)),
      z = cross(e1, e2),
      y = cross(scale(z, 1 / norm(z)), x);
    return [
      [0, 0],
      [norm(e1), 0],
      [dot(e2, x), dot(e2, y)],
    ];
  });
  let accepted = 0;
  for (let it = 0; it < iterations; it++) {
    // Étape locale : rotation optimale par triangle.
    const R = F.map((f, t) => {
      let a = 0,
        b = 0;
      for (let k = 0; k < 3; k++) {
        const i = f[k],
          j = f[(k + 1) % 3],
          w = cot(i, j, f[(k + 2) % 3]);
        const du = [U[i][0] - U[j][0], U[i][1] - U[j][1]],
          dp = [local[t][k][0] - local[t][(k + 1) % 3][0], local[t][k][1] - local[t][(k + 1) % 3][1]];
        a += w * (du[0] * dp[0] + du[1] * dp[1]);
        b += w * (du[1] * dp[0] - du[0] * dp[1]);
      }
      const r = Math.hypot(a, b) || 1;
      return [a / r, b / r];
    });
    // Étape globale : système de Poisson, un sommet fixé (translation).
    const A = Array.from({ length: n }, () => new Float64Array(n)),
      bx = new Float64Array(n),
      by = new Float64Array(n);
    F.forEach((f, t) => {
      for (let k = 0; k < 3; k++) {
        const i = f[k],
          j = f[(k + 1) % 3],
          w = cot(i, j, f[(k + 2) % 3]);
        const dp = [local[t][k][0] - local[t][(k + 1) % 3][0], local[t][k][1] - local[t][(k + 1) % 3][1]],
          [c, s] = R[t];
        const rx = (c * dp[0] - s * dp[1]) * w,
          ry = (s * dp[0] + c * dp[1]) * w;
        A[i][i] += w;
        A[j][j] += w;
        A[i][j] -= w;
        A[j][i] -= w;
        bx[i] += rx;
        by[i] += ry;
        bx[j] -= rx;
        by[j] -= ry;
      }
    });
    A[0].fill(0);
    A[0][0] = 1;
    bx[0] = U[0][0];
    by[0] = U[0][1];
    const [x, y] = gauss(A, [bx, by]);
    const target = Array.from({ length: n }, (_, v) => [x[v], y[v]]);
    // Recherche linéaire : le premier pas sans retournement.
    let step = 1,
      done = false;
    for (let tries = 0; tries < 12 && !done; tries++, step /= 2) {
      const V = U.map((p, v) => [p[0] + (target[v][0] - p[0]) * step, p[1] + (target[v][1] - p[1]) * step]);
      if (valid(V)) {
        U = V;
        done = true;
        accepted++;
      }
    }
    if (!done) break;
  }
  return { U, accepted };
}
const relaxed = arap(tutteCircle.slice(0, n));
const arapFit = fit(relaxed.U, T);
report.tutteArap = { ...measure(arapFit), iterations: relaxed.accepted };

// Écart au mapping actuel (déplacement des sommets dans l'atlas, en texels 1024²) pour juger du coût de migration.
const shift = U => {
  const d = T.map((t, v) => Math.hypot(U[v][0] - t[0], U[v][1] - t[1]) * 1024).sort((a, b) => a - b);
  return {
    median: +d[d.length >> 1].toFixed(1),
    p95: +d[Math.floor(d.length * 0.95)].toFixed(1),
    max: +d.at(-1).toFixed(1),
  };
};
report.shiftTexels = { tutteCircle: shift(tutteCircle), tutteBorder: shift(tutteBorder), tutteArap: shift(arapFit) };
// Triangles retournés du mapping actuel, pour localiser les replis (centre UV).
report.currentFlippedAt = F.filter(([a, b, c]) => {
  const s = area2(T[a], T[b], T[c]);
  return s * Math.sign(F.reduce((sum, [x, y, z]) => sum + area2(T[x], T[y], T[z]), 0)) < 0;
})
  .map(f => f.map(v => T[v]))
  .map(tri => [0, 1].map(k => +(tri.reduce((s, p) => s + p[k], 0) / 3).toFixed(3)));
const out = process.argv[2];
if (out)
  writeFileSync(
    out,
    JSON.stringify({ report, uv: { tutteCircle: tutteCircle.slice(0, n), tutteArap: arapFit } }, null, 1),
  );
console.log(JSON.stringify(report, null, 1));
