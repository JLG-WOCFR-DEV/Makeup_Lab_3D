import * as THREE from 'three/webgpu';

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const versionOf = (attribute: Attribute) => ('data' in attribute ? attribute.data.version : attribute.version);

// Les raycasts sont séquentiels. Un scratch partagé est borné par le plus grand
// maillage rencontré, au lieu de multiplier la mémoire par les coupes en LRU.
const scratch = { vertices: new Float64Array(0), stamps: new Uint32Array(0), stamp: 0 };

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _hitLocal = new THREE.Vector3();
const _hitWorld = new THREE.Vector3();
const _baryTemp = new THREE.Vector3();

function slabIntersects(
  bounds: Float32Array,
  base: number,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  invX: number,
  invY: number,
  invZ: number,
  near: number,
  far: number,
): boolean {
  let lo = near;
  let hi = far;

  if (dx === 0) {
    if (ox < bounds[base]! || ox > bounds[base + 3]!) return false;
  } else {
    let a = (bounds[base]! - ox) * invX;
    let b = (bounds[base + 3]! - ox) * invX;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (a > lo) lo = a;
    if (b < hi) hi = b;
    if (lo > hi) return false;
  }

  if (dy === 0) {
    if (oy < bounds[base + 1]! || oy > bounds[base + 4]!) return false;
  } else {
    let a = (bounds[base + 1]! - oy) * invY;
    let b = (bounds[base + 4]! - oy) * invY;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (a > lo) lo = a;
    if (b < hi) hi = b;
    if (lo > hi) return false;
  }

  if (dz === 0) {
    if (oz < bounds[base + 2]! || oz > bounds[base + 5]!) return false;
  } else {
    let a = (bounds[base + 2]! - oz) * invZ;
    let b = (bounds[base + 5]! - oz) * invZ;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (a > lo) lo = a;
    if (b < hi) hi = b;
    if (lo > hi) return false;
  }

  return true;
}

/** BVH spatial plat par triangle ; aucun index réordonné, aucune mutation de géométrie, raycast bit-à-bit. */
export class HairPicker {
  private nodeBounds = new Float32Array(0);
  private nodeLeft = new Int32Array(0);
  private nodeRight = new Int32Array(0);
  private triOrder = new Uint32Array(0);
  private nodeCount = 0;
  private traverseStack = new Int32Array(256);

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
  }

  /**
   * À rappeler après face-hair-fit. La hiérarchie se construit au premier rayon ou par `prepare()` : au montage d'une
   * coupe, trois formes se succèdent avant qu'un rayon ne passe, et chacune la refaisait pour rien (lot OP-21).
   */
  rebuild(margin = 0) {
    this.margin = margin;
    this.attributes = [];
  }
  /** Construit la hiérarchie si la géométrie a changé, hors d'un geste. */
  prepare() {
    const g = this.geometry,
      pos = g.getAttribute('position');
    if (!pos) return;
    const attributes = [pos, ...(g.morphAttributes.position ?? []), ...(g.index ? [g.index] : [])];
    if (
      attributes.length !== this.attributes.length ||
      attributes.some((a, i) => a !== this.attributes[i] || versionOf(a) !== this.versions[i])
    )
      this.build();
  }
  /** Les bornes comprennent toutes les flexions signées. */
  private build() {
    const g = this.geometry,
      p = g.getAttribute('position'),
      index = g.index,
      morphs = g.morphAttributes.position ?? [],
      { margin } = this;
    this.attributes = [p, ...morphs, ...(index ? [index] : [])];
    this.versions = this.attributes.map(versionOf);

    const total = index?.count ?? p.count;
    const triCount = Math.floor(total / 3);
    if (triCount === 0) {
      this.nodeCount = 0;
      this.nodeBounds = new Float32Array(0);
      this.nodeLeft = new Int32Array(0);
      this.nodeRight = new Int32Array(0);
      this.triOrder = new Uint32Array(0);
      return;
    }

    // 1. Bornes conservatives Float32 par sommet sur l'ensemble des morphs signés.
    const vertexCount = p.count;
    const vMin = new Float32Array(vertexCount * 3);
    const vMax = new Float32Array(vertexCount * 3);
    const relative = g.morphTargetsRelative;
    const ceiling = this.ceiling;
    for (let i = 0; i < vertexCount; i++) {
      const px = p.getX(i),
        py = p.getY(i),
        pz = p.getZ(i);
      let dx = 0,
        dy = 0,
        dz = 0;
      for (let m = 0; m < morphs.length; m++) {
        const morph = morphs[m]!;
        dx += Math.abs(morph.getX(i) - (relative ? 0 : px)) * ceiling;
        dy += Math.abs(morph.getY(i) - (relative ? 0 : py)) * ceiling;
        dz += Math.abs(morph.getZ(i) - (relative ? 0 : pz)) * ceiling;
      }
      const eps = Math.max(1e-5, (Math.abs(px) + Math.abs(py) + Math.abs(pz) + dx + dy + dz) * 1e-6) + margin;
      const base = i * 3;
      vMin[base] = px - dx - eps;
      vMin[base + 1] = py - dy - eps;
      vMin[base + 2] = pz - dz - eps;
      vMax[base] = px + dx + eps;
      vMax[base + 1] = py + dy + eps;
      vMax[base + 2] = pz + dz + eps;
    }

    // 2. Bornes et centroïdes par triangle.
    const triBounds = new Float32Array(triCount * 6);
    const triCentroids = new Float32Array(triCount * 3);
    const triOrder = new Uint32Array(triCount);
    for (let t = 0; t < triCount; t++) {
      triOrder[t] = t;
      const off = t * 3;
      const i0 = (index ? index.getX(off) : off) * 3;
      const i1 = (index ? index.getX(off + 1) : off + 1) * 3;
      const i2 = (index ? index.getX(off + 2) : off + 2) * 3;

      const minX = Math.min(vMin[i0]!, vMin[i1]!, vMin[i2]!);
      const minY = Math.min(vMin[i0 + 1]!, vMin[i1 + 1]!, vMin[i2 + 1]!);
      const minZ = Math.min(vMin[i0 + 2]!, vMin[i1 + 2]!, vMin[i2 + 2]!);
      const maxX = Math.max(vMax[i0]!, vMax[i1]!, vMax[i2]!);
      const maxY = Math.max(vMax[i0 + 1]!, vMax[i1 + 1]!, vMax[i2 + 1]!);
      const maxZ = Math.max(vMax[i0 + 2]!, vMax[i1 + 2]!, vMax[i2 + 2]!);

      const b = t * 6;
      triBounds[b] = minX;
      triBounds[b + 1] = minY;
      triBounds[b + 2] = minZ;
      triBounds[b + 3] = maxX;
      triBounds[b + 4] = maxY;
      triBounds[b + 5] = maxZ;

      const c = t * 3;
      triCentroids[c] = (minX + maxX) * 0.5;
      triCentroids[c + 1] = (minY + maxY) * 0.5;
      triCentroids[c + 2] = (minZ + maxZ) * 0.5;
    }

    // 3. Construction itérative en place par partition spatiale médiane.
    const leafSize = triCount > 100_000 ? 32 : 16;
    const maxNodes = 2 * triCount;
    const nodeBounds = new Float32Array(maxNodes * 6);
    const nodeLeft = new Int32Array(maxNodes);
    const nodeRight = new Int32Array(maxNodes);

    const buildNodeStack = new Int32Array(Math.max(256, Math.ceil(Math.log2(triCount + 2)) * 8));
    const buildStartStack = new Int32Array(buildNodeStack.length);
    const buildEndStack = new Int32Array(buildNodeStack.length);
    const buildDepthStack = new Int32Array(buildNodeStack.length);
    let sp = 1;
    let nextNode = 1;
    buildNodeStack[0] = 0;
    buildStartStack[0] = 0;
    buildEndStack[0] = triCount;
    buildDepthStack[0] = 0;

    while (sp > 0) {
      sp--;
      const nodeIdx = buildNodeStack[sp]!;
      const start = buildStartStack[sp]!;
      const end = buildEndStack[sp]!;
      const depth = buildDepthStack[sp]!;
      const count = end - start;

      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity;
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity;
      let cMinX = Infinity,
        cMinY = Infinity,
        cMinZ = Infinity;
      let cMaxX = -Infinity,
        cMaxY = -Infinity,
        cMaxZ = -Infinity;

      for (let k = start; k < end; k++) {
        const t = triOrder[k]!;
        const b = t * 6;
        if (triBounds[b]! < minX) minX = triBounds[b]!;
        if (triBounds[b + 1]! < minY) minY = triBounds[b + 1]!;
        if (triBounds[b + 2]! < minZ) minZ = triBounds[b + 2]!;
        if (triBounds[b + 3]! > maxX) maxX = triBounds[b + 3]!;
        if (triBounds[b + 4]! > maxY) maxY = triBounds[b + 4]!;
        if (triBounds[b + 5]! > maxZ) maxZ = triBounds[b + 5]!;

        const c = t * 3;
        const cx = triCentroids[c]!;
        const cy = triCentroids[c + 1]!;
        const cz = triCentroids[c + 2]!;
        if (cx < cMinX) cMinX = cx;
        if (cy < cMinY) cMinY = cy;
        if (cz < cMinZ) cMinZ = cz;
        if (cx > cMaxX) cMaxX = cx;
        if (cy > cMaxY) cMaxY = cy;
        if (cz > cMaxZ) cMaxZ = cz;
      }

      const nb = nodeIdx * 6;
      nodeBounds[nb] = minX;
      nodeBounds[nb + 1] = minY;
      nodeBounds[nb + 2] = minZ;
      nodeBounds[nb + 3] = maxX;
      nodeBounds[nb + 4] = maxY;
      nodeBounds[nb + 5] = maxZ;

      if (count <= leafSize) {
        nodeLeft[nodeIdx] = ~start;
        nodeRight[nodeIdx] = count;
        continue;
      }

      const sx = cMaxX - cMinX;
      const sy = cMaxY - cMinY;
      const sz = cMaxZ - cMinZ;
      let axis = 0;
      let span = sx;
      if (sy > span) {
        axis = 1;
        span = sy;
      }
      if (sz > span) {
        axis = 2;
        span = sz;
      }

      let mid: number;
      if (span <= 1e-7) {
        mid = (start + end) >>> 1;
      } else {
        const splitVal =
          axis === 0 ? 0.5 * (cMinX + cMaxX) : axis === 1 ? 0.5 * (cMinY + cMaxY) : 0.5 * (cMinZ + cMaxZ);
        let i = start;
        let j = end - 1;
        while (i <= j) {
          if (triCentroids[triOrder[i]! * 3 + axis]! < splitVal) {
            i++;
          } else {
            const tmp = triOrder[i]!;
            triOrder[i] = triOrder[j]!;
            triOrder[j] = tmp;
            j--;
          }
        }
        mid = i > start && i < end ? i : (start + end) >>> 1;
        // Évite les arbres dégénérés très profonds si les centroïdes se concentrent d'un côté.
        if (depth > 28 && Math.min(mid - start, end - mid) * 16 < count) {
          mid = (start + end) >>> 1;
        }
      }

      const leftIdx = nextNode++;
      const rightIdx = nextNode++;
      nodeLeft[nodeIdx] = leftIdx;
      nodeRight[nodeIdx] = rightIdx;

      // Empiler le plus grand sous-arbre d'abord afin de borner la pile de construction à O(log N).
      const leftCount = mid - start;
      const rightCount = end - mid;
      const nextDepth = depth + 1;
      if (leftCount >= rightCount) {
        buildNodeStack[sp] = leftIdx;
        buildStartStack[sp] = start;
        buildEndStack[sp] = mid;
        buildDepthStack[sp] = nextDepth;
        sp++;
        buildNodeStack[sp] = rightIdx;
        buildStartStack[sp] = mid;
        buildEndStack[sp] = end;
        buildDepthStack[sp] = nextDepth;
        sp++;
      } else {
        buildNodeStack[sp] = rightIdx;
        buildStartStack[sp] = mid;
        buildEndStack[sp] = end;
        buildDepthStack[sp] = nextDepth;
        sp++;
        buildNodeStack[sp] = leftIdx;
        buildStartStack[sp] = start;
        buildEndStack[sp] = mid;
        buildDepthStack[sp] = nextDepth;
        sp++;
      }
    }

    this.nodeCount = nextNode;
    this.nodeBounds = nodeBounds.slice(0, nextNode * 6);
    this.nodeLeft = nodeLeft.slice(0, nextNode);
    this.nodeRight = nodeRight.slice(0, nextNode);
    this.triOrder = triOrder;
  }

  /** Intersection exacte bit-à-bit avec `THREE.Mesh.prototype.raycast` sans réécrire la géométrie. */
  raycast(mesh: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    if (!mesh.visible || mesh.material === undefined) return;
    const g = this.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    // Réserver le cran entier suivant : un gain animé ne reconstruit pas la
    // hiérarchie à chaque petite augmentation de poids.
    const ceiling = Math.max(this.ceiling, Math.ceil(Math.max(0, ...(mesh.morphTargetInfluences ?? []).map(Math.abs))));
    if (ceiling !== this.ceiling) {
      this.ceiling = ceiling;
      this.attributes = [];
    }
    this.prepare();
    if (this.nodeCount === 0) return;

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

    const ox = this.ray.origin.x,
      oy = this.ray.origin.y,
      oz = this.ray.origin.z;
    const dx = this.ray.direction.x,
      dy = this.ray.direction.y,
      dz = this.ray.direction.z;
    const invX = dx === 0 ? 0 : 1 / dx;
    const invY = dy === 0 ? 0 : 1 / dy;
    const invZ = dz === 0 ? 0 : 1 / dz;
    const nodeBounds = this.nodeBounds;
    const near = this.near;
    const far = this.far;

    if (!slabIntersects(nodeBounds, 0, ox, oy, oz, dx, dy, dz, invX, invY, invZ, near, far)) return;

    const index = g.index;
    const total = index?.count ?? pos.count;
    const drawStart = Math.max(0, g.drawRange.start);
    const drawEnd = Math.min(total, g.drawRange.start + g.drawRange.count);
    if (drawEnd <= drawStart) return;

    const meshMaterial = mesh.material;
    const isMultiMat = Array.isArray(meshMaterial);
    const activeGroups = isMultiMat
      ? g.groups
          .map(group => ({
            start: Math.max(group.start, drawStart),
            end: Math.min(total, group.start + group.count, drawEnd),
            materialIndex: group.materialIndex ?? 0,
            material: meshMaterial[group.materialIndex ?? 0],
          }))
          .filter(entry => entry.end > entry.start && entry.material !== undefined)
      : null;
    if (activeGroups && activeGroups.length === 0) return;
    const singleMaterial = isMultiMat ? null : meshMaterial;

    const uv = g.getAttribute('uv');
    const uv1 = g.getAttribute('uv1');
    const normalAttr = g.getAttribute('normal');
    const vertexCount = pos.count;

    // Cache de sommets déformés par rayon (Float64), sans modifier mesh.getVertexPosition.
    if (scratch.stamps.length < vertexCount) {
      scratch.vertices = new Float64Array(vertexCount * 3);
      scratch.stamps = new Uint32Array(vertexCount);
    }
    if (++scratch.stamp === 0xffffffff) {
      scratch.stamps.fill(0);
      scratch.stamp = 1;
    }
    const { vertices, stamps, stamp } = scratch;
    const readVertex = (i: number, target: THREE.Vector3) => {
      const at = i * 3;
      if (stamps[i] !== stamp) {
        mesh.getVertexPosition(i, target);
        vertices[at] = target.x;
        vertices[at + 1] = target.y;
        vertices[at + 2] = target.z;
        stamps[i] = stamp;
      } else {
        target.fromArray(vertices, at);
      }
    };

    const testTriangle = (
      t: number,
      a: number,
      b: number,
      c: number,
      material: THREE.Material,
      materialIndex: number,
    ) => {
      readVertex(a, _vA);
      readVertex(b, _vB);
      readVertex(c, _vC);
      const localHit =
        material.side === THREE.BackSide
          ? this.ray.intersectTriangle(_vC, _vB, _vA, true, _hitLocal)
          : this.ray.intersectTriangle(_vA, _vB, _vC, material.side === THREE.FrontSide, _hitLocal);
      if (localHit === null) return;

      _hitWorld.copy(_hitLocal).applyMatrix4(mesh.matrixWorld);
      const distance = raycaster.ray.origin.distanceTo(_hitWorld);
      if (distance < raycaster.near || distance > raycaster.far) return;

      THREE.Triangle.getBarycoord(_hitLocal, _vA, _vB, _vC, _baryTemp);
      const barycoord = _baryTemp.clone();
      const faceNormal = THREE.Triangle.getNormal(_vA, _vB, _vC, new THREE.Vector3());
      const hit: THREE.Intersection = {
        distance,
        point: _hitWorld.clone(),
        object: mesh,
        face: { a, b, c, normal: faceNormal, materialIndex },
        faceIndex: t,
        barycoord,
      };
      if (uv) hit.uv = THREE.Triangle.getInterpolatedAttribute(uv, a, b, c, barycoord, new THREE.Vector2());
      if (uv1) hit.uv1 = THREE.Triangle.getInterpolatedAttribute(uv1, a, b, c, barycoord, new THREE.Vector2());
      if (normalAttr) {
        const normal = THREE.Triangle.getInterpolatedAttribute(normalAttr, a, b, c, barycoord, new THREE.Vector3());
        if (normal.dot(this.ray.direction) > 0) normal.multiplyScalar(-1);
        hit.normal = normal;
      }
      hits.push(hit);
    };

    const nodeLeft = this.nodeLeft;
    const nodeRight = this.nodeRight;
    const triOrder = this.triOrder;
    let stack = this.traverseStack;
    let sp = 1;
    stack[0] = 0;

    while (sp > 0) {
      const nodeIdx = stack[--sp]!;
      const left = nodeLeft[nodeIdx]!;
      if (left < 0) {
        const start = ~left;
        const count = nodeRight[nodeIdx]!;
        const end = start + count;
        for (let k = start; k < end; k++) {
          const t = triOrder[k]!;
          const offset = t * 3;
          if (offset < drawStart || offset + 3 > drawEnd) continue;
          const a = index ? index.getX(offset) : offset;
          const b = index ? index.getX(offset + 1) : offset + 1;
          const c = index ? index.getX(offset + 2) : offset + 2;
          if (activeGroups) {
            for (let gIdx = 0; gIdx < activeGroups.length; gIdx++) {
              const grp = activeGroups[gIdx]!;
              if (offset >= grp.start && offset + 3 <= grp.end) {
                testTriangle(t, a, b, c, grp.material!, grp.materialIndex);
              }
            }
          } else if (singleMaterial) {
            testTriangle(t, a, b, c, singleMaterial, 0);
          }
        }
        continue;
      }
      const right = nodeRight[nodeIdx]!;
      if (sp + 2 >= stack.length) {
        const grown = new Int32Array(stack.length * 2);
        grown.set(stack);
        stack = this.traverseStack = grown;
      }
      if (slabIntersects(nodeBounds, right * 6, ox, oy, oz, dx, dy, dz, invX, invY, invZ, near, far)) {
        stack[sp++] = right;
      }
      if (slabIntersects(nodeBounds, left * 6, ox, oy, oz, dx, dy, dz, invX, invY, invZ, near, far)) {
        stack[sp++] = left;
      }
    }
  }
}
