import { fitFibreBuffers, resolveSkullExclusion, type FibreSkullGuard } from './hair-skull-kernel';
import * as THREE from 'three/webgpu';
import { HairPicker } from './hair-picking';
import type { HairCardBinding } from './hair-fibres';

/** Mètres natifs de l'avatar. Les longueurs éloignées du crâne gardent leur volume. */
export const HAIR_SKULL_FIT = {
  model: 'hair-skull-fit-v3',
  columns: 48,
  rows: 24,
  maxPolar: 1.85,
  clearance: 0.0012,
  fibreClearance: 0.0006,
  babyClearance: 0.00012,
  seatRange: 0.006,
  maximumSeat: 0.003,
  templeSeatRange: 0.013,
  maximumTempleSeat: 0.008,
  maximumPush: 0.012,
  maximumExclusionPush: 0.014,
  maximumResidual: 0.018,
  earClearance: 0.0018,
  cheekClearance: 0.0012,
  /**
   * v3 (9 décembre 2026) : une carte plane posée à `clearance` d'un crâne courbe passe sous la peau entre ses sommets
   * (flèche L²/8R d'une arête tangentielle de longueur L sur un crâne de rayon R : jusqu'à 1,9 mm sur le carré court).
   * Chaque sommet proche du crâne garde en plus la flèche de ses arêtes, majorée de `chordSafety`, plafonnée à `maximumChord`.
   */
  chordSafety: 1.25,
  maximumChord: 0.003,
} as const;
const { columns, rows, maxPolar } = HAIR_SKULL_FIT;
const count = columns * (rows + 1);
const smooth = THREE.MathUtils.smoothstep;
const point = new THREE.Vector3();

/** Cage échantillonnée sur la vraie peau neutre + enveloppes locales oreilles/pommettes.
 * Chaque nœud reste attaché au même triangle ; aucun raycast pendant les réglages. */
export class HairSkullSurface {
  readonly centre = new THREE.Vector3();
  private neutral: THREE.BufferGeometry;
  private original: Float32Array;
  private skinToRoot: THREE.Matrix4;
  private indices = new Int32Array(count * 3).fill(-1);
  private weights = new Float64Array(count * 3);
  private rest = new Float64Array(count * 3);
  private offsets = new Float64Array(count * 3);
  private radii = new Float64Array(count);
  private exclusionAnchors = new Int32Array(4).fill(-1);
  private exclusionRest = new Float64Array(4 * 3);
  private exclusionLive = new Float64Array(4 * 7);
  exclusionCount = 0;
  private ready = false;
  revision = 0;
  hits = 0;
  constructor(
    root: THREE.Object3D,
    private skin: THREE.Mesh,
  ) {
    root.updateMatrixWorld(true);
    this.skinToRoot = root.matrixWorld.clone().invert().multiply(skin.matrixWorld);
    this.original = new Float32Array(skin.geometry.getAttribute('position').array);
    this.neutral = new THREE.BufferGeometry();
    this.neutral.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(skin.geometry.getAttribute('position').array, 3),
    );
    this.neutral.setIndex(skin.geometry.index!.clone());
    this.neutral.applyMatrix4(this.skinToRoot);
  }
  /** Peau neutre entière, buste compris, dans le repère de l'avatar : lecture seule. */
  get neutralSkin() {
    return this.neutral;
  }
  prepare(centre: THREE.Vector3) {
    if (this.ready) return;
    this.ready = true;
    this.centre.copy(centre);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      mesh = new THREE.Mesh(this.neutral, material);
    mesh.updateMatrixWorld(true);
    const picker = new HairPicker(this.neutral),
      ray = new THREE.Raycaster(centre, new THREE.Vector3(), 0, 0.3);
    const triangle = new THREE.Triangle(),
      bary = new THREE.Vector3(),
      vertex = new THREE.Vector3(),
      p = this.neutral.getAttribute('position');
    for (let y = 0; y <= rows; y++)
      for (let x = 0; x < columns; x++) {
        const polar = Math.max(1e-6, (y / rows) * maxPolar),
          azimuth = (x / columns) * Math.PI * 2 - Math.PI;
        ray.ray.direction.set(
          Math.sin(polar) * Math.sin(azimuth),
          Math.cos(polar),
          Math.sin(polar) * Math.cos(azimuth),
        );
        const hits: THREE.Intersection[] = [];
        picker.raycast(mesh, ray, hits);
        // L'enveloppe extérieure évite les éventuelles faces internes de la bouche.
        const hit = hits.sort((a, b) => b.distance - a.distance)[0];
        if (!hit?.face) continue;
        const i = y * columns + x,
          ids = [hit.face.a, hit.face.b, hit.face.c];
        triangle.setFromAttributeAndIndices(p, ...(ids as [number, number, number]));
        triangle.getBarycoord(hit.point, bary);
        this.indices.set(ids, i * 3);
        bary.toArray(this.weights, i * 3);
        point.set(0, 0, 0);
        for (let j = 0; j < 3; j++)
          point.addScaledVector(
            vertex.fromArray(this.original, ids[j]! * 3).applyMatrix4(this.skinToRoot),
            bary.getComponent(j),
          );
        point.toArray(this.rest, i * 3);
        this.radii[i] = hit.distance;
        this.hits++;
      }
    material.dispose();
    // Le profil se limite au crâne fermé : une liaison partielle serait une couture visible.
    if (this.hits !== count) throw new Error(`Ajustement au crâne incomplet (${this.hits}/${count}).`);
    this.buildAnatomicalEnvelopes(p);
  }
  /** Ellipsoïdes d'exclusion oreilles et pommettes mesurés sur la peau neutre réelle. */
  private buildAnatomicalEnvelopes(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
    const cx = this.centre.x,
      cy = this.centre.y,
      cz = this.centre.z;
    const earMax = [0, 0];
    for (let i = 0; i < p.count; i++) {
      const rx = p.getX(i) - cx,
        ry = p.getY(i) - cy,
        rz = p.getZ(i) - cz;
      if (ry > -0.068 && ry < 0.012 && rz > -0.052 && rz < 0.008 && Math.abs(rx) > 0.068) {
        const s = rx < 0 ? 0 : 1;
        if (Math.abs(rx) > earMax[s]!) earMax[s] = Math.abs(rx);
      }
    }
    const zones = Array.from({ length: 4 }, () => ({
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
      peak: -Infinity,
      anchor: -1,
      n: 0,
    }));
    for (let i = 0; i < p.count; i++) {
      const rx = p.getX(i) - cx,
        ry = p.getY(i) - cy,
        rz = p.getZ(i) - cz;
      const s = rx < 0 ? 0 : 1,
        ax = Math.abs(rx);
      if (earMax[s]! > 0.068 && ax > earMax[s]! * 0.86 && ry > -0.068 && ry < 0.012 && rz > -0.052 && rz < 0.008) {
        const z = zones[s]!;
        z.minX = Math.min(z.minX, rx);
        z.maxX = Math.max(z.maxX, rx);
        z.minY = Math.min(z.minY, ry);
        z.maxY = Math.max(z.maxY, ry);
        z.minZ = Math.min(z.minZ, rz);
        z.maxZ = Math.max(z.maxZ, rz);
        z.n++;
        if (ax > z.peak) {
          z.peak = ax;
          z.anchor = i;
        }
      }
      if (ax > 0.046 && ax < 0.076 && ry > -0.072 && ry < -0.036 && rz > 0.042 && rz < 0.084) {
        const z = zones[s + 2]!;
        z.minX = Math.min(z.minX, rx);
        z.maxX = Math.max(z.maxX, rx);
        z.minY = Math.min(z.minY, ry);
        z.maxY = Math.max(z.maxY, ry);
        z.minZ = Math.min(z.minZ, rz);
        z.maxZ = Math.max(z.maxZ, rz);
        z.n++;
        const score = ax * 0.65 + rz * 0.76;
        if (score > z.peak) {
          z.peak = score;
          z.anchor = i;
        }
      }
    }
    this.exclusionCount = 0;
    const v = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      const z = zones[k]!;
      if (z.n < 8 || z.anchor < 0) continue;
      const side = k % 2 === 0 ? -1 : 1,
        isEar = k < 2;
      const pad = isEar ? HAIR_SKULL_FIT.earClearance : HAIR_SKULL_FIT.cheekClearance;
      // Ancrer le centre à la base de l'oreille / pommette pour pousser uniquement vers l'extérieur.
      const baseX = isEar ? Math.min(Math.abs(z.minX), Math.abs(z.maxX)) - 0.004 : 0;
      const centerX = isEar ? side * baseX : (z.minX + z.maxX) * 0.5 - side * 0.003;
      const centerY = (z.minY + z.maxY) * 0.5;
      const centerZ = isEar ? (z.minZ + z.maxZ) * 0.5 : (z.minZ + z.maxZ) * 0.5 - 0.003;
      const erx = Math.max(0.008, (isEar ? earMax[k]! - baseX : (z.maxX - z.minX) * 0.5 + 0.003) + pad);
      const ery = Math.max(0.01, (z.maxY - z.minY) * 0.5 + pad);
      const erz = Math.max(0.008, (z.maxZ - z.minZ) * 0.5 + (isEar ? 0 : 0.003) + pad);
      const slot = this.exclusionCount++;
      this.exclusionAnchors[slot] = z.anchor;
      v.fromArray(this.original, z.anchor * 3).applyMatrix4(this.skinToRoot);
      this.exclusionRest[slot * 3] = v.x;
      this.exclusionRest[slot * 3 + 1] = v.y;
      this.exclusionRest[slot * 3 + 2] = v.z;
      this.exclusionNeutral.set([cx + centerX, cy + centerY, cz + centerZ], slot * 3);
      this.exclusionLive.set([cx + centerX, cy + centerY, cz + centerZ, erx, ery, erz, side], slot * 7);
    }
  }
  update(headMatrix: THREE.Matrix4) {
    const matrix = headMatrix.clone().invert().multiply(this.skinToRoot),
      p = this.skin.geometry.getAttribute('position');
    const next = new Float64Array(this.offsets.length),
      vertex = new THREE.Vector3();
    let difference = 0;
    for (let i = 0; i < count; i++) {
      point.set(0, 0, 0);
      for (let j = 0; j < 3; j++)
        point.addScaledVector(
          vertex.fromBufferAttribute(p, this.indices[i * 3 + j]!).applyMatrix4(matrix),
          this.weights[i * 3 + j]!,
        );
      point.sub(vertex.fromArray(this.rest, i * 3));
      if (point.lengthSq() < 1e-14) point.set(0, 0, 0);
      if (point.length() > HAIR_SKULL_FIT.maximumResidual) point.setLength(HAIR_SKULL_FIT.maximumResidual);
      point.toArray(next, i * 3);
      for (let j = 0; j < 3; j++)
        difference = Math.max(difference, Math.abs(next[i * 3 + j]! - this.offsets[i * 3 + j]!));
    }
    const nextExclusions = new Float64Array(this.exclusionCount * 3);
    for (let k = 0; k < this.exclusionCount; k++) {
      const anchor = this.exclusionAnchors[k]!;
      point
        .fromBufferAttribute(p, anchor)
        .applyMatrix4(matrix)
        .sub(vertex.fromArray(this.exclusionRest, k * 3));
      if (point.lengthSq() < 1e-14) point.set(0, 0, 0);
      if (point.length() > HAIR_SKULL_FIT.maximumResidual) point.setLength(HAIR_SKULL_FIT.maximumResidual);
      // Recalcul exact depuis le centre neutre + résidu de l'ancre (retour bit-identique au neutre).
      for (let axis = 0; axis < 3; axis++) {
        const value = this.exclusionNeutral[k * 3 + axis]! + point.getComponent(axis);
        difference = Math.max(difference, Math.abs(value - this.exclusionLive[k * 7 + axis]!));
        nextExclusions[k * 3 + axis] = value;
      }
    }
    if (difference < 1e-7) return;
    this.offsets = next;
    for (let k = 0; k < this.exclusionCount; k++)
      for (let axis = 0; axis < 3; axis++) this.exclusionLive[k * 7 + axis] = nextExclusions[k * 3 + axis]!;
    this.revision++;
  }
  private exclusionNeutral = new Float64Array(4 * 3);
  /** Indices et poids bilinéaires, avec couture azimutale périodique et zones anatomiques. */
  sample(at: THREE.Vector3) {
    const direction = at.clone().sub(this.centre),
      radius = direction.length();
    const safeRadius = Math.max(radius, 1e-6);
    const polar = Math.acos(THREE.MathUtils.clamp(direction.y / safeRadius, -1, 1));
    const azimuth = Math.atan2(direction.x, direction.z),
      absAz = Math.abs(azimuth);
    const u = (((azimuth + Math.PI) / (2 * Math.PI)) % 1) * columns;
    const v = Math.min(rows - 1e-8, (Math.min(polar, maxPolar) / maxPolar) * rows),
      x = Math.floor(u),
      y = Math.floor(v),
      dx = u - x,
      dy = v - y;
    const ids = [
      y * columns + x,
      y * columns + ((x + 1) % columns),
      (y + 1) * columns + x,
      (y + 1) * columns + ((x + 1) % columns),
    ];
    const weights = [(1 - dx) * (1 - dy), dx * (1 - dy), (1 - dx) * dy, dx * dy];
    const scalp = ids.reduce((s, id, j) => s + this.radii[id]! * weights[j]!, 0);
    // Zones réelles du crâne : ligne frontale, tempes et nuque.
    const hairline = (1 - smooth(absAz, 0.35, 0.75)) * smooth(polar, 0.65, 0.9) * (1 - smooth(polar, 1.35, 1.58));
    const temple =
      smooth(absAz, 0.42, 0.72) *
      (1 - smooth(absAz, 1.25, 1.52)) *
      smooth(polar, 0.75, 1.02) *
      (1 - smooth(polar, 1.55, 1.82));
    const nape = smooth(absAz, 2.05, 2.35) * smooth(polar, 1.15, 1.4) * (1 - smooth(polar, 1.72, 2.02));
    return {
      ids,
      weights,
      gap: radius - scalp,
      fade: 1 - smooth(polar, 1.6, maxPolar),
      pushFade: 1 - smooth(polar, 1.72, 2.05),
      seatZone: Math.max(hairline * 0.85, temple, nape * 0.7),
      direction: direction.normalize(),
    };
  }
  offset(ids: Uint16Array, weights: Float32Array, index: number, target: THREE.Vector3) {
    target.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const id = ids[index * 4 + k]! * 3,
        w = weights[index * 4 + k]!;
      target.x += this.offsets[id]! * w;
      target.y += this.offsets[id + 1]! * w;
      target.z += this.offsets[id + 2]! * w;
    }
    return target;
  }
  guard(
    toRoot: readonly number[],
    fromRootLinear: readonly number[],
    clearance: number,
    maximumPush: number,
  ): FibreSkullGuard {
    return {
      centre: [this.centre.x, this.centre.y, this.centre.z],
      columns,
      rows,
      maxPolar,
      envelope: this.radii,
      offsets: this.offsets,
      exclusions: this.exclusionLive,
      exclusionCount: this.exclusionCount,
      toRoot,
      fromRootLinear,
      clearance,
      maximumPush,
    };
  }
  dispose() {
    this.neutral.dispose();
  }
}

interface Rest {
  mesh: THREE.Mesh;
  position: Float32Array;
  normal: Float32Array;
  tangent: Float32Array | null;
  outputPosition: Float32Array;
  outputNormal: Float32Array;
  outputTangent: Float32Array | Int16Array | null;
}
interface Card extends Rest {
  ids: Uint16Array;
  weights: Float32Array;
  base: Float32Array;
  proximity: Float32Array;
  outward: Float32Array;
  toRootMatrix: THREE.Matrix4;
  inverse: THREE.Matrix3;
  toRoot: THREE.Matrix3;
  scratch: THREE.BufferGeometry;
  geometricNormals: Float32Array;
  rotations: Float32Array;
  /** Marge de corde propre au sommet (hair-skull-fit-v3), en mètres natifs. */
  chord: Float32Array;
}
/**
 * Flèche des arêtes proches du crâne : seule la part tangentielle d'une arête s'écarte d'une sphère passant par ses
 * extrémités. Une arête loin du crâne (au-delà de la plage d'assise) ne réclame rien.
 */
function chordClearance(
  index: THREE.BufferAttribute | null,
  samples: readonly { at: THREE.Vector3; gap: number; direction: THREE.Vector3 }[],
  centre: THREE.Vector3,
) {
  const chord = new Float32Array(samples.length);
  if (!index) return chord;
  const edge = new THREE.Vector3(),
    normal = new THREE.Vector3();
  const reach = HAIR_SKULL_FIT.templeSeatRange + HAIR_SKULL_FIT.maximumChord;
  const visit = (a: number, b: number) => {
    const A = samples[a]!,
      B = samples[b]!;
    if (Math.min(A.gap, B.gap) > reach) return;
    normal.copy(A.direction).add(B.direction).normalize();
    edge.subVectors(B.at, A.at);
    const tangential = edge.addScaledVector(normal, -edge.dot(normal)).lengthSq();
    const radius = Math.max(0.03, (A.at.distanceTo(centre) - A.gap + B.at.distanceTo(centre) - B.gap) / 2);
    const sag = Math.min(HAIR_SKULL_FIT.maximumChord, (tangential / (8 * radius)) * HAIR_SKULL_FIT.chordSafety);
    if (sag > chord[a]!) chord[a] = sag;
    if (sag > chord[b]!) chord[b] = sag;
  };
  for (let t = 0; t + 2 < index.count; t += 3) {
    const a = index.getX(t),
      b = index.getX(t + 1),
      c = index.getX(t + 2);
    visit(a, b);
    visit(b, c);
    visit(c, a);
  }
  return chord;
}
const snapshot = (mesh: THREE.Mesh): Rest => {
  const read = (name: string) => {
    const a = mesh.geometry.getAttribute(name);
    return Float32Array.from({ length: a.count * a.itemSize }, (_, i) =>
      a.getComponent(Math.floor(i / a.itemSize), i % a.itemSize),
    );
  };
  return {
    mesh,
    position: read('position'),
    normal: read('normal'),
    tangent: mesh.geometry.hasAttribute('tangent') ? read('tangent') : null,
    outputPosition: mesh.geometry.getAttribute('position').array as Float32Array,
    outputNormal: mesh.geometry.getAttribute('normal').array as Float32Array,
    outputTangent: (mesh.geometry.getAttribute('tangent')?.array as Float32Array | Int16Array) ?? null,
  };
};
type Strand = { mesh: THREE.Mesh; source: THREE.Mesh; data: { binding: HairCardBinding }; mode?: string };

/** Géométrie au repos immuable ; cartes et fibres respectent l'enveloppe crâne/oreilles/pommettes. */
export class HairSkullBinding {
  private cards: Card[];
  private fibres: (Rest & {
    source: Card;
    binding: HairCardBinding;
    toRootMatrix: THREE.Matrix4;
    inverse: THREE.Matrix3;
    clearance: number;
  })[];
  private revision = -1;
  readonly stats = {
    model: HAIR_SKULL_FIT.model,
    vertices: 0,
    following: 0,
    seated: 0,
    pushed: 0,
    excluded: 0,
    fibresPushed: 0,
    maximumBase: 0,
    maximumOffset: 0,
    applyMs: 0,
  };
  constructor(
    avatar: THREE.Object3D,
    meshes: readonly THREE.Mesh[],
    strands: readonly Strand[],
    private surface: HairSkullSurface,
  ) {
    const rootInverse = avatar.matrixWorld.clone().invert();
    this.cards = meshes.map(mesh => {
      const rest = snapshot(mesh),
        p = mesh.geometry.getAttribute('position'),
        bends = mesh.geometry.morphAttributes.position ?? [];
      const matrix = rootInverse.clone().multiply(mesh.matrixWorld),
        inverse = matrix.clone().invert(),
        inverseLinear = new THREE.Matrix3().setFromMatrix4(inverse),
        direction = new THREE.Vector3();
      const ids = new Uint16Array(p.count * 4),
        weights = new Float32Array(p.count * 4),
        base = new Float32Array(p.count * 3),
        proximity = new Float32Array(p.count),
        outward = new Float32Array(p.count * 3);
      const samples = Array.from({ length: p.count }, (_, i) => {
        point.fromBufferAttribute(p, i).applyMatrix4(matrix);
        return { at: point.clone(), ...surface.sample(point) };
      });
      const chord = chordClearance(mesh.geometry.index, samples, surface.centre);
      for (let i = 0; i < p.count; i++) {
        const sample = samples[i]!,
          { gap, fade, pushFade, seatZone } = sample,
          clearance = HAIR_SKULL_FIT.clearance + chord[i]!;
        ids.set(sample.ids, i * 4);
        const follow = fade;
        if (follow > 0.01) this.stats.following++;
        for (let j = 0; j < 4; j++) weights[i * 4 + j] = sample.weights[j]! * follow;
        proximity[i] = 1 - smooth(Math.max(0, gap), 0.004, 0.032);
        sample.direction.toArray(outward, i * 3);
        const pinned = bends.length > 0 && bends.every(b => b.getX(i) === 0 && b.getY(i) === 0 && b.getZ(i) === 0);
        const push = Math.min(HAIR_SKULL_FIT.maximumPush, Math.max(0, clearance - gap)) * pushFade;
        const seatRange = THREE.MathUtils.lerp(HAIR_SKULL_FIT.seatRange, HAIR_SKULL_FIT.templeSeatRange, seatZone);
        const maxSeat = THREE.MathUtils.lerp(HAIR_SKULL_FIT.maximumSeat, HAIR_SKULL_FIT.maximumTempleSeat, seatZone);
        const seatStart = THREE.MathUtils.lerp(0.003, seatRange * 0.72, seatZone);
        const seat =
          pinned && gap > clearance && gap < seatRange
            ? Math.min(maxSeat, gap - clearance) * (1 - smooth(gap, seatStart, seatRange)) * fade
            : 0;
        direction
          .copy(sample.direction)
          .multiplyScalar(push - seat)
          .applyMatrix3(inverseLinear);
        direction.toArray(base, i * 3);
        this.stats.vertices++;
        if (seat > 1e-7) this.stats.seated++;
        if (push > 1e-7) this.stats.pushed++;
        this.stats.maximumBase = Math.max(this.stats.maximumBase, push, seat);
      }
      const scratch = new THREE.BufferGeometry();
      scratch.setIndex(mesh.geometry.index);
      scratch.setAttribute('position', p);
      scratch.computeVertexNormals();
      return {
        ...rest,
        ids,
        weights,
        base,
        proximity,
        outward,
        toRootMatrix: matrix,
        inverse: inverseLinear,
        toRoot: new THREE.Matrix3().setFromMatrix4(matrix),
        scratch,
        geometricNormals: new Float32Array(scratch.getAttribute('normal').array),
        rotations: new Float32Array(p.count * 4),
        chord,
      };
    });
    this.fibres = strands.map(({ mesh, source, data, mode }) => {
      const card = this.cards.find(s => s.mesh === source)!;
      return {
        ...snapshot(mesh),
        source: card,
        binding: data.binding,
        toRootMatrix: card.toRootMatrix,
        inverse: card.inverse,
        clearance:
          mode === 'baby' || mesh.name.endsWith('_hair_baby_v1')
            ? HAIR_SKULL_FIT.babyClearance
            : HAIR_SKULL_FIT.fibreClearance,
      };
    });
  }
  get needsUpdate() {
    return this.revision !== this.surface.revision;
  }
  apply() {
    if (!this.needsUpdate) return false;
    const started = performance.now(),
      delta = new THREE.Vector3(),
      dir = new THREE.Vector3(),
      before = new THREE.Vector3(),
      after = new THREE.Vector3(),
      q = new THREE.Quaternion(),
      push: [number, number, number] = [0, 0, 0];
    this.stats.maximumOffset = 0;
    this.stats.excluded = 0;
    this.stats.fibresPushed = 0;
    for (const s of this.cards) {
      const p = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const guard = this.surface.guard(
        s.toRootMatrix.elements,
        s.inverse.elements,
        HAIR_SKULL_FIT.clearance,
        HAIR_SKULL_FIT.maximumExclusionPush,
      );
      const m = s.toRootMatrix.elements,
        inv = s.inverse.elements;
      for (let i = 0; i < p.count; i++) {
        guard.clearance = HAIR_SKULL_FIT.clearance + s.chord[i]!;
        this.surface.offset(s.ids, s.weights, i, delta);
        // Conservation du volume : contraction radiale atténuée loin du crâne, expansion conservée.
        dir.fromArray(s.outward, i * 3);
        const radial = delta.dot(dir);
        if (radial < 0) delta.addScaledVector(dir, radial * (0.35 + 0.65 * s.proximity[i]! - 1));
        delta.applyMatrix3(s.inverse).add(point.fromArray(s.base, i * 3));
        const lx = s.position[i * 3]! + delta.x,
          ly = s.position[i * 3 + 1]! + delta.y,
          lz = s.position[i * 3 + 2]! + delta.z;
        const rx = m[0]! * lx + m[4]! * ly + m[8]! * lz + m[12]!;
        const ry = m[1]! * lx + m[5]! * ly + m[9]! * lz + m[13]!;
        const rz = m[2]! * lx + m[6]! * ly + m[10]! * lz + m[14]!;
        if (resolveSkullExclusion(rx, ry, rz, guard, push)) {
          delta.x += inv[0]! * push[0] + inv[3]! * push[1] + inv[6]! * push[2];
          delta.y += inv[1]! * push[0] + inv[4]! * push[1] + inv[7]! * push[2];
          delta.z += inv[2]! * push[0] + inv[5]! * push[1] + inv[8]! * push[2];
          this.stats.excluded++;
        }
        this.stats.maximumOffset = Math.max(
          this.stats.maximumOffset,
          point.copy(delta).applyMatrix3(s.toRoot).length(),
        );
        s.outputPosition[i * 3] = s.position[i * 3]! + delta.x;
        s.outputPosition[i * 3 + 1] = s.position[i * 3 + 1]! + delta.y;
        s.outputPosition[i * 3 + 2] = s.position[i * 3 + 2]! + delta.z;
      }
      s.scratch.computeVertexNormals();
      const n = s.scratch.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        before.fromArray(s.geometricNormals, i * 3);
        after.fromBufferAttribute(n, i);
        q.identity();
        if (before.lengthSq() > 0.5 && after.lengthSq() > 0.5) q.setFromUnitVectors(before, after);
        q.toArray(s.rotations, i * 4);
        this.rotateFrame(s, i, q);
      }
      this.dirty(s);
    }
    for (const s of this.fibres) {
      const guard = this.surface.guard(
        s.toRootMatrix.elements,
        s.inverse.elements,
        s.clearance,
        HAIR_SKULL_FIT.maximumExclusionPush,
      );
      this.stats.fibresPushed += fitFibreBuffers(
        s.binding,
        s.source.outputPosition,
        s.source.position,
        s.source.rotations,
        s.position,
        s.normal,
        s.tangent,
        s.outputPosition,
        s.outputNormal,
        s.outputTangent,
        guard,
      );
      this.dirty(s);
    }
    this.revision = this.surface.revision;
    this.stats.applyMs = performance.now() - started;
    return true;
  }
  private rotateFrame(s: Rest, i: number, q: THREE.Quaternion) {
    point.fromArray(s.normal, i * 3).applyQuaternion(q);
    s.outputNormal[i * 3] = point.x;
    s.outputNormal[i * 3 + 1] = point.y;
    s.outputNormal[i * 3 + 2] = point.z;
    if (s.tangent && s.outputTangent) {
      point.fromArray(s.tangent, i * 4).applyQuaternion(q);
      if (s.outputTangent instanceof Int16Array) {
        s.outputTangent[i * 4] = Math.round(point.x * 32767);
        s.outputTangent[i * 4 + 1] = Math.round(point.y * 32767);
        s.outputTangent[i * 4 + 2] = Math.round(point.z * 32767);
      } else {
        s.outputTangent[i * 4] = point.x;
        s.outputTangent[i * 4 + 1] = point.y;
        s.outputTangent[i * 4 + 2] = point.z;
      }
    }
  }
  private dirty(s: Rest) {
    for (const name of ['position', 'normal', 'tangent']) {
      const a = s.mesh.geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
      if (a) a.needsUpdate = true;
    }
  }
  dispose() {
    for (const s of this.cards) s.scratch.dispose();
  }
}
