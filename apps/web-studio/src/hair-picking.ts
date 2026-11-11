import * as THREE from 'three/webgpu';

interface Chunk { start: number; count: number; box: THREE.Box3 }
interface Branch { box: THREE.Box3; children?: [Branch, Branch]; chunks?: Chunk[] }
/** Indices par plage de la hiérarchie (96 triangles : une fibre) et par sous-plage (6 triangles : un segment de fibre). */
const SPAN = 288, FINE = 18;
/**
 * Hiérarchie de petites plages de triangles ; aucun index réordonné, aucun raycast approché.
 * `hair-picking-v2` (11 novembre) : chaque plage garde les boîtes de ses sous-plages. Le rayon ne teste plus que les
 * sous-plages qu'il traverse, dans l'ordre des index : mêmes intersections, dans le même ordre, qu'avec la plage entière.
 * Une boîte que le rayon n'atteint qu'au-delà de `raycaster.far` est écartée : le raycast natif rejetterait de toute
 * façon ses intersections, toutes plus lointaines que le point d'entrée.
 */
export class HairPicker {
  private tree!: Branch;
  /** Six doubles par sous-plage : min xyz, max xyz. Mêmes bornes et même marge que les plages. */
  private fine = new Float64Array(0);
  private ray = new THREE.Ray();
  private inverse = new THREE.Matrix4();
  private box = new THREE.Box3();
  private entry = new THREE.Vector3();
  /** Diagnostic : triangles confiés au raycast natif par le dernier rayon. */
  lastTested = 0;
  /** Comparaison : `false` rend le parcours d'avant le 11 novembre (plages entières). */
  fineRanges = true;
  constructor(private geometry: THREE.BufferGeometry) { this.rebuild(); }
  /** À rappeler après face-hair-fit. Les bornes comprennent toutes les flexions signées. */
  rebuild(margin = 0) {
    const g = this.geometry, p = g.getAttribute('position'), index = g.index, morphs = g.morphAttributes.position ?? [];
    const chunks: Chunk[] = [], point = new THREE.Vector3(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
    const total = index?.count ?? p.count, pad = 1e-7 + margin;
    const fine = this.fine = new Float64Array(Math.ceil(total / FINE) * 6);
    for (let i = 0; i < fine.length; i += 6) { fine[i] = fine[i + 1] = fine[i + 2] = Infinity; fine[i + 3] = fine[i + 4] = fine[i + 5] = -Infinity; }
    for (let start = 0; start < total; start += SPAN) {
      const count = Math.min(SPAN, total - start), box = new THREE.Box3();
      for (let j = start; j < start + count; j++) {
        const i = index ? index.getX(j) : j; point.fromBufferAttribute(p, i);
        let dx = 0, dy = 0, dz = 0;
        for (const morph of morphs) { dx += Math.abs(morph.getX(i)); dy += Math.abs(morph.getY(i)); dz += Math.abs(morph.getZ(i)); }
        box.expandByPoint(lo.set(point.x - dx, point.y - dy, point.z - dz)); box.expandByPoint(hi.set(point.x + dx, point.y + dy, point.z + dz));
        const f = Math.floor(j / FINE) * 6;
        if (lo.x < fine[f]!) fine[f] = lo.x; if (lo.y < fine[f + 1]!) fine[f + 1] = lo.y; if (lo.z < fine[f + 2]!) fine[f + 2] = lo.z;
        if (hi.x > fine[f + 3]!) fine[f + 3] = hi.x; if (hi.y > fine[f + 4]!) fine[f + 4] = hi.y; if (hi.z > fine[f + 5]!) fine[f + 5] = hi.z;
      }
      // Marge aux bords pour l'arithmétique Float32 des morphs et des imports.
      chunks.push({ start, count, box: box.expandByScalar(pad) });
    }
    for (let i = 0; i < fine.length; i += 6) { fine[i]! -= pad; fine[i + 1]! -= pad; fine[i + 2]! -= pad; fine[i + 3]! += pad; fine[i + 4]! += pad; fine[i + 5]! += pad; }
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
    this.lastTested = 0;
    if (!mesh.visible) return;
    this.ray.copy(raycaster.ray).applyMatrix4(this.inverse.copy(mesh.matrixWorld).invert());
    const g = this.geometry, start = g.drawRange.start, count = g.drawRange.count, end = start + count, fine = this.fine, box = this.box, ray = this.ray;
    // Distance monde du point d'entrée dans une boîte ; une origine intérieure n'écarte jamais rien.
    const far = raycaster.far, limit = far * (1 + 1e-9) + 1e-9, origin = raycaster.ray.origin, world = mesh.matrixWorld, entry = this.entry;
    const misses = (b: THREE.Box3) => ray.intersectBox(b, entry) === null || (far !== Infinity && !b.containsPoint(ray.origin) && entry.applyMatrix4(world).distanceTo(origin) > limit);
    const cast = (first: number, last: number) => { g.setDrawRange(first, last - first); this.lastTested += (last - first) / 3; THREE.Mesh.prototype.raycast.call(mesh, raycaster, hits); };
    const visit = (branch: Branch) => {
      if (misses(branch.box)) return;
      if (branch.children) { visit(branch.children[0]); visit(branch.children[1]); return; }
      for (const chunk of branch.chunks!) {
        const first = Math.max(start, chunk.start), last = Math.min(end, chunk.start + chunk.count);
        if (last <= first || misses(chunk.box)) continue;
        if (!this.fineRanges) { cast(first, last); continue; }
        // Sous-plages traversées, fusionnées quand elles se suivent : l'ordre des index reste celui du raycast natif.
        let open = -1;
        for (let s = Math.floor(first / FINE); s * FINE < last; s++) {
          const f = s * 6; box.min.set(fine[f]!, fine[f + 1]!, fine[f + 2]!); box.max.set(fine[f + 3]!, fine[f + 4]!, fine[f + 5]!);
          if (!misses(box)) { if (open < 0) open = Math.max(first, s * FINE); }
          else if (open >= 0) { cast(open, Math.min(last, s * FINE)); open = -1; }
        }
        if (open >= 0) cast(open, last);
      }
    };
    try { visit(this.tree); } finally { g.setDrawRange(start, count); }
  }
}
