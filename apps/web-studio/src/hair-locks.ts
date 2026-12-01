import * as THREE from 'three/webgpu';
import { attribute as geometryAttribute, float, sin, smoothstep } from 'three/tsl';

/**
 * hair-locks-v1 (part of hair-shading-v11) : variation of the hair by lock, display only.
 * v10 lights every card with the same fibre, so the highlight runs as a continuous ribbon over the head. Real hair
 * breaks it: locks are tilted, unevenly pigmented and worn at their tips. Each connected card is one lock; neighbouring
 * cards share slow fields, so that the tone drifts over whole areas instead of switching card by card. The values are
 * computed once per vertex, on the rest geometry: they cannot swim during the motion, and nothing is noise per pixel.
 * Not measured: amplitudes are versioned visual choices. Tilts are in sin θ units, the unit of the fibre lobes.
 */
export const HAIR_LOCKS = {
  model: 'hair-locks-v1',
  /** Size of the slow fields, in metres of the neutral head. */
  fieldSize: { tone: 0.05, hue: 0.08 },
  /** Melanin of both pigments, by lock and by area; pheomelanin alone for warm and cool areas. */
  melanin: { lock: 0.14, area: 0.2, hue: 0.4, least: 0.4 },
  /** Tips are less pigmented and rougher, over the last part of the strand (Tangent A). */
  tips: { from: 0.5, lighten: 0.12, roughen: 0.25 },
  /** Tilt of the fibre out of its card: by lock, by area, in `waves` undulations along the strand, by strand. */
  tilt: { lock: 0.05, area: 0.035, wave: 0.035, waves: 5, strand: 0.025 },
  /** Lobe width and cuticle tilt by lock, as fractions. */
  roughness: 0.22,
  shift: 0.6,
} as const;

const unit = (x: number) => {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const lattice = (x: number, y: number, z: number, salt: number) =>
  unit(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ salt);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Value noise, about ±1 once stretched to the range it really covers. */
export function lockField(x: number, y: number, z: number, salt: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z),
    fx = smooth(x - ix),
    fy = smooth(y - iy),
    fz = smooth(z - iz);
  const edge = (j: number, k: number) =>
    THREE.MathUtils.lerp(lattice(ix, iy + j, iz + k, salt), lattice(ix + 1, iy + j, iz + k, salt), fx);
  const plane = (k: number) => THREE.MathUtils.lerp(edge(0, k), edge(1, k), fy);
  return THREE.MathUtils.clamp((THREE.MathUtils.lerp(plane(0), plane(1), fz) * 2 - 1) * 1.6, -1, 1);
}

/** One value per connected card: lock (from `hairCoverageSeed`), tone and hue fields read at its centre. After prepareHairCoverage. */
export function prepareHairLocks(mesh: THREE.Mesh) {
  const geometry = mesh.geometry;
  if (geometry.hasAttribute('hairLock')) return;
  const position = geometry.getAttribute('position'),
    seeds = geometry.getAttribute('hairCoverageSeed'),
    point = new THREE.Vector3();
  const centres = new Map<number, { sum: THREE.Vector3; count: number }>();
  for (let i = 0; i < position.count; i++) {
    const seed = seeds.getX(i);
    let centre = centres.get(seed);
    if (!centre) centres.set(seed, (centre = { sum: new THREE.Vector3(), count: 0 }));
    centre.sum.add(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    centre.count++;
  }
  const values = new Int8Array(position.count * 4),
    { tone, hue } = HAIR_LOCKS.fieldSize;
  const packed = new Map<number, [number, number, number]>();
  for (const [seed, { sum, count }] of centres) {
    const { x, y, z } = sum.divideScalar(count);
    packed.set(seed, [
      seed * 2 - 1,
      lockField(x / tone, y / tone, z / tone, 0x51ed),
      lockField(x / hue, y / hue, z / hue, 0x27b3),
    ]);
  }
  for (let i = 0; i < position.count; i++) {
    const [lock, area, warm] = packed.get(seeds.getX(i))!;
    values[i * 4] = Math.round(lock * 127);
    values[i * 4 + 1] = Math.round(area * 127);
    values[i * 4 + 2] = Math.round(warm * 127);
  }
  geometry.setAttribute('hairLock', new THREE.Int8BufferAttribute(values, 4, true));
}

/** Tubes inherit the lock of the card that guides them, read per section from the CPU binding of hair-fibres. */
export function inheritHairLocks(
  fibres: THREE.BufferGeometry,
  card: THREE.BufferGeometry,
  cardVertices: Uint32Array,
  sides: number,
) {
  const source = card.getAttribute('hairLock').array as Int8Array,
    count = fibres.getAttribute('position').count,
    values = new Int8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const from = cardVertices[Math.floor(i / sides) * 3]! * 4;
    values[i * 4] = source[from]!;
    values[i * 4 + 1] = source[from + 1]!;
    values[i * 4 + 2] = source[from + 2]!;
  }
  fibres.setAttribute('hairLock', new THREE.Int8BufferAttribute(values, 4, true));
}

type FloatNode = THREE.Node<'float'>;
/** Factors of one fragment; `amount` is 0 for hair-shading-v10, which they leave unchanged. */
export function hairLockFactors(amount: FloatNode, along: FloatNode, strand: FloatNode) {
  const { melanin, tips, tilt, roughness, shift } = HAIR_LOCKS,
    lock = geometryAttribute('hairLock', 'vec4');
  const tip = smoothstep(tips.from, 1, along);
  const pigment = lock.x
    .mul(melanin.lock)
    .add(lock.y.mul(melanin.area))
    .sub(tip.mul(tips.lighten))
    .mul(amount)
    .add(1)
    .max(melanin.least);
  const wave = sin(along.mul(tilt.waves * Math.PI * 2).add(lock.x.mul(25.1)));
  return {
    eumelanin: pigment as FloatNode,
    pheomelanin: pigment.mul(lock.z.mul(melanin.hue).mul(amount).add(1)) as FloatNode,
    tilt: lock.x
      .mul(tilt.lock)
      .add(lock.y.mul(tilt.area))
      .add(wave.mul(tilt.wave))
      .add(strand.mul(tilt.strand))
      .mul(amount) as FloatNode,
    width: lock.x.mul(roughness).add(tip.mul(tips.roughen)).mul(amount).add(1) as FloatNode,
    shift: lock.x.mul(shift).mul(amount).add(1) as FloatNode,
  };
}
export const noHairLocks = () => ({
  eumelanin: float(1),
  pheomelanin: float(1),
  tilt: float(0),
  width: float(1),
  shift: float(1),
});
