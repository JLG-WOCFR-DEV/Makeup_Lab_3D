import * as THREE from 'three/webgpu';
import { HEAD_CENTRE, scalpGap } from './hair-scalp-geometry';

/** Fibres géométriques guidées par les cartes, hors look et hors projet.
 * Les cartes restent le volume principal ; aucun groom Epic n'est reconstruit.
 * Un tube triangulaire par fibre, racine attachée, pointe effilée, quatre flexions
 * interpolées depuis la carte : rendu, ombres et raycast partagent la géométrie.
 */
export const HAIR_FIBRES = {
  model: 'hair-fibres-v1',
  maxPerStyle: 1200,
  samples: 25,
  sides: 3,
  radiusMetres: [0.00004, 0.00007],
  liftMetres: [0.00035, 0.0018],
  defaultAmount: 1,
} as const;
/** Répartition dans toute la masse ; v1 conserve ses constantes et son parcours exact. */
export const HAIR_FIBRES_V2 = {
  model: 'hair-fibres-v2',
  maxPerStyle: 4800,
  samples: 17,
  sides: 3,
  shadowSamples: 1500,
  radiusMetres: [0.000035, 0.000055],
  liftMetres: [0.00015, 0.0012],
  defaultAmount: 1,
} as const;
export type HairFibreMode = 'full' | 'edges';
export const isHairFibreMode = (value: unknown): value is HairFibreMode => value === 'full' || value === 'edges';
export const fibreAmount = (value?: number) =>
  Number.isFinite(value) ? THREE.MathUtils.clamp(value!, 0, 1) : HAIR_FIBRES.defaultAmount;
const random = (seed: number) => (Math.imul(seed ^ (seed >>> 16), 2654435761) >>> 0) / 4294967296;
export interface Sample {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  bends: THREE.Vector3[];
  cardIndices: number[];
  cardWeights: number[];
}
export interface Strip {
  triangles: number[][];
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
  id: number;
}
export interface HairCardBinding {
  indices: Uint32Array;
  weights: Float32Array;
}
export interface FibreGeometry {
  geometry: THREE.BufferGeometry;
  count: number;
  hairline: number;
  trianglesPerFibre: number;
  samples: number;
  interior: number;
  binding: HairCardBinding;
}

/** Boîtes par fibre, incluant toutes les flexions signées. Évite de tester 170 000 triangles à chaque déplacement du pinceau. */
export function fibreBounds(geometry: THREE.BufferGeometry, count: number, samples: number = HAIR_FIBRES.samples) {
  const position = geometry.getAttribute('position'),
    morphs = geometry.morphAttributes.position ?? [],
    point = new THREE.Vector3();
  const stride = samples * HAIR_FIBRES.sides;
  return Array.from({ length: count }, (_, strand) => {
    const box = new THREE.Box3();
    let envelope = 0;
    for (let i = strand * stride; i < (strand + 1) * stride; i++) {
      box.expandByPoint(point.fromBufferAttribute(position, i));
      let displacement = 0;
      for (const morph of morphs) displacement += Math.hypot(morph.getX(i), morph.getY(i), morph.getZ(i));
      envelope = Math.max(envelope, displacement);
    }
    return box.expandByScalar(envelope);
  });
}

/** Connexité géométrique : deux cartes partageant le même rectangle d'atlas ne sont jamais fusionnées. */
export function strips(geometry: THREE.BufferGeometry): Strip[] {
  const uv = geometry.getAttribute('uv'),
    index = geometry.index,
    parents = Int32Array.from({ length: uv.count }, (_, i) => i);
  const find = (n: number): number => {
    while (parents[n] !== n) {
      parents[n] = parents[parents[n]!]!;
      n = parents[n]!;
    }
    return n;
  };
  const triangles: number[][] = [];
  for (let i = 0; i < (index?.count ?? uv.count); i += 3) {
    const t = [0, 1, 2].map(j => (index ? index.getX(i + j) : i + j));
    triangles.push(t);
    parents[find(t[1]!)] = find(t[0]!);
    parents[find(t[2]!)] = find(t[0]!);
  }
  const result = new Map<number, Strip>();
  for (const t of triangles) {
    const id = find(t[0]!);
    let strip = result.get(id);
    if (!strip) {
      strip = { id, triangles: [], minU: Infinity, maxU: -Infinity, minV: Infinity, maxV: -Infinity };
      result.set(id, strip);
    }
    strip.triangles.push(t);
    for (const i of t) {
      strip.minU = Math.min(strip.minU, uv.getX(i));
      strip.maxU = Math.max(strip.maxU, uv.getX(i));
      strip.minV = Math.min(strip.minV, uv.getY(i));
      strip.maxV = Math.max(strip.maxV, uv.getY(i));
    }
  }
  return [...result.values()];
}

/** Coupe une carte en UV et interpole position, normale et flexions dans le même triangle. */
export function sample(mesh: THREE.Mesh, strip: Strip, u: number, v: number): Sample | null {
  const g = mesh.geometry,
    uv = g.getAttribute('uv');
  for (const t of strip.triangles) {
    const [a, b, c] = t as [number, number, number];
    const ax = uv.getX(a),
      ay = uv.getY(a),
      bx = uv.getX(b),
      by = uv.getY(b),
      cx = uv.getX(c),
      cy = uv.getY(c);
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-12) continue;
    const x = ((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / det;
    const y = ((cy - ay) * (u - cx) + (ax - cx) * (v - cy)) / det,
      z = 1 - x - y;
    if (Math.min(x, y, z) < -1e-5) continue;
    const interpolate = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
      new THREE.Vector3()
        .fromBufferAttribute(attribute, a)
        .multiplyScalar(x)
        .addScaledVector(new THREE.Vector3().fromBufferAttribute(attribute, b), y)
        .addScaledVector(new THREE.Vector3().fromBufferAttribute(attribute, c), z);
    return {
      point: interpolate(g.getAttribute('position')),
      normal: interpolate(g.getAttribute('normal')).normalize(),
      bends: (g.morphAttributes.position ?? []).map(interpolate),
      cardIndices: [a, b, c],
      cardWeights: [x, y, z],
    };
  }
  return null;
}

/** À appeler après prepareHairMotion, avant face-hair-fit. Ne modifie jamais la carte source. */
export function buildHairFibres(mesh: THREE.Mesh, budget: number, full = false): FibreGeometry {
  const model = full ? HAIR_FIBRES_V2 : HAIR_FIBRES;
  const { samples, sides } = model,
    candidates: {
      strip: Strip;
      u: number;
      reversed: boolean;
      hairline: boolean;
      interior: boolean;
      seed: number;
      length: number;
      priority: number;
      order: number;
    }[] = [];
  const scale = mesh.matrixWorld.getMaxScaleOnAxis(),
    inverse = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).invert();
  for (const strip of strips(mesh.geometry)) {
    if (strip.maxV - strip.minV < 1e-5 || strip.maxU - strip.minU < 1e-5) continue;
    for (let side = 0; side < (full ? 10 : 2); side++) {
      const seed = random(strip.id * 7 + side * 3571 + 17);
      const fraction =
        side < 2 ? (side ? 0.88 + seed * 0.08 : 0.04 + seed * 0.08) : 0.14 + ((side - 2 + seed * 0.7) / 8) * 0.72;
      const u = THREE.MathUtils.lerp(strip.minU, strip.maxU, fraction);
      const a = sample(mesh, strip, u, strip.minV + (strip.maxV - strip.minV) * 0.001);
      const b = sample(mesh, strip, u, strip.maxV - (strip.maxV - strip.minV) * 0.001);
      if (!a || !b) continue;
      const aw = a.point.clone().applyMatrix4(mesh.matrixWorld),
        bw = b.point.clone().applyMatrix4(mesh.matrixWorld);
      const aBend = a.bends.reduce((sum, bend) => sum + bend.lengthSq(), 0),
        bBend = b.bends.reduce((sum, bend) => sum + bend.lengthSq(), 0);
      // Les trois premiers assets ont un ancrage historique V-min : suivre aussi cet ancrage.
      const reversed =
        Math.abs(aBend - bBend) > 1e-12
          ? bBend < aBend
          : bw.distanceToSquared(HEAD_CENTRE) < aw.distanceToSquared(HEAD_CENTRE);
      const root = reversed ? bw : aw;
      const length = aw.distanceTo(bw);
      if (length < 0.008 || length > 0.65) continue;
      // Front et tempes : petits cheveux. Les autres candidats prolongent les bords des mèches.
      const hairline =
        side < 2 &&
        root.y > 1.64 &&
        root.z > 0.025 &&
        scalpGap(root) < 0.012 &&
        (root.z > 0.075 || Math.abs(root.x) > 0.055);
      candidates.push({
        strip,
        u,
        reversed,
        hairline,
        interior: side >= 2,
        seed,
        length,
        priority: full ? random(strip.id * 101 + side * 2731 + 29) : seed + (hairline ? 0.55 : 0),
        order: random(strip.id * 149 + side * 9127 + 73),
      });
    }
  }
  candidates.sort((a, b) => b.priority - a.priority);
  // Entrelacer les deux populations : baisser la quantité conserve aussi les mèches isolées.
  const selected = candidates
    .slice(0, Math.max(0, Math.floor(budget)))
    .sort((a, b) => (full ? a.order - b.order : a.seed - b.seed));
  const positions: number[] = [],
    normals: number[] = [],
    tangents: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const cardIndices: number[] = [],
    cardWeights: number[] = [];
  const bends = (mesh.geometry.morphAttributes.position ?? []).map(() => [] as number[]);
  let count = 0,
    hairline = 0,
    interior = 0;
  for (const candidate of selected) {
    const { strip, u, reversed, seed, length } = candidate;
    const extent = candidate.hairline ? Math.min(0.8, (0.014 + seed * 0.024) / length) : 0.72 + seed * 0.27;
    const path: Sample[] = [];
    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1),
        along = 0.001 + t * extent * 0.998;
      const at = sample(mesh, strip, u, THREE.MathUtils.lerp(strip.minV, strip.maxV, reversed ? 1 - along : along));
      if (!at) break;
      const world = at.point.clone().applyMatrix4(mesh.matrixWorld),
        outward = world.sub(HEAD_CENTRE).normalize();
      // Décollement lisse, nul à la racine. Aucun bruit de position par sommet.
      const lift =
        THREE.MathUtils.lerp(model.liftMetres[0], model.liftMetres[1], seed) *
        Math.sin(t * Math.PI * 0.8) *
        (candidate.hairline ? 0.45 : 1);
      at.point.add(outward.multiplyScalar(lift).applyMatrix3(inverse));
      path.push(at);
    }
    if (path.length !== samples) continue;
    let invalid = false;
    for (let i = 1; i < samples; i++) if (path[i]!.point.distanceTo(path[i - 1]!.point) * scale > 0.035) invalid = true;
    if (invalid) continue; // UV discontinus ou carte pliée : pas de segment traversant la tête.
    const base = positions.length / 3;
    for (let i = 0; i < samples; i++) {
      const at = path[i]!,
        t = i / (samples - 1);
      const axis = path[Math.min(i + 1, samples - 1)]!.point.clone()
        .sub(path[Math.max(0, i - 1)]!.point)
        .normalize();
      const cross = at.normal.clone().addScaledVector(axis, -at.normal.dot(axis)).normalize(),
        side = axis.clone().cross(cross).normalize();
      const taper =
        (0.45 + 0.55 * THREE.MathUtils.smoothstep(t, 0, 0.12)) * (1 - 0.96 * THREE.MathUtils.smoothstep(t, 0.55, 1));
      const radius = (THREE.MathUtils.lerp(model.radiusMetres[0], model.radiusMetres[1], seed) * taper) / scale;
      cardIndices.push(...at.cardIndices);
      cardWeights.push(...at.cardWeights);
      for (let j = 0; j < sides; j++) {
        const angle = (j / sides) * Math.PI * 2,
          normal = cross.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
        positions.push(...at.point.clone().addScaledVector(normal, radius).toArray());
        normals.push(...normal.toArray());
        tangents.push(axis.x, axis.y, axis.z, 1);
        uvs.push(t, seed);
        at.bends.forEach((bend, mode) => bends[mode]!.push(...bend.toArray()));
        if (i < samples - 1) {
          const a = base + i * sides + j,
            b = base + i * sides + ((j + 1) % sides);
          indices.push(a, b, a + sides, b, b + sides, a + sides);
        }
      }
    }
    count++;
    if (candidate.hairline) hairline++;
    if (candidate.interior) interior++;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('tangent', new THREE.Float32BufferAttribute(tangents, 4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute(
    'hairStrand',
    new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3).fill(1), 1),
  );
  geometry.setIndex(indices);
  if (full) {
    // Directions et paramètres normalisés : mêmes usages TSL, moitié moins d'octets par composante.
    geometry.setAttribute(
      'tangent',
      new THREE.Int16BufferAttribute(
        Int16Array.from(tangents, x => Math.round(THREE.MathUtils.clamp(x, -1, 1) * 32767)),
        4,
        true,
      ),
    );
    geometry.setAttribute(
      'uv',
      new THREE.Uint16BufferAttribute(
        Uint16Array.from(uvs, x => Math.round(x * 65535)),
        2,
        true,
      ),
    );
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = bends.map(values => new THREE.Float32BufferAttribute(values, 3));
  // Three additionne les bornes des morphs : un attribut vide donnerait Infinity + -Infinity.
  if (count) geometry.computeBoundingBox();
  else geometry.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
  let envelope = 0;
  for (let i = 0; i < positions.length; i += 3)
    envelope = Math.max(
      envelope,
      bends.reduce((sum, values) => sum + Math.hypot(values[i]!, values[i + 1]!, values[i + 2]!), 0),
    );
  geometry.boundingBox!.expandByScalar(envelope);
  geometry.boundingSphere = geometry.boundingBox!.getBoundingSphere(new THREE.Sphere());
  // Une correspondance par section (trois sommets), en mémoire CPU uniquement.
  return {
    geometry,
    count,
    hairline,
    interior,
    samples,
    trianglesPerFibre: (samples - 1) * sides * 2,
    binding: { indices: new Uint32Array(cardIndices), weights: new Float32Array(cardWeights) },
  };
}
