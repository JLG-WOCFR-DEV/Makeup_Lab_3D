import * as THREE from 'three/webgpu';

/**
 * posed-picking-v1 (11 novembre 2026) : lancer de rayon exact sur un maillage déformé, sans rien approcher.
 *
 * Le raycast natif de Three recalcule les trois sommets posés de chaque triangle à chaque rayon (morphologie, puis
 * canaux du visage vivant) : 48 004 triangles pour la peau, soit le premier coût de la peinture au 10 novembre.
 * Ici :
 * - les sommets posés sont lus une fois par pose, par la fonction `getVertexPosition` du maillage elle-même
 *   (native ou celle du rig), et gardés en double précision : ce sont exactement les valeurs que le raycast natif lirait ;
 * - une hiérarchie de plages de six triangles, réajustée à chaque pose, écarte les plages que le rayon ne traverse pas ;
 * - les plages retenues sont confiées au raycast natif, dans l'ordre des index.
 * Le résultat est donc le même tableau d'intersections, dans le même ordre : mêmes triangles, mêmes UV, mêmes distances.
 *
 * Une pose est périmée quand l'attribut de position, sa version, les poids de morph ou la fonction de lecture changent.
 * Tout autre changement des sommets doit appeler `invalidate()`.
 */
const SPAN = 18, LEAF = 4, PAD = 1e-7;
type Reader = (index: number, target: THREE.Vector3) => THREE.Vector3;
const versionOf = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => 'data' in attribute ? attribute.data.version : attribute.version;

export class PosedPicker {
  private geometry: THREE.BufferGeometry | null = null;
  private position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null = null;
  private version = -1;
  private read: Reader | null = null;
  private influences = new Float64Array(0);
  private dirty = true;
  /** Sommets posés : les doubles rendus par `getVertexPosition`. */
  private posed = new Float64Array(0);
  private chunks = 0;
  private chunkBox = new Float64Array(0);
  /** Nœuds : boîte, puis enfants (≥ 0) ou feuille (gauche = −1 − premier rang dans `order`, droite = nombre de plages). */
  private nodeBox = new Float64Array(0);
  private left = new Int32Array(0);
  private right = new Int32Array(0);
  private order = new Int32Array(0);
  private nodes = 0;
  private ray = new THREE.Ray();
  private inverse = new THREE.Matrix4();
  private box = new THREE.Box3();
  private point = new THREE.Vector3();
  private found: number[] = [];
  private stack: number[] = [];
  private reader: Reader = (index, target) => { const p = this.posed, i = index * 3; return target.set(p[i]!, p[i + 1]!, p[i + 2]!); };
  /** Diagnostics : poses relues, et triangles confiés au raycast natif par le dernier rayon. */
  poses = 0;
  lastTested = 0;
  constructor(private mesh: THREE.Mesh) {}
  /** À appeler si les sommets changent sans toucher la version de l'attribut ni les poids de morph. */
  invalidate() { this.dirty = true; }
  /** Vrai si ce maillage peut être accéléré : indexé, un seul matériau (l'ordre natif suit alors les index). */
  get supported() { return !!this.mesh.geometry.index && !Array.isArray(this.mesh.material); }

  private stale() {
    const mesh = this.mesh, g = mesh.geometry, p = g.getAttribute('position'), weights = mesh.morphTargetInfluences;
    if (this.dirty || g !== this.geometry || p !== this.position || versionOf(p) !== this.version || mesh.getVertexPosition !== this.read) return true;
    if ((weights?.length ?? 0) !== this.influences.length) return true;
    if (weights) for (let i = 0; i < weights.length; i++) if (weights[i] !== this.influences[i]) return true;
    return false;
  }
  private sync() {
    if (!this.stale()) return;
    const mesh = this.mesh, g = mesh.geometry, p = g.getAttribute('position'), index = g.index!.array, total = index.length;
    const topology = g !== this.geometry || this.posed.length !== p.count * 3 || this.chunks !== Math.ceil(total / SPAN);
    if (topology) { this.posed = new Float64Array(p.count * 3); this.chunks = Math.ceil(total / SPAN); this.chunkBox = new Float64Array(this.chunks * 6); }
    const posed = this.posed, point = this.point, boxes = this.chunkBox;
    for (let i = 0, o = 0; i < p.count; i++, o += 3) { mesh.getVertexPosition(i, point); posed[o] = point.x; posed[o + 1] = point.y; posed[o + 2] = point.z; }
    for (let c = 0, b = 0; c < this.chunks; c++, b += 6) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let j = c * SPAN, end = Math.min(total, j + SPAN); j < end; j++) {
        const v = index[j]! * 3, x = posed[v]!, y = posed[v + 1]!, z = posed[v + 2]!;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      // Même marge que les cheveux : très au-dessus de l'arrondi du rayon ramené dans le repère du maillage.
      boxes[b] = x0 - PAD; boxes[b + 1] = y0 - PAD; boxes[b + 2] = z0 - PAD; boxes[b + 3] = x1 + PAD; boxes[b + 4] = y1 + PAD; boxes[b + 5] = z1 + PAD;
    }
    if (topology) this.build(); else this.refit();
    this.geometry = g; this.position = p; this.version = versionOf(p); this.read = mesh.getVertexPosition as Reader;
    this.influences = Float64Array.from(mesh.morphTargetInfluences ?? []); this.dirty = false; this.poses++;
  }
  /** Hiérarchie par médiane des centres ; elle n'est construite qu'une fois, les poses suivantes réajustent ses boîtes. */
  private build() {
    const n = this.chunks, boxes = this.chunkBox;
    this.order = Int32Array.from({ length: n }, (_, i) => i);
    this.nodeBox = new Float64Array(Math.max(1, 2 * n) * 6); this.left = new Int32Array(Math.max(1, 2 * n)); this.right = new Int32Array(Math.max(1, 2 * n)); this.nodes = 0;
    const split = (from: number, to: number): number => {
      const node = this.nodes++;
      if (to - from <= LEAF) { this.left[node] = -1 - from; this.right[node] = to - from; return node; }
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = from; i < to; i++) for (let a = 0; a < 3; a++) { const c = boxes[this.order[i]! * 6 + a]! + boxes[this.order[i]! * 6 + a + 3]!; if (c < lo[a]!) lo[a] = c; if (c > hi[a]!) hi[a] = c; }
      const sx = hi[0]! - lo[0]!, sy = hi[1]! - lo[1]!, sz = hi[2]! - lo[2]!, axis = sx > sy && sx > sz ? 0 : sy > sz ? 1 : 2;
      this.order.subarray(from, to).sort((a, b) => (boxes[a * 6 + axis]! + boxes[a * 6 + axis + 3]!) - (boxes[b * 6 + axis]! + boxes[b * 6 + axis + 3]!));
      const mid = (from + to) >> 1; this.left[node] = split(from, mid); this.right[node] = split(mid, to); return node;
    };
    if (n) split(0, n);
    this.refit();
  }
  /** Les enfants suivent toujours leur parent : un parcours à rebours réunit les boîtes de bas en haut. */
  private refit() {
    const nb = this.nodeBox, cb = this.chunkBox;
    for (let node = this.nodes - 1; node >= 0; node--) {
      const o = node * 6; nb[o] = nb[o + 1] = nb[o + 2] = Infinity; nb[o + 3] = nb[o + 4] = nb[o + 5] = -Infinity;
      const merge = (source: Float64Array, s: number) => {
        if (source[s]! < nb[o]!) nb[o] = source[s]!; if (source[s + 1]! < nb[o + 1]!) nb[o + 1] = source[s + 1]!; if (source[s + 2]! < nb[o + 2]!) nb[o + 2] = source[s + 2]!;
        if (source[s + 3]! > nb[o + 3]!) nb[o + 3] = source[s + 3]!; if (source[s + 4]! > nb[o + 4]!) nb[o + 4] = source[s + 4]!; if (source[s + 5]! > nb[o + 5]!) nb[o + 5] = source[s + 5]!;
      };
      if (this.left[node]! < 0) { const first = -1 - this.left[node]!; for (let i = 0; i < this.right[node]!; i++) merge(cb, this.order[first + i]! * 6); }
      else { merge(nb, this.left[node]! * 6); merge(nb, this.right[node]! * 6); }
    }
  }
  private crosses(source: Float64Array, o: number) {
    this.box.min.set(source[o]!, source[o + 1]!, source[o + 2]!); this.box.max.set(source[o + 3]!, source[o + 4]!, source[o + 5]!);
    return this.ray.intersectsBox(this.box);
  }
  /** Même contrat que `THREE.Mesh.prototype.raycast`, mêmes intersections dans le même ordre. */
  raycast(raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    const mesh = this.mesh, native = THREE.Mesh.prototype.raycast;
    this.lastTested = 0;
    if (!this.supported) { native.call(mesh, raycaster, hits); return; }
    this.sync();
    if (!this.nodes) return;
    this.ray.copy(raycaster.ray).applyMatrix4(this.inverse.copy(mesh.matrixWorld).invert());
    const found = this.found, stack = this.stack; found.length = 0; stack.length = 0; stack.push(0);
    while (stack.length) {
      const node = stack.pop()!;
      if (!this.crosses(this.nodeBox, node * 6)) continue;
      if (this.left[node]! >= 0) { stack.push(this.left[node]!, this.right[node]!); continue; }
      const first = -1 - this.left[node]!;
      for (let i = 0; i < this.right[node]!; i++) { const chunk = this.order[first + i]!; if (this.crosses(this.chunkBox, chunk * 6)) found.push(chunk); }
    }
    if (!found.length) return;
    found.sort((a, b) => a - b);
    const g = mesh.geometry, total = g.index!.count, start = g.drawRange.start, count = g.drawRange.count, end = Math.min(total, start + count);
    const own = Object.hasOwn(mesh, 'getVertexPosition'), previous = mesh.getVertexPosition;
    mesh.getVertexPosition = this.reader as typeof mesh.getVertexPosition;
    try {
      for (let i = 0; i < found.length;) {
        let j = i; while (j + 1 < found.length && found[j + 1] === found[j]! + 1) j++;
        const first = Math.max(start, found[i]! * SPAN), last = Math.min(end, (found[j]! + 1) * SPAN);
        if (last > first) { g.setDrawRange(first, last - first); this.lastTested += (last - first) / 3; native.call(mesh, raycaster, hits); }
        i = j + 1;
      }
    } finally {
      g.setDrawRange(start, count);
      if (own) mesh.getVertexPosition = previous; else delete (mesh as { getVertexPosition?: unknown }).getVertexPosition;
    }
  }
}
