import * as THREE from 'three/webgpu';
import { inOuterSkinDomain } from '../../../packages/domain/src/outer-skin';
import { SURFACE_ISLANDS } from '../../../packages/domain/src/surface-cosmetics';

/** skin-boundary-v1. Geometry-local collar; source UVs, indices and morphs stay immutable. */
export const SKIN_BOUNDARY = {
  /** Transition interne du modèle v1 (7,5 % de la hauteur du visage), gardée pour comparaison. */
  inward: 0.075,
  outward: 0.065,
  foreheadV: 0.73,
  templeU: 0.18,
  chinV: 0.24,
  jawU: 0.34,
} as const;
/**
 * skin-boundary-fade-v2 (7 décembre 2026, à la demande de l'utilisateur) : le teint ne montait pas jusqu'à la racine
 * des cheveux. La transition v1 démarrait 1,3 cm sous le bord du domaine et la peau au-dessus n'avait aucune
 * coordonnée. Au front, le domaine garde sa pleine couvrance et le collier extérieur (6,5 % de la hauteur) affiche la
 * matière du bord le plus proche, atténuée vers l'extérieur. Aux tempes, la transition interne passe à 2 %.
 * Rendu seulement : champs, masque, format et marqueurs de gestes inchangés ; aucun tampon de sommet ajouté.
 */
export const SKIN_BOUNDARY_FADE_V2 = 0.02;
/** Collier rendu du front, en fraction de la hauteur du domaine : portée et part à pleine couvrance. */
export const FOREHEAD_COLLAR_V2 = { reach: 0.2, full: 0.5 } as const;
/** Haut du front : graines du collier rendu (même seuil que la transition v1). */
const foreheadEligible = (uv: THREE.Vector2) => 1 - uv.y > SKIN_BOUNDARY.foreheadV;
interface Vertex {
  p: THREE.Vector3;
  uv?: THREE.Vector2;
  ids: number[];
  neighbours: Set<number>;
}
export interface SkinBoundary {
  coordinates: THREE.BufferAttribute;
  weights: Float32Array;
  /** Collier rendu du front : sommets hors domaine, UV du bord le plus proche (repère lidUV) et poids. */
  foreheadCollar: { ids: Uint32Array; uv: Float32Array; weights: Float32Array };
  source: Float32Array | null;
  sourceAttribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  seeds: number;
  extended: number;
  band: number;
}
export interface NeckSeam {
  coordinates: THREE.BufferAttribute;
  sourceAttribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  ids: Uint32Array;
  original: Float32Array;
  chinTriangles: number;
  lowerNeckTriangles: number;
}
const cache = new WeakMap<THREE.BufferGeometry, SkinBoundary>();
const neckSeamCache = new WeakMap<THREE.BufferGeometry, NeckSeam>();
/** Front et haut des tempes : portent l'atténuation progressive vers la racine des cheveux. */
const fadeEligible = (uv: THREE.Vector2) =>
  1 - uv.y > SKIN_BOUNDARY.foreheadV ||
  ((uv.x < SKIN_BOUNDARY.templeU || uv.x > 1 - SKIN_BOUNDARY.templeU) && 1 - uv.y > 0.35);
/** Tout le pourtour externe du visage (front, tempes, bas des joues, mâchoire et menton), hors ouvertures internes. */
const collarEligible = (uv: THREE.Vector2) =>
  fadeEligible(uv) ||
  1 - uv.y < SKIN_BOUNDARY.chinV ||
  ((uv.x < SKIN_BOUNDARY.jawU || uv.x > 1 - SKIN_BOUNDARY.jawU) && 1 - uv.y <= 0.35);
/** Build once at neutral, before shape edits. Distances follow welded surface edges, never a screen projection. */
export function prepareSkinBoundary(geometry: THREE.BufferGeometry): SkinBoundary {
  const cached = cache.get(geometry);
  if (cached && cached.sourceAttribute === geometry.getAttribute('lidUV')) return cached;
  const p = geometry.getAttribute('position'),
    uv = geometry.getAttribute('lidUV') ?? geometry.getAttribute('uv1'),
    index = geometry.index;
  if (!uv || !index) throw new Error('La finition de bord exige une peau indexée et son mapping.');
  const nodes: Vertex[] = [],
    welded = new Map<string, number>(),
    nodeOf = new Uint32Array(p.count);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(p, i),
      key = [point.x, point.y, point.z].map(v => Math.round(v * 1e7)).join('/');
    let at = welded.get(key);
    if (at === undefined) {
      at = nodes.length;
      welded.set(key, at);
      nodes.push({ p: point, ids: [], neighbours: new Set() });
    }
    const node = nodes[at]!;
    node.ids.push(i);
    nodeOf[i] = at;
    const u = uv.getX(i),
      v = uv.getY(i);
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
      node.uv ??= new THREE.Vector2(u, v);
      lo = Math.min(lo, point.y);
      hi = Math.max(hi, point.y);
    }
  }
  for (let i = 0; i < index.count; i += 3) {
    const ids = [nodeOf[index.getX(i)]!, nodeOf[index.getX(i + 1)]!, nodeOf[index.getX(i + 2)]!];
    for (let a = 0; a < 3; a++)
      for (let b = a + 1; b < 3; b++) {
        nodes[ids[a]!]!.neighbours.add(ids[b]!);
        nodes[ids[b]!]!.neighbours.add(ids[a]!);
      }
  }
  const height = hi - lo,
    band = height * SKIN_BOUNDARY_FADE_V2,
    reach = height * SKIN_BOUNDARY.outward;
  const runDijkstra = (seedPredicate: (uv: THREE.Vector2) => boolean, limit: number) => {
    const distance = new Float64Array(nodes.length).fill(Infinity),
      owner = new Int32Array(nodes.length).fill(-1),
      heap: { id: number; d: number }[] = [];
    const push = (id: number, d: number) => {
      let i = heap.length;
      heap.push({ id, d });
      while (i) {
        const parent = (i - 1) >> 1;
        if (heap[parent]!.d <= d) break;
        heap[i] = heap[parent]!;
        i = parent;
      }
      heap[i] = { id, d };
    };
    const pop = () => {
      const first = heap[0]!,
        last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let j = i * 2 + 1;
          if (j + 1 < heap.length && heap[j + 1]!.d < heap[j]!.d) j++;
          if (heap[j]!.d >= last.d) break;
          heap[i] = heap[j]!;
          i = j;
        }
        heap[i] = last;
      }
      return first;
    };
    let seeds = 0;
    nodes.forEach((node, id) => {
      if (node.uv && seedPredicate(node.uv) && [...node.neighbours].some(n => !nodes[n]!.uv)) {
        distance[id] = 0;
        owner[id] = id;
        push(id, 0);
        seeds++;
      }
    });
    while (heap.length) {
      const { id, d } = pop();
      if (d !== distance[id]) continue;
      for (const other of nodes[id]!.neighbours) {
        const next = d + nodes[id]!.p.distanceTo(nodes[other]!.p);
        if (next < distance[other]! && next <= limit) {
          distance[other] = next;
          owner[other] = owner[id]!;
          push(other, next);
        }
      }
    }
    return { distance, owner, seeds };
  };
  const fade = runDijkstra(fadeEligible, band);
  const collar = runDijkstra(collarEligible, reach);
  const foreheadReach = height * FOREHEAD_COLLAR_V2.reach,
    forehead = runDijkstra(foreheadEligible, foreheadReach),
    native = geometry.getAttribute('uv');
  const { distance, owner, seeds } = collar;
  const gradients = new Map<
    number,
    {
      a: THREE.Vector3;
      b: THREE.Vector3;
      au: number;
      av: number;
      bu: number;
      bv: number;
      aa: number;
      ab: number;
      bb: number;
      det: number;
    }
  >();
  const extrapolate = (id: number): THREE.Vector2 | null => {
    const seed = owner[id]!;
    if (seed < 0) return null;
    const base = nodes[seed]!;
    let fit = gradients.get(seed);
    if (!fit) {
      const candidates = new Set<number>();
      for (const n of base.neighbours) {
        if (nodes[n]!.uv) candidates.add(n);
        for (const m of nodes[n]!.neighbours) if (nodes[m]!.uv) candidates.add(m);
      }
      candidates.delete(seed);
      let best = 0;
      const options = [...candidates];
      for (let i = 0; i < options.length; i++)
        for (let j = i + 1; j < options.length; j++) {
          const na = nodes[options[i]!]!,
            nb = nodes[options[j]!]!,
            a = na.p.clone().sub(base.p),
            b = nb.p.clone().sub(base.p),
            aa = a.lengthSq(),
            ab = a.dot(b),
            bb = b.lengthSq(),
            det = aa * bb - ab * ab;
          if (det > best) {
            best = det;
            fit = {
              a,
              b,
              au: na.uv!.x - base.uv!.x,
              av: na.uv!.y - base.uv!.y,
              bu: nb.uv!.x - base.uv!.x,
              bv: nb.uv!.y - base.uv!.y,
              aa,
              ab,
              bb,
              det,
            };
          }
        }
      if (!fit || fit.det < 1e-18) return null;
      gradients.set(seed, fit);
    }
    const delta = nodes[id]!.p.clone().sub(base.p),
      da = delta.dot(fit.a),
      db = delta.dot(fit.b),
      a = (da * fit.bb - db * fit.ab) / fit.det,
      b = (db * fit.aa - da * fit.ab) / fit.det;
    return new THREE.Vector2(base.uv!.x + a * fit.au + b * fit.bu, base.uv!.y + a * fit.av + b * fit.bv);
  };
  const coords = new Float32Array(p.count * 2),
    weights = new Float32Array(p.count).fill(1),
    collarIds: number[] = [],
    collarUV: number[] = [],
    collarWeights: number[] = [];
  let extended = 0;
  for (let i = 0; i < p.count; i++) {
    const id = nodeOf[i]!,
      node = nodes[id]!,
      original = uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1;
    let mapped = original ? new THREE.Vector2(uv.getX(i), uv.getY(i)) : null;
    if (!mapped && distance[id]! <= reach && node.p.z >= 0) mapped = node.uv ?? extrapolate(id);
    if (mapped && (mapped.x < 0 || mapped.x > 1 || mapped.y < 0 || mapped.y > 1)) mapped = null;
    coords[i * 2] = mapped?.x ?? -2;
    coords[i * 2 + 1] = mapped?.y ?? -2;
    if (!original && mapped) extended++;
    // L'atténuation interne ne s'applique qu'au bord frontal/temporal (cheveux) : jamais sur la mâchoire/menton
    // où le teint se raccorde au cou à pleine couvrance.
    const seed = fade.owner[id]!;
    weights[i] = !original
      ? 0
      : seed >= 0 && foreheadEligible(nodes[seed]!.uv!)
        ? 1
        : THREE.MathUtils.smoothstep(fade.distance[id]!, 0, band);
    const top = forehead.owner[id]!;
    // Jamais dans le domaine de la peau périphérique, qui garde son propre îlot.
    if (
      !original &&
      top >= 0 &&
      forehead.distance[id]! <= foreheadReach &&
      node.p.z >= 0 &&
      !(native && inOuterSkinDomain(native.getX(i), native.getY(i)))
    ) {
      const edge = nodes[top]!.uv!;
      collarIds.push(i);
      collarUV.push(edge.x, edge.y);
      collarWeights.push(
        1 - THREE.MathUtils.smoothstep(forehead.distance[id]!, foreheadReach * FOREHEAD_COLLAR_V2.full, foreheadReach),
      );
    }
  }
  const lid = geometry.getAttribute('lidUV');
  const result = {
    coordinates: new THREE.BufferAttribute(coords, 2),
    weights,
    foreheadCollar: {
      ids: Uint32Array.from(collarIds),
      uv: Float32Array.from(collarUV),
      weights: Float32Array.from(collarWeights),
    },
    source: lid ? Float32Array.from(lid.array) : null,
    sourceAttribute: lid,
    seeds,
    extended,
    band,
  };
  // CPU-only attribute: never referenced by a shader, hence no additional WebGPU vertex buffer.
  geometry.setAttribute('boundaryUV', result.coordinates);
  cache.set(geometry, result);
  return result;
}
const validUVAttr = (uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) =>
  uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1;

/**
 * Raccord continu menton/mâchoire/bas du cou dans l'îlot `neck` existant (lot 41a).
 * Réutilise l'attribut entrelacé `neckUV`/`neckPaintValid` sans tampon WebGPU supplémentaire ni changement d'atlas.
 */
export function prepareNeckSeam(geometry: THREE.BufferGeometry): NeckSeam | null {
  const neck = geometry.getAttribute('neckUV'),
    neckValid = geometry.getAttribute('neckPaintValid'),
    uv0 = geometry.getAttribute('uv'),
    lid = geometry.getAttribute('lidUV') ?? geometry.getAttribute('uv1'),
    index = geometry.index;
  if (!neck || !neckValid || !uv0 || !lid || !index) return null;
  const cached = neckSeamCache.get(geometry);
  if (cached && cached.sourceAttribute === neck) return cached;

  const count = uv0.count;
  const samples: { u0: number; v0: number; nu: number; nv: number }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (neckValid.getX(i) < 1 || !validUVAttr(neck, i)) continue;
    const u0 = uv0.getX(i),
      v0 = uv0.getY(i);
    // Exclure la couture cylindrique arrière (u0 proche de 0 ou 1).
    if (u0 < 0.05 || u0 > 0.95) continue;
    const key = `${Math.round(u0 * 1e5)}/${Math.round(v0 * 1e5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    samples.push({ u0, v0, nu: neck.getX(i), nv: neck.getY(i) });
  }
  if (samples.length < 6) return null;

  // Validité du fragment de visage : xy dans [0, 1] et marqueur z de lidUV (0 = sommet exclu, comme le shader).
  const faceValid = (i: number) => validUVAttr(lid, i) && (lid.itemSize < 4 || lid.getZ(i) > 0.99999);
  const selected = new Set<number>(),
    counted = new Set<number>();
  let chinTriangles = 0,
    lowerNeckTriangles = 0;
  // Deux passes : le second anneau touche des sommets du cou ajoutés par la première.
  const onNeck = (i: number) => (neckValid.getX(i) >= 1 && validUVAttr(neck, i)) || selected.has(i);
  for (let pass = 0; pass < 2; pass++)
    for (let t = 0; t < index.count; t += 3) {
      if (counted.has(t)) continue;
      const ids = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      if (ids.every(faceValid)) continue;
      const validNeck =
        ids.every(i => validUVAttr(neck, i) && neckValid.getX(i) >= 1) &&
        Math.max(...ids.map(i => neck.getX(i))) - Math.min(...ids.map(i => neck.getX(i))) <= 0.07;
      if (validNeck) continue;
      const cu = (uv0.getX(ids[0]!) + uv0.getX(ids[1]!) + uv0.getX(ids[2]!)) / 3,
        cv = (uv0.getY(ids[0]!) + uv0.getY(ids[1]!) + uv0.getY(ids[2]!)) / 3;
      // neck-seam-v2 : un triangle mixte qui touche le visage ou le cou rejoint l'îlot du cou, même dans le domaine
      // de la peau périphérique. Celle-ci, copie de tout l'UV0 réduite au 1/8, y dessinait des marches d'escalier.
      // La seconde passe ne relie que les triangles qui touchent à la fois le visage et le cou déjà prolongé.
      const touchesFace = ids.some(faceValid);
      const seamRing =
        cv <= 1.0 &&
        cu >= 0.14 &&
        cu <= 0.86 &&
        (pass === 0
          ? (cv >= 0.58 && ids.some(onNeck)) || (cv >= 0.62 && touchesFace)
          : cv >= 0.58 && touchesFace && ids.some(onNeck));
      if (pass === 1 && !seamRing) continue;
      if (!seamRing && ids.every(i => inOuterSkinDomain(uv0.getX(i), uv0.getY(i)))) continue;
      const isChinJaw = (cv >= 0.62 && cv <= 0.72 && cu >= 0.25 && cu <= 0.75) || (seamRing && cv < 0.84);
      const isLowerNeck = cv >= 0.84 && cv <= 1.0 && cu >= 0.14 && cu <= 0.86;
      if (!isChinJaw && !isLowerNeck) continue;
      counted.add(t);
      if (isChinJaw) chinTriangles++;
      else lowerNeckTriangles++;
      for (const id of ids) if (neckValid.getX(id) < 1) selected.add(id);
    }

  const { u0: islandU0, v0: islandV0, width: islandW, height: islandH } = SURFACE_ISLANDS.neck;
  const minNu = islandU0 + 0.001,
    maxNu = islandU0 + islandW - 0.001,
    minNv = islandV0 + 0.001,
    maxNv = islandV0 + islandH - 0.001;

  const fitNeckUV = (u0: number, v0: number): [number, number] => {
    const K = 12;
    const best: { d2: number; s: (typeof samples)[number] }[] = [];
    for (const s of samples) {
      const du = s.u0 - u0,
        dv = s.v0 - v0,
        d2 = du * du + dv * dv;
      if (best.length < K || d2 < best[best.length - 1]!.d2) {
        let at = best.length;
        while (at > 0 && best[at - 1]!.d2 > d2) at--;
        best.splice(at, 0, { d2, s });
        if (best.length > K) best.pop();
      }
    }
    let s00 = 0,
      s01 = 0,
      s02 = 0,
      s11 = 0,
      s12 = 0,
      s22 = 0;
    let ru0 = 0,
      ru1 = 0,
      ru2 = 0,
      rv0 = 0,
      rv1 = 0,
      rv2 = 0;
    for (const { d2, s } of best) {
      const w = 1 / (d2 + 1e-6),
        du = s.u0 - u0,
        dv = s.v0 - v0;
      s00 += w;
      s01 += w * du;
      s02 += w * dv;
      s11 += w * du * du;
      s12 += w * du * dv;
      s22 += w * dv * dv;
      ru0 += w * s.nu;
      ru1 += w * du * s.nu;
      ru2 += w * dv * s.nu;
      rv0 += w * s.nv;
      rv1 += w * du * s.nv;
      rv2 += w * dv * s.nv;
    }
    const c00 = s11 * s22 - s12 * s12,
      c01 = -(s01 * s22 - s12 * s02),
      c02 = s01 * s12 - s11 * s02,
      det = s00 * c00 + s01 * c01 + s02 * c02;
    let nu = ru0 / s00,
      nv = rv0 / s00;
    if (Math.abs(det) > 1e-18) {
      const fitU = (c00 * ru0 + c01 * ru1 + c02 * ru2) / det,
        fitV = (c00 * rv0 + c01 * rv1 + c02 * rv2) / det;
      const near = best[0]!.s;
      if (
        Number.isFinite(fitU) &&
        Number.isFinite(fitV) &&
        Math.abs(fitU - near.nu) < 0.04 &&
        Math.abs(fitV - near.nv) < 0.08
      ) {
        nu = fitU;
        nv = fitV;
      }
    }
    return [THREE.MathUtils.clamp(nu, minNu, maxNu), THREE.MathUtils.clamp(nv, minNv, maxNv)];
  };

  const coords = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const ok = neckValid.getX(i) >= 1 && validUVAttr(neck, i);
    coords[i * 2] = ok ? neck.getX(i) : -2;
    coords[i * 2 + 1] = ok ? neck.getY(i) : -2;
  }
  const ids = Uint32Array.from(selected),
    original = new Float32Array(ids.length * 3);
  ids.forEach((id, k) => {
    original[k * 3] = neck.getX(id);
    original[k * 3 + 1] = neck.getY(id);
    original[k * 3 + 2] = neckValid.getX(id);
    const [nu, nv] = fitNeckUV(uv0.getX(id), uv0.getY(id));
    coords[id * 2] = nu;
    coords[id * 2 + 1] = nv;
  });

  const result: NeckSeam = {
    coordinates: new THREE.BufferAttribute(coords, 2),
    sourceAttribute: neck,
    ids,
    original,
    chinTriangles,
    lowerNeckTriangles,
  };
  // Attribut CPU uniquement : aucun tampon de sommet supplémentaire sur le GPU.
  geometry.setAttribute('neckSeamUV', result.coordinates);
  neckSeamCache.set(geometry, result);
  return result;
}

export function setNeckSeam(geometry: THREE.BufferGeometry, enabled: boolean) {
  const seam = prepareNeckSeam(geometry);
  if (!seam || geometry.userData.neckSeam === enabled) return;
  const neck = geometry.getAttribute('neckUV'),
    neckValid = geometry.getAttribute('neckPaintValid');
  if (!neck || !neckValid) return;
  for (let k = 0; k < seam.ids.length; k++) {
    const id = seam.ids[k]!;
    neck.setXY(
      id,
      enabled ? seam.coordinates.getX(id) : seam.original[k * 3]!,
      enabled ? seam.coordinates.getY(id) : seam.original[k * 3 + 1]!,
    );
    neckValid.setX(id, enabled ? 1 : seam.original[k * 3 + 2]!);
  }
  neck.needsUpdate = true;
  neckValid.needsUpdate = true;
  geometry.userData.neckSeam = enabled;
}
export function setBoundaryAccess(geometry: THREE.BufferGeometry, enabled: boolean) {
  if (enabled) {
    prepareSkinBoundary(geometry);
    prepareNeckSeam(geometry);
  }
  geometry.userData.boundaryAccess = enabled;
}
export function setSkinBoundary(geometry: THREE.BufferGeometry, enabled: boolean) {
  if (geometry.userData.skinBoundary === enabled) return;
  const mapping = prepareSkinBoundary(geometry),
    lid = geometry.getAttribute('lidUV');
  if (lid && mapping.source) {
    for (let i = 0; i < lid.count; i++)
      lid.setZ(i, enabled ? mapping.source[i * 4 + 2]! * (1 + mapping.weights[i]!) : mapping.source[i * 4 + 2]!);
    // Collier du front : le sommet devient valide (z = 1 + poids) et lit la matière du bord ; restauré au bit près.
    const { ids, uv, weights } = mapping.foreheadCollar;
    for (let k = 0; k < ids.length; k++) {
      const i = ids[k]!;
      if (enabled) lid.setXYZ(i, uv[k * 2]!, uv[k * 2 + 1]!, 1 + weights[k]!);
      else lid.setXYZ(i, mapping.source[i * 4]!, mapping.source[i * 4 + 1]!, mapping.source[i * 4 + 2]!);
    }
    lid.needsUpdate = true;
  }
  geometry.userData.skinBoundary = enabled;
}
