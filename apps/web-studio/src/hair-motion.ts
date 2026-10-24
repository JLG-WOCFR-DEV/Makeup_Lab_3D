import * as THREE from 'three/webgpu';

export type MovingHairStyle = 'bob' | 'waves' | 'bun';
const AMPLITUDE_METRES = { bob: .0015, waves: .0022, bun: .0013 };
const MODES = 4;
const PREFERENCE_KEY = 'makeup-lab-hair-motion-v1';

export function preferredHairMotion(): boolean | undefined {
  try {
    const value = localStorage.getItem(PREFERENCE_KEY);
    return value === 'on' ? true : value === 'off' ? false : undefined;
  } catch { return undefined; }
}
export function rememberHairMotion(enabled: boolean) {
  try { localStorage.setItem(PREFERENCE_KEY, enabled ? 'on' : 'off'); } catch { /* Session preference still works. */ }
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
  suspend() { this.previous = null; }
}

export function hairMotionEnabled(preference: boolean | undefined, reducedMotion: boolean) {
  return preference ?? !reducedMotion;
}

export interface HairMotionStats { cards: number; pinnedVertices: number; vertices: number; morphBytes: number }

/** Four immutable bend shapes. Three applies them on the GPU, in shadow passes
 * and in Mesh.getVertexPosition/raycast, so the brush follows the visible cards.
 * These three qualified Epic assets use V-min as root, V-max as tip per strip.
 * Normalize each connected strip independently: atlas rectangles have many sizes. */
export function prepareHairMotion(mesh: THREE.Mesh, style: MovingHairStyle): HairMotionStats {
  const geometry = mesh.geometry, position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  const count = position.count, parents = Int32Array.from({ length: count }, (_, i) => i);
  const find = (vertex: number): number => {
    let root = vertex;
    while (parents[root] !== root) root = parents[root]!;
    while (parents[vertex] !== vertex) { const next = parents[vertex]!; parents[vertex] = root; vertex = next; }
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
    const root = find(i), vertices = cards.get(root);
    if (vertices) vertices.push(i); else cards.set(root, [i]);
  }
  const offsets = Array.from({ length: MODES }, () => new Float32Array(count * 3));
  const toLocal = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).invert();
  const point = new THREE.Vector3(), rootPoint = new THREE.Vector3(), displacement = new THREE.Vector3();
  const wind = new THREE.Vector3(1, .12, .08).normalize();
  const flutter = new THREE.Vector3(.15, .08, 1).normalize();
  let pinnedVertices = 0;
  for (const [card, vertices] of cards) {
    let minV = Infinity, maxV = -Infinity;
    for (const i of vertices) { minV = Math.min(minV, uv.getY(i)); maxV = Math.max(maxV, uv.getY(i)); }
    rootPoint.set(0, 0, 0); let roots = 0;
    for (const i of vertices) if (uv.getY(i) <= minV + 1e-5) {
      rootPoint.add(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)); roots++;
    }
    rootPoint.divideScalar(Math.max(1, roots));
    const seed = ((Math.imul(card + 1, 2654435761) >>> 0) / 4294967296);
    const phase = rootPoint.x * 6 + rootPoint.z * 9 + (seed - .5) * .65;
    // The tied mass stays firm; Group1 contains the updo's loose fringe strands.
    const tied = style === 'bun' && !mesh.name.includes('Group1') ? .08 : 1;
    const amplitude = AMPLITUDE_METRES[style] * tied * (.8 + .2 * seed);
    for (const i of vertices) {
      const length = maxV > minV ? (uv.getY(i) - minV) / (maxV - minV) : 0;
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const free = THREE.MathUtils.clamp((length - .25) / .75, 0, 1);
      // Pin the first quarter and crown; progressively release lower lengths.
      const bend = free * free * (1 - THREE.MathUtils.smoothstep(point.y, 1.68, 1.73));
      if (bend === 0) pinnedVertices++;
      const lag = phase - length * .65;
      const coefficients = [Math.cos(lag), Math.sin(lag), .22 * Math.cos(lag * 1.7), .22 * Math.sin(lag * 1.7)];
      for (let mode = 0; mode < MODES; mode++) {
        displacement.copy(mode < 2 ? wind : flutter).multiplyScalar(amplitude * bend * coefficients[mode]!).applyMatrix3(toLocal);
        displacement.toArray(offsets[mode]!, i * 3);
      }
    }
  }
  // Preserve the authored normals; add only the normal change caused by bending.
  const scratch = geometry.clone(); scratch.computeVertexNormals();
  const restNormals = scratch.getAttribute('normal').array.slice();
  const normals: THREE.BufferAttribute[] = [];
  for (const offset of offsets) {
    const bent = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      bent[i * 3] = position.getX(i) + offset[i * 3]!;
      bent[i * 3 + 1] = position.getY(i) + offset[i * 3 + 1]!;
      bent[i * 3 + 2] = position.getZ(i) + offset[i * 3 + 2]!;
    }
    scratch.setAttribute('position', new THREE.BufferAttribute(bent, 3)); scratch.computeVertexNormals();
    const values = Float32Array.from(scratch.getAttribute('normal').array, (value, i) => value - restNormals[i]!);
    normals.push(new THREE.BufferAttribute(values, 3));
  }
  scratch.dispose();
  geometry.morphAttributes.position = offsets.map(offset => new THREE.BufferAttribute(offset, 3));
  geometry.morphAttributes.normal = normals; geometry.morphTargetsRelative = true;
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

export function animateHairMotion(meshes: readonly THREE.Mesh[], seconds: number) {
  const gain = THREE.MathUtils.smoothstep(seconds, 0, 1.2);
  const weights = [Math.sin(seconds * .92), Math.cos(seconds * .92), Math.sin(seconds * 1.57), Math.cos(seconds * 1.57)];
  for (const mesh of meshes) for (let i = 0; i < MODES; i++) mesh.morphTargetInfluences![i] = weights[i]! * gain;
}
