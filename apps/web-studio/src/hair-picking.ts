import * as THREE from 'three/webgpu';

interface Chunk {
  start: number;
  count: number;
  box: THREE.Box3;
}
interface Branch {
  box: THREE.Box3;
  children?: [Branch, Branch];
  chunks?: Chunk[];
}
type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const versionOf = (attribute: Attribute) => ('data' in attribute ? attribute.data.version : attribute.version);
// Les raycasts sont séquentiels. Un scratch partagé est borné par le plus grand
// maillage rencontré, au lieu de multiplier la mémoire par les coupes en LRU.
const scratch = { vertices: new Float64Array(0), stamps: new Uint32Array(0), stamp: 0 };
/** Hiérarchie de petites plages de triangles ; aucun index réordonné, aucun raycast approché. */
export class HairPicker {
  private tree!: Branch;
  private ray = new THREE.Ray();
  private inverse = new THREE.Matrix4();
  private direction = new THREE.Vector3();
  private near = 0;
  private far = Infinity;
  private attributes: Attribute[] = [];
  private versions: number[] = [];
  private ceiling = 1;
  private margin = 0;
  constructor(
    private geometry: THREE.BufferGeometry,
    ceiling = 1,
  ) {
    this.ceiling = ceiling;
    this.rebuild();
  }
  /** À rappeler après face-hair-fit. Les bornes comprennent toutes les flexions signées. */
  rebuild(margin = 0) {
    const g = this.geometry,
      p = g.getAttribute('position'),
      index = g.index,
      morphs = g.morphAttributes.position ?? [];
    this.margin = margin;
    this.attributes = [p, ...morphs, ...(index ? [index] : [])];
    this.versions = this.attributes.map(versionOf);
    const chunks: Chunk[] = [],
      point = new THREE.Vector3(),
      lo = new THREE.Vector3(),
      hi = new THREE.Vector3();
    const total = index?.count ?? p.count;
    for (let start = 0; start < total; start += 288) {
      const count = Math.min(288, total - start),
        box = new THREE.Box3();
      for (let j = start; j < start + count; j++) {
        const i = index ? index.getX(j) : j;
        point.fromBufferAttribute(p, i);
        let dx = 0,
          dy = 0,
          dz = 0;
        for (const morph of morphs) {
          dx += Math.abs(morph.getX(i) - (g.morphTargetsRelative ? 0 : point.x)) * this.ceiling;
          dy += Math.abs(morph.getY(i) - (g.morphTargetsRelative ? 0 : point.y)) * this.ceiling;
          dz += Math.abs(morph.getZ(i) - (g.morphTargetsRelative ? 0 : point.z)) * this.ceiling;
        }
        box.expandByPoint(lo.set(point.x - dx, point.y - dy, point.z - dz));
        box.expandByPoint(hi.set(point.x + dx, point.y + dy, point.z + dz));
      }
      // Marge aux bords pour l'arithmétique Float32 des morphs et des imports.
      chunks.push({ start, count, box: box.expandByScalar(1e-7 + margin) });
    }
    const split = (items: Chunk[]): Branch => {
      const box = new THREE.Box3();
      items.forEach(item => box.union(item.box));
      if (items.length <= 8) return { box, chunks: items };
      const size = box.getSize(new THREE.Vector3()),
        axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
      items.sort((a, b) => a.box.min[axis] + a.box.max[axis] - (b.box.min[axis] + b.box.max[axis]));
      const half = Math.floor(items.length / 2);
      return { box, children: [split(items.slice(0, half)), split(items.slice(half))] };
    };
    this.tree = split(chunks);
  }
  /** Intervalle du rayon local, y compris quand son origine se trouve dans la boîte. */
  private intersects(box: THREE.Box3) {
    let lo = this.near,
      hi = this.far;
    for (const axis of ['x', 'y', 'z'] as const) {
      const o = this.ray.origin[axis],
        d = this.ray.direction[axis];
      if (d === 0) {
        if (o < box.min[axis] || o > box.max[axis]) return false;
        continue;
      }
      const a = (box.min[axis] - o) / d,
        b = (box.max[axis] - o) / d;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
      if (lo > hi) return false;
    }
    return true;
  }
  raycast(mesh: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    if (!mesh.visible) return;
    const attributes = [
      this.geometry.getAttribute('position'),
      ...(this.geometry.morphAttributes.position ?? []),
      ...(this.geometry.index ? [this.geometry.index] : []),
    ];
    // Réserver le cran entier suivant : un gain animé ne reconstruit pas la
    // hiérarchie à chaque petite augmentation de poids.
    const ceiling = Math.max(this.ceiling, Math.ceil(Math.max(0, ...(mesh.morphTargetInfluences ?? []).map(Math.abs))));
    if (
      ceiling !== this.ceiling ||
      attributes.length !== this.attributes.length ||
      attributes.some((a, i) => a !== this.attributes[i] || versionOf(a) !== this.versions[i])
    ) {
      this.ceiling = ceiling;
      this.rebuild(this.margin);
    }
    this.ray.copy(raycaster.ray).applyMatrix4(this.inverse.copy(mesh.matrixWorld).invert());
    // Conversion exacte des distances sous une échelle non uniforme (crâne, coiffure).
    const e = this.inverse.elements,
      d = raycaster.ray.direction;
    const scale = this.direction
      .set(
        e[0]! * d.x + e[4]! * d.y + e[8]! * d.z,
        e[1]! * d.x + e[5]! * d.y + e[9]! * d.z,
        e[2]! * d.x + e[6]! * d.y + e[10]! * d.z,
      )
      .length();
    this.near = Math.max(0, raycaster.near * scale - 1e-7);
    this.far = raycaster.far * scale + 1e-7;
    if (!this.intersects(this.tree.box)) return;
    const g = this.geometry,
      start = g.drawRange.start,
      count = g.drawRange.count,
      end = start + count;
    // Une déformation par sommet et par rayon. Float64 conserve les calculs de Three
    // et de FaceMotionRig ; aucune position, morph ou UV du maillage n'est réécrite.
    const getVertex = mesh.getVertexPosition;
    const vertexCount = g.getAttribute('position').count;
    if (scratch.stamps.length < vertexCount) {
      scratch.vertices = new Float64Array(vertexCount * 3);
      scratch.stamps = new Uint32Array(vertexCount);
    }
    if (++scratch.stamp === 0xffffffff) {
      scratch.stamps.fill(0);
      scratch.stamp = 1;
    }
    const { vertices, stamps, stamp } = scratch;
    mesh.getVertexPosition = (i, target) => {
      const at = i * 3;
      if (stamps[i] !== stamp) {
        getVertex.call(mesh, i, target);
        vertices[at] = target.x;
        vertices[at + 1] = target.y;
        vertices[at + 2] = target.z;
        stamps[i] = stamp;
      }
      return target.fromArray(vertices, at);
    };
    const visit = (branch: Branch) => {
      if (!this.intersects(branch.box)) return;
      if (branch.children) {
        visit(branch.children[0]);
        visit(branch.children[1]);
        return;
      }
      for (const chunk of branch.chunks!) {
        const first = Math.max(start, chunk.start),
          last = Math.min(end, chunk.start + chunk.count);
        if (last <= first || !this.intersects(chunk.box)) continue;
        g.setDrawRange(first, last - first);
        THREE.Mesh.prototype.raycast.call(mesh, raycaster, hits);
      }
    };
    try {
      visit(this.tree);
    } finally {
      g.setDrawRange(start, count);
      mesh.getVertexPosition = getVertex;
    }
  }
}
