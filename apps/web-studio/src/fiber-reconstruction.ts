import * as THREE from 'three/webgpu';

type Attributes = { position: Float32Array; normal: Float32Array; tangent?: Float32Array };
type Transform = {
  toRoot: THREE.Matrix4;
  toLocal: THREE.Matrix4;
  normalToRoot: THREE.Matrix3;
  normalToLocal: THREE.Matrix3;
};
type Kernel = {
  memory: WebAssembly.Memory;
  allocate(bytes: number): number;
  release(pointer: number, bytes: number): void;
  reconstruct(
    source: number,
    target: number,
    vertices: number,
    tangent: number,
    ids: number,
    spans: number,
    sections: number,
    active: number,
    frames: number,
    matrices: number,
    bounds: number,
  ): void;
};
let kernel: Kernel | null | undefined;
// Une arène de travail partagée, bornée au plus grand maillage traité ; aucun état propre à un avatar.
let arena = 0,
  capacity = 0;
// Octets du noyau (base64), chargés à la demande hors du JS initial. Avant leur arrivée, le repli Three.js
// donne les mêmes bits (attributs et bornes) : seul le diagnostic renvoyé passe de 'js' à 'wasm'.
let source: string | null | undefined;
let loading: Promise<void> | null = null;
export function loadFiberReconstructionKernel() {
  return (loading ??= import('./fiber-reconstruction-kernel.generated').then(
    module => {
      source ??= module.FIBER_RECONSTRUCTION_WASM;
    },
    () => {
      source ??= null;
    },
  ));
}
function instance() {
  if (kernel !== undefined) return kernel;
  if (source === undefined) {
    void loadFiberReconstructionKernel();
    return null;
  }
  try {
    if (source === null) throw new Error('Noyau de reconstruction indisponible.');
    kernel = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(source), c => c.charCodeAt(0))))
      .exports as Kernel;
  } catch {
    kernel = null;
  }
  return kernel;
}
const align = (size: number) => Math.ceil(size / 8) * 8;

/** Transformations des sections déjà résolues. Ne modifie ni leurs centres, ni les collisions. */
export class FiberReconstruction {
  private ids: Uint32Array;
  private spans: Uint32Array;
  private active: Uint8Array;
  private frames: Float64Array;
  private matrices = new Float64Array(50);
  constructor(sections: readonly (readonly number[])[]) {
    // Prépare le noyau dès qu'un maillage de fibres existe, bien avant le premier coiffage.
    void loadFiberReconstructionKernel();
    this.ids = Uint32Array.from(sections.flat());
    this.spans = new Uint32Array(sections.length + 1);
    let cursor = 0;
    sections.forEach((ids, i) => {
      this.spans[i] = cursor;
      cursor += ids.length;
    });
    this.spans[sections.length] = cursor;
    this.active = new Uint8Array(sections.length);
    this.frames = new Float64Array(sections.length * 10);
  }
  begin() {
    this.active.fill(0);
  }
  section(index: number, original: THREE.Vector3, current: THREE.Vector3, q: THREE.Quaternion) {
    this.active[index] = 1;
    const f = this.frames,
      i = index * 10;
    f[i] = original.x;
    f[i + 1] = original.y;
    f[i + 2] = original.z;
    f[i + 3] = current.x;
    f[i + 4] = current.y;
    f[i + 5] = current.z;
    f[i + 6] = q.x;
    f[i + 7] = q.y;
    f[i + 8] = q.z;
    f[i + 9] = q.w;
  }
  apply(
    source: Attributes,
    target: Attributes,
    transform: Transform,
    backend: 'auto' | 'reference' = 'auto',
    geometry?: THREE.BufferGeometry,
  ): 'wasm' | 'js' {
    if (backend === 'auto' && this.accelerate(source, target, transform, geometry)) return 'wasm';
    const point = new THREE.Vector3(),
      normal = new THREE.Vector3(),
      original = new THREE.Vector3(),
      current = new THREE.Vector3(),
      rotation = new THREE.Quaternion();
    for (let j = 0; j < this.active.length; j++) {
      if (!this.active[j]) continue;
      original.fromArray(this.frames, j * 10);
      current.fromArray(this.frames, j * 10 + 3);
      rotation.fromArray(this.frames, j * 10 + 6);
      for (let k = this.spans[j]!; k < this.spans[j + 1]!; k++) {
        const id = this.ids[k]!;
        point
          .fromArray(source.position, id * 3)
          .applyMatrix4(transform.toRoot)
          .sub(original)
          .applyQuaternion(rotation)
          .add(current)
          .applyMatrix4(transform.toLocal)
          .toArray(target.position, id * 3);
        normal
          .fromArray(source.normal, id * 3)
          .applyMatrix3(transform.normalToRoot)
          .applyQuaternion(rotation)
          .applyMatrix3(transform.normalToLocal)
          .normalize()
          .toArray(target.normal, id * 3);
        if (source.tangent && target.tangent) {
          normal
            .fromArray(source.tangent, id * 4)
            .transformDirection(transform.toRoot)
            .applyQuaternion(rotation)
            .transformDirection(transform.toLocal)
            .toArray(target.tangent, id * 4);
          target.tangent[id * 4 + 3] = source.tangent[id * 4 + 3]!;
        }
      }
    }
    if (geometry) {
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
    return 'js';
  }
  private accelerate(source: Attributes, target: Attributes, transform: Transform, geometry?: THREE.BufferGeometry) {
    if (geometry?.morphAttributes.position?.length) return false;
    const wasm = instance();
    if (!wasm) return false;
    const vertices = source.position.length / 3,
      tangent = source.tangent && target.tangent ? 1 : 0,
      floats = vertices * (6 + 4 * tangent);
    const sourceAt = 0,
      targetAt = align(floats * 4),
      idsAt = targetAt + align(floats * 4),
      spansAt = idsAt + align(this.ids.byteLength),
      activeAt = spansAt + align(this.spans.byteLength),
      framesAt = activeAt + align(this.active.byteLength),
      matricesAt = framesAt + this.frames.byteLength,
      boundsAt = matricesAt + this.matrices.byteLength,
      bytes = boundsAt + 80;
    try {
      if (bytes > capacity) {
        const next = wasm.allocate(bytes);
        if (!next) throw new Error('Mémoire de reconstruction indisponible.');
        if (arena) wasm.release(arena, capacity);
        arena = next;
        capacity = bytes;
      }
      const buffer = wasm.memory.buffer,
        input = new Float32Array(buffer, arena + sourceAt, floats),
        output = new Float32Array(buffer, arena + targetAt, floats);
      input.set(source.position);
      input.set(source.normal, vertices * 3);
      if (tangent) input.set(source.tangent!, vertices * 6);
      // Conserver exactement les racines, sections inactives et attributs non transformés.
      output.set(target.position);
      output.set(target.normal, vertices * 3);
      if (tangent) output.set(target.tangent!, vertices * 6);
      new Uint32Array(buffer, arena + idsAt, this.ids.length).set(this.ids);
      new Uint32Array(buffer, arena + spansAt, this.spans.length).set(this.spans);
      new Uint8Array(buffer, arena + activeAt, this.active.length).set(this.active);
      new Float64Array(buffer, arena + framesAt, this.frames.length).set(this.frames);
      this.matrices.set(transform.toRoot.elements);
      this.matrices.set(transform.toLocal.elements, 16);
      this.matrices.set(transform.normalToRoot.elements, 32);
      this.matrices.set(transform.normalToLocal.elements, 41);
      new Float64Array(buffer, arena + matricesAt, 50).set(this.matrices);
      wasm.reconstruct(
        arena + sourceAt,
        arena + targetAt,
        vertices,
        tangent,
        arena + idsAt,
        arena + spansAt,
        this.active.length,
        arena + activeAt,
        arena + framesAt,
        arena + matricesAt,
        arena + boundsAt,
      );
      const result = new Float32Array(wasm.memory.buffer, arena + targetAt, floats);
      target.position.set(result.subarray(0, vertices * 3));
      target.normal.set(result.subarray(vertices * 3, vertices * 6));
      if (tangent) target.tangent!.set(result.subarray(vertices * 6));
      if (geometry) {
        const bounds = new Float64Array(wasm.memory.buffer, arena + boundsAt, 10);
        geometry.boundingBox ??= new THREE.Box3();
        geometry.boundingSphere ??= new THREE.Sphere();
        geometry.boundingBox.min.fromArray(bounds, 0);
        geometry.boundingBox.max.fromArray(bounds, 3);
        geometry.boundingSphere.center.fromArray(bounds, 6);
        geometry.boundingSphere.radius = bounds[9]!;
      }
      return true;
    } catch {
      kernel = null;
      arena = 0;
      capacity = 0;
      return false;
    }
  }
}
