import * as THREE from 'three/webgpu';
import { attribute as geometryAttribute, smoothstep } from 'three/tsl';
import { HAIR_ROOTS } from './hair-color';
import { SCALP_POLAR, headPolar, headRadius, profileSample } from './hair-scalp-geometry';
import { SCALP_RADII } from './hair-scalp-radii';

/** hair-root-v1 : distance au cuir chevelu par sommet et poids de la racine. Description et constantes : hair-color.ts. */
const point = new THREE.Vector3();
/** Longueur de cheveu supposée entre le cuir chevelu et l'extrémité de départ d'une carte, en mètres. */
export function rootOffset(position: THREE.Vector3) {
  const gap = Math.max(0, headRadius(position) - profileSample(SCALP_RADII, position));
  if (headPolar(position) <= SCALP_POLAR) return gap;
  const { near, steep } = HAIR_ROOTS.nape;
  return gap + steep * Math.max(0, gap - near);
}

/** Sens de chaque sommet (1 : la racine est vers V minimal, −1 : vers V maximal), par carte connexe. */
function nearestEnds(v: Float32Array, offsets: (i: number) => number, index: ArrayLike<number>) {
  const parent = Int32Array.from({ length: v.length }, (_, i) => i);
  const find = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = find(index[i]!);
    parent[find(index[i + 1]!)] = a;
    parent[find(index[i + 2]!)] = a;
  }
  const low = new Int32Array(v.length).fill(-1),
    high = new Int32Array(v.length).fill(-1);
  for (let i = 0; i < v.length; i++) {
    const card = find(i);
    if (low[card]! < 0 || v[i]! < v[low[card]!]!) low[card] = i;
    if (high[card]! < 0 || v[i]! > v[high[card]!]!) high[card] = i;
  }
  return Int8Array.from(v, (_, i) => {
    const card = find(i);
    return offsets(low[card]!) <= offsets(high[card]!) ? 1 : -1;
  });
}

/** Distance à la racine de chaque sommet, en mètres. `fragments` : sens des cartes choisi une par une. */
export function hairRootDistances(mesh: THREE.Mesh, fragments = false) {
  const { geometry } = mesh,
    position = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv'),
    count = position.count;
  const index = geometry.index?.array ?? Uint32Array.from({ length: count }, (_, i) => i);
  const points = new Float64Array(count * 3),
    v = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    point
      .fromBufferAttribute(position, i)
      .applyMatrix4(mesh.matrixWorld)
      .toArray(points, i * 3);
    v[i] = uv.getY(i);
  }
  // Un fragment de couche extérieure vient d'une racine couchée sur le crâne : son chemin dépasse son altitude.
  const path = fragments ? HAIR_ROOTS.fragmentPath : 1,
    offset = (i: number) => path * rootOffset(point.fromArray(points, i * 3));
  if (fragments) {
    const sense = nearestEnds(v, offset, index);
    for (let i = 0; i < count; i++) v[i]! *= sense[i]!;
  }
  // Voisins situés plus près de la racine, rangés par sommet : un seul passage dans l'ordre de V suffit ensuite.
  const starts = new Uint32Array(count + 1),
    edges = (visit: (from: number, to: number) => void) => {
      for (let i = 0; i < index.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const a = index[i + k]!,
            b = index[i + ((k + 1) % 3)]!;
          // Deux sommets d'une même rangée n'ont pas d'ordre.
          if (Math.abs(v[a]! - v[b]!) > 1e-4) visit(v[a]! < v[b]! ? a : b, v[a]! < v[b]! ? b : a);
        }
    };
  edges((_, to) => starts[to + 1]!++);
  for (let i = 0; i < count; i++) starts[i + 1]! += starts[i]!;
  const fill = starts.slice(),
    lower = new Uint32Array(starts[count]!);
  edges((from, to) => (lower[fill[to]!++] = from));
  const order = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => v[a]! - v[b]!),
    distances = new Float32Array(count);
  for (const i of order) {
    if (starts[i] === starts[i + 1]) {
      distances[i] = offset(i);
      continue;
    }
    let best = Infinity;
    for (let e = starts[i]!; e < starts[i + 1]!; e++) {
      const from = lower[e]!;
      const step = Math.hypot(
        points[i * 3]! - points[from * 3]!,
        points[i * 3 + 1]! - points[from * 3 + 1]!,
        points[i * 3 + 2]! - points[from * 3 + 2]!,
      );
      best = Math.min(best, distances[from]! + step);
    }
    distances[i] = best;
  }
  return distances;
}

const encode = (metres: number) => Math.round(Math.min(1, Math.max(0, metres / HAIR_ROOTS.range)) * 254) - 127;
export const decodeRootDistance = (value: number) => ((value / 127) * 0.5 + 0.5) * HAIR_ROOTS.range;

/** Après prepareHairLocks, sur la géométrie au repos de MakeupNeutral. */
export function prepareHairRoots(mesh: THREE.Mesh, fragments = false) {
  const lock = mesh.geometry.getAttribute('hairLock').array as Int8Array;
  const distances = hairRootDistances(mesh, fragments);
  distances.forEach((distance, i) => (lock[i * 4 + 3] = encode(distance)));
  return distances;
}

/** Les tubes lisent la distance au point exact de la carte qui les guide (trois sommets pondérés par section). */
export function inheritHairRoots(
  fibres: THREE.BufferGeometry,
  card: THREE.BufferGeometry,
  binding: { indices: Uint32Array; weights: Float32Array },
  sides: number,
) {
  const source = card.getAttribute('hairLock').array as Int8Array,
    target = fibres.getAttribute('hairLock').array as Int8Array;
  for (let i = 0; i < target.length / 4; i++) {
    const at = Math.floor(i / sides) * 3;
    let sum = 0;
    for (let k = 0; k < 3; k++) sum += source[binding.indices[at + k]! * 4 + 3]! * binding.weights[at + k]!;
    target[i * 4 + 3] = Math.min(127, Math.max(-127, Math.round(sum)));
  }
}

type FloatNode = THREE.Node<'float'>;
/** Part de racine d'un fragment, 1 au cuir chevelu et 0 dans les longueurs. `length` et `fade` en mètres. */
export function hairRootWeight(length: FloatNode, fade: FloatNode, strand: FloatNode) {
  const lock = geometryAttribute('hairLock', 'vec4'),
    { offset, range } = HAIR_ROOTS;
  const distance = lock.w.mul(0.5).add(0.5).mul(range),
    limit = length.mul(lock.x.mul(offset.lock).add(strand.mul(offset.strand)).add(1));
  return smoothstep(limit.sub(fade.mul(0.5)), limit.add(fade.mul(0.5)), distance).oneMinus() as FloatNode;
}
