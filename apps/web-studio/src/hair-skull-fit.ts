import { fitFibreBuffers } from './hair-skull-kernel';
import * as THREE from 'three/webgpu';
import { HairPicker } from './hair-picking';
import type { HairCardBinding } from './hair-fibres';

/** Mètres natifs de l'avatar. Les longueurs éloignées du crâne gardent leur volume. */
export const HAIR_SKULL_FIT = {
  model: 'hair-skull-fit-v1',
  columns: 48,
  rows: 24,
  maxPolar: 1.85,
  clearance: 0.001,
  seatRange: 0.006,
  maximumSeat: 0.003,
  maximumPush: 0.01,
  maximumResidual: 0.018,
} as const;
const { columns, rows, maxPolar } = HAIR_SKULL_FIT;
const count = columns * (rows + 1);
const smooth = THREE.MathUtils.smoothstep;
const point = new THREE.Vector3();

/** Cage échantillonnée sur la vraie peau neutre, avant la première édition du visage.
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
    if (difference < 1e-7) return;
    this.offsets = next;
    this.revision++;
  }
  /** Indices et poids bilinéaires, avec couture azimutale périodique. */
  sample(at: THREE.Vector3) {
    const direction = at.clone().sub(this.centre),
      radius = direction.length();
    const polar = Math.acos(THREE.MathUtils.clamp(direction.y / radius, -1, 1));
    const u = (((Math.atan2(direction.x, direction.z) + Math.PI) / (2 * Math.PI)) % 1) * columns;
    const v = Math.min(rows - 1e-8, (polar / maxPolar) * rows),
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
    return {
      ids,
      weights,
      gap: radius - scalp,
      fade: 1 - smooth(polar, 1.6, maxPolar),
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
  inverse: THREE.Matrix3;
  toRoot: THREE.Matrix3;
  scratch: THREE.BufferGeometry;
  geometricNormals: Float32Array;
  rotations: Float32Array;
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
type Strand = { mesh: THREE.Mesh; source: THREE.Mesh; data: { binding: HairCardBinding } };

/** Géométrie au repos immuable ; les fibres héritent de leurs cartes, jamais d'un second ajustement. */
export class HairSkullBinding {
  private cards: Card[];
  private fibres: (Rest & { source: Card; binding: HairCardBinding })[];
  private revision = -1;
  readonly stats = {
    model: HAIR_SKULL_FIT.model,
    vertices: 0,
    following: 0,
    seated: 0,
    pushed: 0,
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
        base = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(matrix);
        const sample = surface.sample(point),
          { gap, fade } = sample;
        ids.set(sample.ids, i * 4);
        // Prolongement du déplacement du crâne : une boucle volumineuse garde son
        // écart au cuir chevelu, sans être aplatie ni laissée immobile au-dessus.
        const follow = fade;
        if (follow > 0.01) this.stats.following++;
        for (let j = 0; j < 4; j++) weights[i * 4 + j] = sample.weights[j]! * follow;
        const pinned = bends.length > 0 && bends.every(b => b.getX(i) === 0 && b.getY(i) === 0 && b.getZ(i) === 0);
        const push = Math.min(HAIR_SKULL_FIT.maximumPush, Math.max(0, HAIR_SKULL_FIT.clearance - gap)) * fade;
        const seat =
          pinned && gap > HAIR_SKULL_FIT.clearance
            ? Math.min(HAIR_SKULL_FIT.maximumSeat, gap - HAIR_SKULL_FIT.clearance) *
              (1 - smooth(gap, 0.003, HAIR_SKULL_FIT.seatRange)) *
              fade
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
        inverse: new THREE.Matrix3().setFromMatrix4(inverse),
        toRoot: new THREE.Matrix3().setFromMatrix4(matrix),
        scratch,
        geometricNormals: new Float32Array(scratch.getAttribute('normal').array),
        rotations: new Float32Array(p.count * 4),
      };
    });
    this.fibres = strands.map(({ mesh, source, data }) => ({
      ...snapshot(mesh),
      source: this.cards.find(s => s.mesh === source)!,
      binding: data.binding,
    }));
  }
  get needsUpdate() {
    return this.revision !== this.surface.revision;
  }
  apply() {
    if (!this.needsUpdate) return false;
    const started = performance.now(),
      delta = new THREE.Vector3(),
      before = new THREE.Vector3(),
      after = new THREE.Vector3(),
      q = new THREE.Quaternion();
    this.stats.maximumOffset = 0;
    for (const s of this.cards) {
      const p = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        this.surface
          .offset(s.ids, s.weights, i, delta)
          .applyMatrix3(s.inverse)
          .add(point.fromArray(s.base, i * 3));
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
      fitFibreBuffers(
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
