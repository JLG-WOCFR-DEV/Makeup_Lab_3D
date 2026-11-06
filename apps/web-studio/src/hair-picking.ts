import * as THREE from 'three/webgpu';

interface Chunk { start: number; count: number; box: THREE.Box3 }
interface Branch { box: THREE.Box3; children?: [Branch, Branch]; chunks?: Chunk[] }
/** Hiérarchie de petites plages de triangles ; aucun index réordonné, aucun raycast approché. */
export class HairPicker {
  private tree!: Branch;
  private ray = new THREE.Ray();
  private inverse = new THREE.Matrix4();
  constructor(private geometry: THREE.BufferGeometry) { this.rebuild(); }
  /** À rappeler après face-hair-fit. Les bornes comprennent toutes les flexions signées. */
  rebuild(margin = 0) {
    const g = this.geometry, p = g.getAttribute('position'), index = g.index, morphs = g.morphAttributes.position ?? [];
    const chunks: Chunk[] = [], point = new THREE.Vector3(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
    const total = index?.count ?? p.count;
    for (let start = 0; start < total; start += 288) {
      const count = Math.min(288, total - start), box = new THREE.Box3();
      for (let j = start; j < start + count; j++) {
        const i = index ? index.getX(j) : j; point.fromBufferAttribute(p, i);
        let dx = 0, dy = 0, dz = 0;
        for (const morph of morphs) { dx += Math.abs(morph.getX(i)); dy += Math.abs(morph.getY(i)); dz += Math.abs(morph.getZ(i)); }
        box.expandByPoint(lo.set(point.x - dx, point.y - dy, point.z - dz)); box.expandByPoint(hi.set(point.x + dx, point.y + dy, point.z + dz));
      }
      // Marge aux bords pour l'arithmétique Float32 des morphs et des imports.
      chunks.push({ start, count, box: box.expandByScalar(1e-7 + margin) });
    }
    const split = (items: Chunk[]): Branch => {
      const box = new THREE.Box3(); items.forEach(item => box.union(item.box));
      if (items.length <= 8) return { box, chunks: items };
      const size = box.getSize(new THREE.Vector3()), axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
      items.sort((a, b) => (a.box.min[axis] + a.box.max[axis]) - (b.box.min[axis] + b.box.max[axis]));
      const half = Math.floor(items.length / 2); return { box, children: [split(items.slice(0, half)), split(items.slice(half))] };
    };
    this.tree = split(chunks);
  }
  raycast(mesh: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    if (!mesh.visible) return;
    this.ray.copy(raycaster.ray).applyMatrix4(this.inverse.copy(mesh.matrixWorld).invert());
    const g = this.geometry, start = g.drawRange.start, count = g.drawRange.count, end = start + count;
    const visit = (branch: Branch) => {
      if (!this.ray.intersectsBox(branch.box)) return;
      if (branch.children) { visit(branch.children[0]); visit(branch.children[1]); return; }
      for (const chunk of branch.chunks!) {
        const first = Math.max(start, chunk.start), last = Math.min(end, chunk.start + chunk.count);
        if (last <= first || !this.ray.intersectsBox(chunk.box)) continue;
        g.setDrawRange(first, last - first); THREE.Mesh.prototype.raycast.call(mesh, raycaster, hits);
      }
    };
    try { visit(this.tree); } finally { g.setDrawRange(start, count); }
  }
}
