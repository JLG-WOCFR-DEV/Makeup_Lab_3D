import { readPreference, writePreference } from './preference-store';
import * as THREE from 'three/webgpu';
import type { CardStyle } from './avatar-hair';
import { SCALP_RADII } from './hair-scalp-radii';
import { HEAD_CENTRE, scalpGap } from './hair-scalp-geometry';
export { SCALP_RADII };
export { HEAD_CENTRE, headPolar, headRadius, profileSample, scalpGap, SCALP_POLAR } from './hair-scalp-geometry';

/**
 * Base amplitude in metres before face normalization. `firm` damps a tied mass,
 * except meshes whose name contains `free`. `root` picks the anchored end of each
 * card: V-min for the three first qualified assets; for later grooms, whose cards
 * are not all authored in the same direction, the end nearer the head centre, and
 * every vertex lying on the scalp stays still (cards also run along the scalp).
 */
interface StyleMotion {
  amplitude: number;
  root: 'v-min' | 'scalp';
  firm?: number;
  free?: string;
}
const STYLE_MOTION: Record<CardStyle, StyleMotion> = {
  bob: { amplitude: 0.0015, root: 'v-min' },
  waves: { amplitude: 0.0022, root: 'v-min' },
  // Group1 contains the updo's loose fringe strands.
  bun: { amplitude: 0.0013, root: 'v-min', firm: 0.08, free: 'Group1' },
  pixie: { amplitude: 0.001, root: 'scalp' },
  coils: { amplitude: 0.0008, root: 'scalp' },
  // Plaited against the scalp: only the loose ends would move.
  cornrows: { amplitude: 0.0013, root: 'scalp', firm: 0.08 },
  'bob-bangs': { amplitude: 0.0016, root: 'scalp' },
  'bob-curly': { amplitude: 0.0014, root: 'scalp' },
  'side-fringe': { amplitude: 0.0018, root: 'scalp' },
  'long-straight': { amplitude: 0.0023, root: 'scalp' },
  'long-side-waves': { amplitude: 0.0023, root: 'scalp' },
  'long-bangs': { amplitude: 0.0023, root: 'scalp' },
  'long-messy': { amplitude: 0.002, root: 'scalp' },
  'long-afro': { amplitude: 0.001, root: 'scalp' },
  'safehair-portrait': { amplitude: 0.0021, root: 'scalp' },
  'safehair-curls-long': { amplitude: 0.0019, root: 'scalp' },
  'safehair-sleek-long': { amplitude: 0.0022, root: 'scalp' },
  'safehair-waves-side': { amplitude: 0.0018, root: 'scalp' },
  'safehair-shag-layered': { amplitude: 0.0016, root: 'scalp' },
  ponytail: { amplitude: 0.0018, root: 'scalp' },
  'atelier-pixie': { amplitude: 0.0009, root: 'scalp' },
  'atelier-bixie': { amplitude: 0.0013, root: 'scalp' },
  'atelier-textured-crop': { amplitude: 0.0007, root: 'scalp' },
  'atelier-bob': { amplitude: 0.0014, root: 'scalp' },
  'atelier-bob-french': { amplitude: 0.0013, root: 'scalp' },
  'atelier-bob-angled': { amplitude: 0.0014, root: 'scalp' },
  'atelier-bob-italian': { amplitude: 0.0015, root: 'scalp' },
  'atelier-lob': { amplitude: 0.0018, root: 'scalp' },
  'atelier-shag': { amplitude: 0.0018, root: 'scalp' },
  'atelier-wolf-cut': { amplitude: 0.0018, root: 'scalp' },
  'atelier-rachel': { amplitude: 0.0018, root: 'scalp' },
  'atelier-mullet': { amplitude: 0.0018, root: 'scalp' },
  'atelier-afro': { amplitude: 0.001, root: 'scalp' },
  'atelier-long-layers': { amplitude: 0.0021, root: 'scalp' },
  'atelier-butterfly': { amplitude: 0.0021, root: 'scalp' },
  'atelier-hime': { amplitude: 0.0021, root: 'scalp' },
  'atelier-hollywood': { amplitude: 0.0021, root: 'scalp' },
  'atelier-bob-micro': { amplitude: 0.0011, root: 'scalp' },
  'atelier-curly-crop': { amplitude: 0.0009, root: 'scalp' },
  'atelier-ponytail': { amplitude: 0.0022, root: 'scalp' },
  'atelier-low-bun': { amplitude: 0.0013, root: 'scalp', firm: 0.08 },
  'atelier-french-twist': { amplitude: 0.0013, root: 'scalp', firm: 0.08 },
  'updo-braids': { amplitude: 0.0013, root: 'scalp', firm: 0.08, free: 'Group1' },
};
/** Amplitude de flexion d'une coupe, en mètres, pour hair-strands-v1 (une masse attachée bouge d'un seul tenant). */
export function hairMotionAmplitude(style: CardStyle) {
  const { amplitude, firm = 1 } = STYLE_MOTION[style];
  return amplitude * firm * 0.9;
}
const MODES = 4;
const PREFERENCE_KEY = 'makeup-lab-hair-motion-v1';

export function preferredHairMotion(): boolean | undefined {
  const value = readPreference(PREFERENCE_KEY);
  return value === 'on' ? true : value === 'off' ? false : undefined;
}
export function rememberHairMotion(enabled: boolean) {
  writePreference(PREFERENCE_KEY, enabled ? 'on' : 'off');
}

/** Presentation time only: never advances MakeupLook or catches up a hidden tab. */
export class HairMotionClock {
  seconds = 0;
  private previous: number | null = null;
  step(nowMs: number, playing: boolean) {
    const delta = this.previous === null ? 0 : nowMs - this.previous;
    this.previous = nowMs;
    if (playing && delta > 0 && delta < 250) this.seconds += Math.min(delta, 50) / 1000;
    return this.seconds;
  }
  suspend() {
    this.previous = null;
  }
}

export function hairMotionEnabled(preference: boolean | undefined, reducedMotion: boolean) {
  return preference ?? !reducedMotion;
}

export interface HairMotionStats {
  cards: number;
  pinnedVertices: number;
  vertices: number;
  morphBytes: number;
}

/** Four immutable bend shapes. Three applies them on the GPU, in shadow passes
 * and in Mesh.getVertexPosition/raycast, so the brush follows the visible cards.
 * Normalize each connected strip independently: atlas rectangles have many sizes. */
export function prepareHairMotion(mesh: THREE.Mesh, style: CardStyle): HairMotionStats {
  const motion = STYLE_MOTION[style];
  const geometry = mesh.geometry,
    position = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv');
  const count = position.count,
    parents = Int32Array.from({ length: count }, (_, i) => i);
  const find = (vertex: number): number => {
    let root = vertex;
    while (parents[root] !== root) root = parents[root]!;
    while (parents[vertex] !== vertex) {
      const next = parents[vertex]!;
      parents[vertex] = root;
      vertex = next;
    }
    return root;
  };
  const index = geometry.index;
  for (let i = 0, n = index?.count ?? count; i < n; i += 3) {
    const a = find(index ? index.getX(i) : i);
    parents[find(index ? index.getX(i + 1) : i + 1)] = a;
    parents[find(index ? index.getX(i + 2) : i + 2)] = a;
  }
  const cards = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const root = find(i),
      vertices = cards.get(root);
    if (vertices) vertices.push(i);
    else cards.set(root, [i]);
  }
  const offsets = Array.from({ length: MODES }, () => new Float32Array(count * 3));
  const toLocal = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).invert();
  const point = new THREE.Vector3(),
    rootPoint = new THREE.Vector3(),
    tipPoint = new THREE.Vector3(),
    displacement = new THREE.Vector3();
  const wind = new THREE.Vector3(1, 0.12, 0.08).normalize();
  const flutter = new THREE.Vector3(0.15, 0.08, 1).normalize();
  let pinnedVertices = 0;
  for (const [card, vertices] of cards) {
    let minV = Infinity,
      maxV = -Infinity;
    for (const i of vertices) {
      minV = Math.min(minV, uv.getY(i));
      maxV = Math.max(maxV, uv.getY(i));
    }
    rootPoint.set(0, 0, 0);
    tipPoint.set(0, 0, 0);
    let roots = 0,
      tips = 0;
    for (const i of vertices) {
      if (uv.getY(i) <= minV + 1e-5) {
        rootPoint.add(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
        roots++;
      } else if (uv.getY(i) >= maxV - 1e-5) {
        tipPoint.add(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
        tips++;
      }
    }
    rootPoint.divideScalar(Math.max(1, roots));
    tipPoint.divideScalar(Math.max(1, tips));
    const rootAtVMax =
      motion.root === 'scalp' && tips > 0 && tipPoint.distanceTo(HEAD_CENTRE) < rootPoint.distanceTo(HEAD_CENTRE);
    if (rootAtVMax) rootPoint.copy(tipPoint);
    const seed = (Math.imul(card + 1, 2654435761) >>> 0) / 4294967296;
    const phase = rootPoint.x * 6 + rootPoint.z * 9 + (seed - 0.5) * 0.65;
    const tied = motion.firm !== undefined && !(motion.free && mesh.name.includes(motion.free)) ? motion.firm : 1;
    const amplitude = motion.amplitude * tied * (0.8 + 0.2 * seed);
    for (const i of vertices) {
      const fromMin = maxV > minV ? (uv.getY(i) - minV) / (maxV - minV) : 0;
      const length = rootAtVMax ? 1 - fromMin : fromMin;
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const free = THREE.MathUtils.clamp((length - 0.25) / 0.75, 0, 1);
      // Pin the first quarter and crown; progressively release lower lengths.
      const scalp = motion.root === 'scalp' ? THREE.MathUtils.smoothstep(scalpGap(point), 0.003, 0.015) : 1;
      const bend = free * free * (1 - THREE.MathUtils.smoothstep(point.y, 1.68, 1.73)) * scalp;
      if (bend === 0) pinnedVertices++;
      const lag = phase - length * 0.65;
      const coefficients = [Math.cos(lag), Math.sin(lag), 0.22 * Math.cos(lag * 1.7), 0.22 * Math.sin(lag * 1.7)];
      for (let mode = 0; mode < MODES; mode++) {
        displacement
          .copy(mode < 2 ? wind : flutter)
          .multiplyScalar(amplitude * bend * coefficients[mode]!)
          .applyMatrix3(toLocal);
        displacement.toArray(offsets[mode]!, i * 3);
      }
    }
  }
  // Preserve the authored normals; add only the normal change caused by bending.
  const scratch = geometry.clone();
  scratch.computeVertexNormals();
  const restNormals = scratch.getAttribute('normal').array.slice();
  const normals: THREE.BufferAttribute[] = [];
  for (const offset of offsets) {
    const bent = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      bent[i * 3] = position.getX(i) + offset[i * 3]!;
      bent[i * 3 + 1] = position.getY(i) + offset[i * 3 + 1]!;
      bent[i * 3 + 2] = position.getZ(i) + offset[i * 3 + 2]!;
    }
    scratch.setAttribute('position', new THREE.BufferAttribute(bent, 3));
    scratch.computeVertexNormals();
    const values = Float32Array.from(scratch.getAttribute('normal').array, (value, i) => value - restNormals[i]!);
    normals.push(new THREE.BufferAttribute(values, 3));
  }
  scratch.dispose();
  geometry.morphAttributes.position = offsets.map(offset => new THREE.BufferAttribute(offset, 3));
  geometry.morphAttributes.normal = normals;
  geometry.morphTargetsRelative = true;
  mesh.updateMorphTargets();
  // Include simultaneous signed modes, not just the positive individual targets.
  let envelope = 0;
  const bounds = new THREE.Box3();
  for (let i = 0; i < count; i++) {
    let bound = 0;
    for (const offset of offsets) bound += Math.hypot(offset[i * 3]!, offset[i * 3 + 1]!, offset[i * 3 + 2]!);
    envelope = Math.max(envelope, bound);
    bounds.expandByPoint(point.fromBufferAttribute(position, i));
  }
  geometry.boundingBox = bounds.expandByScalar(envelope);
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  return { cards: cards.size, pinnedVertices, vertices: count, morphBytes: count * 3 * 4 * MODES * 2 };
}

export function applyHairMotionWeights(meshes: readonly THREE.Mesh[], weights: ArrayLike<number>): boolean {
  let changed = false;
  for (const mesh of meshes) {
    const influences = mesh.morphTargetInfluences;
    if (!influences) continue;
    for (let i = 0; i < MODES; i++) {
      const raw = weights[i] ?? 0;
      const next = Number.isFinite(raw) ? THREE.MathUtils.clamp(raw, -1, 1) : 0;
      if (influences[i] !== next) {
        influences[i] = next;
        changed = true;
      }
    }
  }
  return changed;
}

export function animateHairMotion(meshes: readonly THREE.Mesh[], seconds: number) {
  const gain = THREE.MathUtils.smoothstep(seconds, 0, 1.2);
  const weights = [
    Math.sin(seconds * 0.92),
    Math.cos(seconds * 0.92),
    Math.sin(seconds * 1.57),
    Math.cos(seconds * 1.57),
  ];
  for (const mesh of meshes) for (let i = 0; i < MODES; i++) mesh.morphTargetInfluences![i] = weights[i]! * gain;
}
