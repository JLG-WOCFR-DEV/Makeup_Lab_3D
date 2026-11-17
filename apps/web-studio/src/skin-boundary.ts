import * as THREE from 'three/webgpu';

/** skin-boundary-v1. Geometry-local collar; source UVs, indices and morphs stay immutable. */
export const SKIN_BOUNDARY = { inward: 0.075, outward: 0.065, foreheadV: 0.73, templeU: 0.18 } as const;
interface Vertex {
  p: THREE.Vector3;
  uv?: THREE.Vector2;
  ids: number[];
  neighbours: Set<number>;
}
export interface SkinBoundary {
  coordinates: THREE.BufferAttribute;
  weights: Float32Array;
  source: Float32Array | null;
  sourceAttribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  seeds: number;
  extended: number;
  band: number;
}
const cache = new WeakMap<THREE.BufferGeometry, SkinBoundary>();
const eligible = (uv: THREE.Vector2) =>
  1 - uv.y > SKIN_BOUNDARY.foreheadV ||
  ((uv.x < SKIN_BOUNDARY.templeU || uv.x > 1 - SKIN_BOUNDARY.templeU) && 1 - uv.y > 0.35);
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
      key = [point.x, point.y, point.z].map((v) => Math.round(v * 1e7)).join('/');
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
    band = height * SKIN_BOUNDARY.inward,
    reach = height * SKIN_BOUNDARY.outward;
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
    if (node.uv && eligible(node.uv) && [...node.neighbours].some((n) => !nodes[n]!.uv)) {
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
      if (next < distance[other]! && next <= Math.max(band, reach)) {
        distance[other] = next;
        owner[other] = owner[id]!;
        push(other, next);
      }
    }
  }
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
    weights = new Float32Array(p.count).fill(1);
  let extended = 0;
  for (let i = 0; i < p.count; i++) {
    const id = nodeOf[i]!,
      node = nodes[id]!,
      original = uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1;
    let mapped = original ? new THREE.Vector2(uv.getX(i), uv.getY(i)) : null;
    if (!mapped && distance[id]! <= reach) mapped = node.uv ?? extrapolate(id);
    if (mapped && (mapped.x < 0 || mapped.x > 1 || mapped.y < 0 || mapped.y > 1)) mapped = null;
    coords[i * 2] = mapped?.x ?? -2;
    coords[i * 2 + 1] = mapped?.y ?? -2;
    if (!original && mapped) extended++;
    weights[i] = original ? THREE.MathUtils.smoothstep(distance[id]!, 0, band) : 0;
  }
  const lid = geometry.getAttribute('lidUV');
  const result = {
    coordinates: new THREE.BufferAttribute(coords, 2),
    weights,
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
export function setBoundaryAccess(geometry: THREE.BufferGeometry, enabled: boolean) {
  if (enabled) prepareSkinBoundary(geometry);
  geometry.userData.boundaryAccess = enabled;
}
export function setSkinBoundary(geometry: THREE.BufferGeometry, enabled: boolean) {
  if (geometry.userData.skinBoundary === enabled) return;
  const mapping = prepareSkinBoundary(geometry),
    lid = geometry.getAttribute('lidUV');
  if (lid && mapping.source) {
    for (let i = 0; i < lid.count; i++)
      lid.setZ(
        i,
        enabled ? mapping.source[i * 4 + 2]! * (1 + mapping.weights[i]!) : mapping.source[i * 4 + 2]!,
      );
    lid.needsUpdate = true;
  }
  geometry.userData.skinBoundary = enabled;
}
