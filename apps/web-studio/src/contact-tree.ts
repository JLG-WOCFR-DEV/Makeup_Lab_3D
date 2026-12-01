import type * as THREE from 'three/webgpu';

/** Arbre de contact rangé à plat : même ordre de visite et mêmes opérations que la version par objets, donc mêmes bits. */
export interface TreeFace {
  triangle: THREE.Triangle;
  box: THREE.Box3;
}
export interface TreeBranch<F extends TreeFace> {
  box: THREE.Box3;
  children?: [TreeBranch<F>, TreeBranch<F>];
  faces?: F[];
}
export interface ContactTree<F extends TreeFace> {
  faces: F[];
  /** a, b, c, ab, ac par triangle. */ triangles: Float64Array;
  faceBoxes: Float64Array;
  boxes: Float64Array;
  /** Second enfant (le premier suit son parent), 0 pour une feuille. */ right: Int32Array;
  /** Nœud suivant en parcours préfixe quand celui-ci est écarté. */ skip: Int32Array;
  start: Int32Array;
  end: Int32Array;
  count: number;
}
const putBox = (out: Float64Array, at: number, box: THREE.Box3) => {
  out[at] = box.min.x;
  out[at + 1] = box.min.y;
  out[at + 2] = box.min.z;
  out[at + 3] = box.max.x;
  out[at + 4] = box.max.y;
  out[at + 5] = box.max.z;
};
export function flatten<F extends TreeFace>(root: TreeBranch<F>): ContactTree<F> {
  let nodes = 0;
  const count = (b: TreeBranch<F>) => {
    nodes++;
    b.children?.forEach(count);
  };
  count(root);
  const faces: F[] = [],
    boxes = new Float64Array(nodes * 6),
    right = new Int32Array(nodes),
    skip = new Int32Array(nodes),
    start = new Int32Array(nodes),
    end = new Int32Array(nodes);
  let next = 0;
  const put = (b: TreeBranch<F>) => {
    const n = next++;
    putBox(boxes, n * 6, b.box);
    start[n] = faces.length;
    if (b.children) {
      put(b.children[0]);
      right[n] = next;
      put(b.children[1]);
    } else for (const face of b.faces!) faces.push(face);
    end[n] = faces.length;
    skip[n] = next;
  };
  put(root);
  const triangles = new Float64Array(faces.length * 15),
    faceBoxes = new Float64Array(faces.length * 6);
  faces.forEach((face, f) => {
    const { a, b, c } = face.triangle;
    triangles.set(
      [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, b.x - a.x, b.y - a.y, b.z - a.z, c.x - a.x, c.y - a.y, c.z - a.z],
      f * 15,
    );
    putBox(faceBoxes, f * 6, face.box);
  });
  return { faces, triangles, faceBoxes, boxes, right, skip, start, end, count: nodes };
}
export function boxDistance(boxes: Float64Array, i: number, px: number, py: number, pz: number) {
  const x0 = boxes[i]! - px,
    x1 = px - boxes[i + 3]!,
    y0 = boxes[i + 1]! - py,
    y1 = py - boxes[i + 4]!,
    z0 = boxes[i + 2]! - pz,
    z1 = pz - boxes[i + 5]!;
  const x = x0 > 0 ? x0 : x1 > 0 ? x1 : 0,
    y = y0 > 0 ? y0 : y1 > 0 ? y1 : 0,
    z = z0 > 0 ? z0 : z1 > 0 ? z1 : 0;
  return x * x + y * y + z * z;
}
/** Point le plus proche : `Triangle.closestPointToPoint` de Three, opération par opération. Résultat dans `CLOSEST`. */
export const CLOSEST = new Float64Array(3);
export function closestOnTriangle(t: Float64Array, o: number, px: number, py: number, pz: number) {
  const ax = t[o]!,
    ay = t[o + 1]!,
    az = t[o + 2]!,
    bx = t[o + 3]!,
    by = t[o + 4]!,
    bz = t[o + 5]!,
    cx = t[o + 6]!,
    cy = t[o + 7]!,
    cz = t[o + 8]!;
  const abx = t[o + 9]!,
    aby = t[o + 10]!,
    abz = t[o + 11]!,
    acx = t[o + 12]!,
    acy = t[o + 13]!,
    acz = t[o + 14]!;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    CLOSEST[0] = ax;
    CLOSEST[1] = ay;
    CLOSEST[2] = az;
    return;
  }
  const bpx = px - bx,
    bpy = py - by,
    bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz,
    d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    CLOSEST[0] = bx;
    CLOSEST[1] = by;
    CLOSEST[2] = bz;
    return;
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0 && d1 - d3 > 0) {
    const v = d1 / (d1 - d3);
    CLOSEST[0] = ax + abx * v;
    CLOSEST[1] = ay + aby * v;
    CLOSEST[2] = az + abz * v;
    return;
  }
  const cpx = px - cx,
    cpy = py - cy,
    cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz,
    d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    CLOSEST[0] = cx;
    CLOSEST[1] = cy;
    CLOSEST[2] = cz;
    return;
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    CLOSEST[0] = ax + acx * w;
    CLOSEST[1] = ay + acy * w;
    CLOSEST[2] = az + acz * w;
    return;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    CLOSEST[0] = bx + (cx - bx) * w;
    CLOSEST[1] = by + (cy - by) * w;
    CLOSEST[2] = bz + (cz - bz) * w;
    return;
  }
  const denom = 1 / (va + vb + vc),
    v = vb * denom,
    w = vc * denom;
  CLOSEST[0] = ax + abx * v + acx * w;
  CLOSEST[1] = ay + aby * v + acy * w;
  CLOSEST[2] = az + abz * v + acz * w;
}
