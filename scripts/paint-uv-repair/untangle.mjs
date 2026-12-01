// skin-uv1-repair-v1 : dépliage local sans retournement. Paquets = triangles fautifs agrandis de R anneaux ; bord du paquet,
// bord extérieur et coutures figés à l'UV d'origine. Trous (yeux, narines) bouchés par découpage en oreilles, bouche par
// un éventail depuis un sommet virtuel libre : leur bord ne peut pas passer sur l'autre rive. Énergie de Garanzha et al. (« Foldover-free maps in 50 lines of code »,
// 2021) : f_ε(J) = ((1 − θ)·tr(JᵀJ) + θ·(det²J + 1)) / χ(det J, ε), avec χ(D, ε) = (D + √(ε² + D²)) / 2, ε décroissant.
// Forme de référence : le triangle d'origine s'il est sain, sinon sa forme 3D mise à l'échelle locale de l'atlas. Puis
// les sommets à peine déplacés reviennent au bit près à leur UV d'origine quand cela ne recrée aucun défaut.
import { area2, area3, boundaryLoops, faults, norm } from './mesh-faults.mjs';

// Les triangles ajoutés dans les trous gardent une barrière adoucie (ε ≥ 0,1) : l'éventail de la bouche, non étoilée, reste
// en partie retourné et ne doit pas écraser les lèvres réelles (ε = 1 déplace 22 % de sommets en plus, ε → 0 dégénère).
const THETA = 0.5,
  VIRTUAL_WEIGHT = 0.05,
  VIRTUAL_EPS = 0.1;
const chi = (d, e) => (d + Math.sqrt(e * e + d * d)) / 2;

function flatten(P, [a, b, c], scale) {
  const e1 = [P[b][0] - P[a][0], P[b][1] - P[a][1], P[b][2] - P[a][2]],
    e2 = [P[c][0] - P[a][0], P[c][1] - P[a][1], P[c][2] - P[a][2]];
  const l1 = norm(e1),
    x = (e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]) / l1,
    y = Math.sqrt(Math.max(0, e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2 - x * x));
  return [
    [l1 * scale, 0],
    [x * scale, y * scale],
  ];
}

export function untangle(input, options = {}) {
  const { P: P0, Q: Q0, faces, pnodeOf, seam, orientation } = input,
    rings = options.rings ?? [1, 2, 3, 4, 6, 8, 12],
    log = options.log ?? (() => {});
  const n0 = Q0.length,
    sign = orientation;
  // Orientation positive partout : on travaille dans le repère où la majorité est directe.
  const Qs = Q0.map(([u, v]) => [u, sign > 0 ? v : -v]);
  const { loops } = boundaryLoops(P0, faces),
    outer = new Set(loops[0]);
  const P = [...P0],
    Q = Qs.map(q => [...q]),
    F = faces.map(f => [...f]),
    virtual = [];
  // Trous bouchés par découpage en oreilles du bord, dans le plan moyen de leur bord 3D (sans sommet ajouté) : la
  // bouche n'est pas étoilée, un éventail depuis un sommet virtuel y resterait retourné. Les triangles ajoutés parcourent
  // le bord en sens inverse, donc ont l'orientation des triangles réels ; ils empêchent un bord de traverser l'autre.
  // Ordre d'essai : plan de l'UV d'origine (bord simple), puis plan moyen 3D ; sinon le trou reste ouvert (contrôle des
  // recouvrements seul).
  const holeFill = [],
    fans = [];
  for (const hole of loops.slice(1)) {
    const loop = [...hole].reverse(),
      uvPlane = new Map(loop.map(v => [v, Qs[v]]));
    let tris = null,
      plane = 'uv';
    try {
      tris = earClip(loop, uvPlane);
    } catch {
      plane = '3d';
      try {
        tris = earClip(loop, projected(P0, loop));
      } catch {
        plane = 'fan';
      }
    }
    if (!tris) {
      // Bouche : éventail complet depuis un sommet virtuel libre (barycentre du bord au départ). Une partie reste retournée
      // (bord non étoilé) ; sa barrière empêche les deux lèvres de passer l'une sur l'autre.
      const v = P.length;
      P.push([0, 1, 2].map(k => hole.reduce((s, x) => s + P0[x][k], 0) / hole.length));
      Q.push([0, 1].map(k => hole.reduce((s, x) => s + Qs[x][k], 0) / hole.length));
      tris = loop.map((a, i) => [a, loop[(i + 1) % loop.length], v]);
      fans.push(v);
      plane = `fan(${tris.length}/${loop.length})`;
    }
    holeFill.push(`${hole.length}:${plane}`);
    for (const tri of tris ?? []) {
      F.push(tri);
      virtual.push(F.length - 1);
    }
  }
  log({ holeFill: holeFill.join(' ') });
  const isVirtual = new Uint8Array(F.length);
  for (const t of virtual) isVirtual[t] = 1;
  const neighbours = Array.from({ length: P.length }, () => new Set()),
    incident = Array.from({ length: P.length }, () => []);
  F.forEach((f, t) => {
    for (const v of f) {
      incident[v].push(t);
      for (const u of f) if (u !== v) neighbours[v].add(u);
    }
  });
  // Échelle locale de l'atlas (aire UV / aire 3D) sur les triangles sains d'origine.
  const initial = faults(P0, Q0, faces, pnodeOf, orientation).all;
  const ratio = faces.map((f, t) =>
    initial.has(t) ? NaN : Math.abs(area2(Qs[f[0]], Qs[f[1]], Qs[f[2]])) / 2 / area3(P0, f),
  );
  const global = (() => {
    const r = ratio.filter(Number.isFinite).sort((a, b) => a - b);
    return r[r.length >> 1];
  })();
  const vertexRatio = new Float64Array(P.length).fill(NaN);
  for (let v = 0; v < n0; v++) {
    const r = incident[v].filter(t => !isVirtual[t] && Number.isFinite(ratio[t])).map(t => ratio[t]);
    if (r.length) vertexRatio[v] = r.reduce((a, b) => a + b, 0) / r.length;
  }
  const localScale = f => {
    const r = f.map(v => vertexRatio[v]).filter(Number.isFinite);
    return Math.sqrt(r.length ? r.reduce((a, b) => a + b, 0) / r.length : global);
  };
  // Références : Rinv = R⁻¹ (R = [r1 r2] en colonnes) et poids = aire de référence.
  const RI = new Float64Array(F.length * 4),
    weight = new Float64Array(F.length);
  F.forEach((f, t) => {
    let r1, r2;
    const a2 = area2(Q[f[0]], Q[f[1]], Q[f[2]]);
    const expected = isVirtual[t] ? 0 : area3(P0, f) * localScale(f) ** 2 * 2;
    if (!isVirtual[t] && Number.isFinite(ratio[t]) && a2 > 0.1 * expected) {
      r1 = [Q[f[1]][0] - Q[f[0]][0], Q[f[1]][1] - Q[f[0]][1]];
      r2 = [Q[f[2]][0] - Q[f[0]][0], Q[f[2]][1] - Q[f[0]][1]];
    } else [r1, r2] = flatten(P, f, localScale(isVirtual[t] ? f.slice(0, 2) : f));
    const det = r1[0] * r2[1] - r2[0] * r1[1];
    RI.set([r2[1] / det, -r2[0] / det, -r1[1] / det, r1[0] / det], t * 4);
    weight[t] = (Math.abs(det) / 2) * (isVirtual[t] ? VIRTUAL_WEIGHT : 1);
  });
  const X = new Float64Array(P.length * 2);
  Q.forEach((q, v) => {
    X[v * 2] = q[0];
    X[v * 2 + 1] = q[1];
  });
  const FI = Int32Array.from(F.flat());
  // J = D·Rinv, D = [d1 d2] en colonnes.
  const detAt = t => {
    const a = FI[t * 3],
      b = FI[t * 3 + 1],
      c = FI[t * 3 + 2],
      o = t * 4;
    const d1x = X[b * 2] - X[a * 2],
      d1y = X[b * 2 + 1] - X[a * 2 + 1],
      d2x = X[c * 2] - X[a * 2],
      d2y = X[c * 2 + 1] - X[a * 2 + 1];
    return (d1x * d2y - d2x * d1y) * (RI[o] * RI[o + 3] - RI[o + 1] * RI[o + 2]);
  };
  const moved = new Set(),
    report = [];
  const lookQ = () => Array.from({ length: n0 }, (_, v) => [X[v * 2], sign > 0 ? X[v * 2 + 1] : -X[v * 2 + 1]]);
  for (const R of rings) {
    const bad = faults(P0, lookQ(), faces, pnodeOf, orientation).all;
    if (!bad.size) break;
    let patch = new Set();
    for (const t of bad) for (const v of faces[t]) patch.add(v);
    for (let r = 0; r < R; r++) {
      const grown = new Set(patch);
      for (const v of patch) for (const u of neighbours[v]) if (u < n0) grown.add(u);
      patch = grown;
    }
    const free = [...patch].filter(
      v => !outer.has(v) && !seam[v] && [...neighbours[v]].every(u => u >= n0 || patch.has(u)),
    );
    const freeSet = new Set(free);
    for (const v of fans) if ([...neighbours[v]].some(u => freeSet.has(u))) free.push(v);
    const slot = new Int32Array(P.length).fill(-1);
    free.forEach((v, i) => {
      slot[v] = i;
    });
    const active = Int32Array.from(new Set(free.flatMap(v => incident[v])));
    const energy = (x, eps, grad) => {
      for (let i = 0; i < free.length; i++) {
        X[free[i] * 2] = x[i * 2];
        X[free[i] * 2 + 1] = x[i * 2 + 1];
      }
      if (grad) grad.fill(0);
      let E = 0;
      for (let k = 0; k < active.length; k++) {
        const t = active[k],
          a = FI[t * 3],
          b = FI[t * 3 + 1],
          c = FI[t * 3 + 2],
          o = t * 4;
        const m00 = RI[o],
          m01 = RI[o + 1],
          m10 = RI[o + 2],
          m11 = RI[o + 3];
        const d1x = X[b * 2] - X[a * 2],
          d1y = X[b * 2 + 1] - X[a * 2 + 1],
          d2x = X[c * 2] - X[a * 2],
          d2y = X[c * 2 + 1] - X[a * 2 + 1];
        const j00 = d1x * m00 + d2x * m10,
          j01 = d1x * m01 + d2x * m11,
          j10 = d1y * m00 + d2y * m10,
          j11 = d1y * m01 + d2y * m11;
        const e = isVirtual[t] ? Math.max(eps, VIRTUAL_EPS) : eps,
          det = j00 * j11 - j01 * j10,
          root = Math.sqrt(e * e + det * det),
          ch = (det + root) / 2;
        const tr = j00 * j00 + j01 * j01 + j10 * j10 + j11 * j11,
          A = (1 - THETA) * tr + THETA * (det * det + 1),
          w = weight[t];
        E += (w * A) / ch;
        if (!grad) continue;
        const dc = (1 + det / root) / 2,
          s1 = (w * (1 - THETA) * 2) / ch,
          s2 = w * ((THETA * 2 * det) / ch - (A / (ch * ch)) * dc);
        // G = ∂E/∂J ; cof(J) = [[j11, -j10], [-j01, j00]].
        const g00 = s1 * j00 + s2 * j11,
          g01 = s1 * j01 - s2 * j10,
          g10 = s1 * j10 - s2 * j01,
          g11 = s1 * j11 + s2 * j00;
        // ∂E/∂D = G·Rinvᵀ.
        const b0 = g00 * m00 + g01 * m01,
          b1 = g10 * m00 + g11 * m01,
          c0 = g00 * m10 + g01 * m11,
          c1 = g10 * m10 + g11 * m11;
        let i = slot[b];
        if (i >= 0) {
          grad[i * 2] += b0;
          grad[i * 2 + 1] += b1;
        }
        i = slot[c];
        if (i >= 0) {
          grad[i * 2] += c0;
          grad[i * 2 + 1] += c1;
        }
        i = slot[a];
        if (i >= 0) {
          grad[i * 2] -= b0 + c0;
          grad[i * 2 + 1] -= b1 + c1;
        }
      }
      return E;
    };
    const x = new Float64Array(free.length * 2);
    free.forEach((v, i) => {
      x[i * 2] = X[v * 2];
      x[i * 2 + 1] = X[v * 2 + 1];
    });
    // Le critère d'arrêt porte sur les triangles réels ; un éventail virtuel d'un trou non étoilé peut rester inversé.
    const minDet = (all = false) => {
      let d = Infinity;
      for (let k = 0; k < active.length; k++) if (all || !isVirtual[active[k]]) d = Math.min(d, detAt(active[k]));
      return d;
    };
    energy(x, 1);
    let dmin = minDet(),
      E = Infinity,
      outerIterations = 0,
      totalIterations = 0;
    let eps = dmin < 0 ? Math.max(1e-6, Math.sqrt(1e-6 + 0.01 * dmin * dmin)) : 1e-6;
    for (; outerIterations < (options.outer ?? 80); outerIterations++) {
      const before = energy(x, eps);
      totalIterations += lbfgs(x, eps, energy, options.inner ?? 200);
      E = energy(x, eps);
      dmin = minDet();
      if (options.trace) log({ outer: outerIterations, eps, E, dmin, lbfgs: totalIterations });
      const sigma = Math.max(1 - E / before, 0.1),
        mu = (1 - sigma) * chi(dmin, eps);
      if (dmin > 0 && Math.abs(before - E) / E < 1e-6) break;
      eps = dmin < mu ? Math.max(1e-12, 2 * Math.sqrt(mu * (mu - dmin))) : 1e-12;
    }
    energy(x, eps);
    for (const v of free) if (v < n0) moved.add(v);
    const after = faults(P0, lookQ(), faces, pnodeOf, orientation).all;
    let inverted = 0;
    for (const t of active) if (isVirtual[t] && detAt(t) <= 0) inverted++;
    const entry = {
      virtualInverted: inverted,
      rings: R,
      faultyBefore: bad.size,
      patch: patch.size,
      free: free.filter(v => v < n0).length,
      outerIterations,
      lbfgsIterations: totalIterations,
      minDet: +dmin.toExponential(2),
      faultyAfter: after.size,
    };
    report.push(entry);
    log(entry);
  }
  // Retour au bit près des sommets presque immobiles, si leurs triangles (virtuels compris) restent directs.
  const signedArea = t => {
    const a = FI[t * 3],
      b = FI[t * 3 + 1],
      c = FI[t * 3 + 2];
    return (
      (X[b * 2] - X[a * 2]) * (X[c * 2 + 1] - X[a * 2 + 1]) - (X[b * 2 + 1] - X[a * 2 + 1]) * (X[c * 2] - X[a * 2])
    );
  };
  const snapLimit = options.snapTexels ?? 0.25,
    candidates = [...moved]
      .map(v => [v, Math.hypot(X[v * 2] - Qs[v][0], X[v * 2 + 1] - Qs[v][1]) * 1024])
      .sort((a, b) => a[1] - b[1]);
  let snapped = 0;
  for (const [v, d] of candidates) {
    if (d > snapLimit) break;
    const keep = [X[v * 2], X[v * 2 + 1]];
    X[v * 2] = Qs[v][0];
    X[v * 2 + 1] = Qs[v][1];
    if (incident[v].every(t => signedArea(t) > 0)) {
      snapped++;
      moved.delete(v);
    } else {
      X[v * 2] = keep[0];
      X[v * 2 + 1] = keep[1];
    }
  }
  // Sommets revenus au bit près : valeur d'origine exacte (Float32 du GLB), pas un aller-retour de signe.
  const result = lookQ();
  for (let v = 0; v < n0; v++) if (!moved.has(v)) result[v] = [Q0[v][0], Q0[v][1]];
  return { Q: result, moved, snapped, report, faults: faults(P0, result, faces, pnodeOf, orientation), global };
}

/** Une itération L-BFGS (m = 8) avec recherche linéaire d'Armijo ; renvoie le nombre de pas. */
function lbfgs(x, eps, energy, maxIterations) {
  const n = x.length,
    m = 8,
    S = [],
    Y = [],
    rho = [],
    g = new Float64Array(n),
    gNew = new Float64Array(n),
    d = new Float64Array(n),
    xNew = new Float64Array(n);
  let E = energy(x, eps, g),
    k = 0;
  for (; k < maxIterations; k++) {
    let gnorm = 0;
    for (let i = 0; i < n; i++) gnorm += g[i] * g[i];
    if (Math.sqrt(gnorm) < 1e-10 * Math.max(1, Math.abs(E))) break;
    // Direction par double boucle.
    for (let i = 0; i < n; i++) d[i] = -g[i];
    const alpha = [];
    for (let j = S.length - 1; j >= 0; j--) {
      let a = 0;
      for (let i = 0; i < n; i++) a += S[j][i] * d[i];
      a *= rho[j];
      alpha[j] = a;
      for (let i = 0; i < n; i++) d[i] -= a * Y[j][i];
    }
    if (S.length) {
      const j = S.length - 1;
      let sy = 0,
        yy = 0;
      for (let i = 0; i < n; i++) {
        sy += S[j][i] * Y[j][i];
        yy += Y[j][i] * Y[j][i];
      }
      const gamma = sy / yy;
      for (let i = 0; i < n; i++) d[i] *= gamma;
    } else {
      const scale = 1e-4 / Math.max(1e-12, Math.sqrt(gnorm));
      for (let i = 0; i < n; i++) d[i] *= scale;
    }
    for (let j = 0; j < S.length; j++) {
      let b = 0;
      for (let i = 0; i < n; i++) b += Y[j][i] * d[i];
      b *= rho[j];
      for (let i = 0; i < n; i++) d[i] += S[j][i] * (alpha[j] - b);
    }
    let slope = 0;
    for (let i = 0; i < n; i++) slope += g[i] * d[i];
    if (slope >= 0) {
      S.length = 0;
      Y.length = 0;
      rho.length = 0;
      for (let i = 0; i < n; i++) d[i] = (-g[i] * 1e-4) / Math.max(1e-12, Math.sqrt(gnorm));
      slope = 0;
      for (let i = 0; i < n; i++) slope += g[i] * d[i];
    }
    let step = 1,
      ENew = Infinity;
    for (let tries = 0; tries < 60; tries++) {
      for (let i = 0; i < n; i++) xNew[i] = x[i] + step * d[i];
      ENew = energy(xNew, eps);
      if (Number.isFinite(ENew) && ENew <= E + 1e-4 * step * slope) break;
      step /= 2;
    }
    if (!(ENew < E)) {
      energy(x, eps);
      break;
    }
    energy(xNew, eps, gNew);
    const s = new Float64Array(n),
      y = new Float64Array(n);
    let sy = 0;
    for (let i = 0; i < n; i++) {
      s[i] = xNew[i] - x[i];
      y[i] = gNew[i] - g[i];
      sy += s[i] * y[i];
    }
    x.set(xNew);
    g.set(gNew);
    const converged = Math.abs(E - ENew) < 1e-13 * Math.max(1, Math.abs(E));
    E = ENew;
    if (sy > 1e-20) {
      S.push(s);
      Y.push(y);
      rho.push(1 / sy);
      if (S.length > m) {
        S.shift();
        Y.shift();
        rho.shift();
      }
    }
    if (converged) break;
  }
  energy(x, eps);
  return k;
}

/** Découpage en oreilles d'une boucle 3D projetée sur son plan moyen ; renvoie des triangles dans le sens de la boucle. */
function projected(P, loop) {
  const n = loop.length,
    c = [0, 1, 2].map(k => loop.reduce((s, v) => s + P[v][k], 0) / n);
  // Normale de Newell : robuste pour un bord non plan.
  const normal = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = P[loop[i]],
      b = P[loop[(i + 1) % n]];
    normal[0] += (a[1] - b[1]) * (a[2] + b[2]);
    normal[1] += (a[2] - b[2]) * (a[0] + b[0]);
    normal[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const len = norm(normal),
    N = normal.map(x => x / len),
    ref = Math.abs(N[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e1 = [N[1] * ref[2] - N[2] * ref[1], N[2] * ref[0] - N[0] * ref[2], N[0] * ref[1] - N[1] * ref[0]],
    l1 = norm(e1);
  e1.forEach((x, i) => {
    e1[i] = x / l1;
  });
  const e2 = [N[1] * e1[2] - N[2] * e1[1], N[2] * e1[0] - N[0] * e1[2], N[0] * e1[1] - N[1] * e1[0]];
  const q = new Map(
    loop.map(v => {
      const d = [P[v][0] - c[0], P[v][1] - c[1], P[v][2] - c[2]];
      return [v, [d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]]];
    }),
  );
  return q;
}
function earClip(loop, q) {
  // Boucle rendue directe dans son plan.
  const n = loop.length;
  let signed = 0;
  for (let i = 0; i < n; i++) {
    const a = q.get(loop[i]),
      b = q.get(loop[(i + 1) % n]);
    signed += a[0] * b[1] - b[0] * a[1];
  }
  if (signed <= 0) throw new Error('Bord de trou non direct dans ce plan.');
  const ring = [...loop],
    out = [];
  const inside = (p, a, b, c) => area2(a, b, p) > 0 && area2(b, c, p) > 0 && area2(c, a, p) > 0;
  let guard = 0;
  while (ring.length > 3 && guard++ < n * n) {
    let best = -1,
      bestScore = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = q.get(ring[(i + ring.length - 1) % ring.length]),
        b = q.get(ring[i]),
        cc = q.get(ring[(i + 1) % ring.length]);
      const s2 = area2(a, b, cc);
      if (s2 <= 0) continue;
      if (
        ring.some(
          v =>
            v !== ring[i] &&
            v !== ring[(i + 1) % ring.length] &&
            v !== ring[(i + ring.length - 1) % ring.length] &&
            inside(q.get(v), a, b, cc),
        )
      )
        continue;
      // Oreille la plus « ronde » d'abord : rapport aire / périmètre².
      const per =
          Math.hypot(b[0] - a[0], b[1] - a[1]) +
          Math.hypot(cc[0] - b[0], cc[1] - b[1]) +
          Math.hypot(a[0] - cc[0], a[1] - cc[1]),
        score = s2 / (per * per);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) throw new Error('Découpage en oreilles impossible : bord de trou non simple dans son plan.');
    out.push([ring[(best + ring.length - 1) % ring.length], ring[best], ring[(best + 1) % ring.length]]);
    ring.splice(best, 1);
  }
  out.push([ring[0], ring[1], ring[2]]);
  return out;
}
