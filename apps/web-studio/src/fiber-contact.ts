import type * as THREE from 'three/webgpu';
import { projectContactKernel } from './fiber-contact-kernel';

/** Vecteur 3D léger pour le worker de collisions sans charger `three.core.js` ; compatible structurellement avec `THREE.Vector3`. */
export class ContactVec3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}
  set(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  clone() {
    return new ContactVec3(this.x, this.y, this.z);
  }
  sub(v: THREE.Vector3Like) {
    this.x -= v.x;
    this.y -= v.y;
    this.z -= v.z;
    return this;
  }
  cross(v: THREE.Vector3Like) {
    const ax = this.x,
      ay = this.y,
      az = this.z;
    this.x = ay * v.z - az * v.y;
    this.y = az * v.x - ax * v.z;
    this.z = ax * v.y - ay * v.x;
    return this;
  }
  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }
  normalize() {
    const len = Math.sqrt(this.lengthSq()) || 1;
    return this.divideScalar(len);
  }
  dot(v: THREE.Vector3Like) {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }
  distanceToSquared(v: THREE.Vector3Like) {
    const dx = this.x - v.x,
      dy = this.y - v.y,
      dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }
  distanceTo(v: THREE.Vector3Like) {
    return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z);
  }
  equals(v: THREE.Vector3Like) {
    return this.x === v.x && this.y === v.y && this.z === v.z;
  }
  lerp(v: THREE.Vector3Like, alpha: number) {
    this.x += (v.x - this.x) * alpha;
    this.y += (v.y - this.y) * alpha;
    this.z += (v.z - this.z) * alpha;
    return this;
  }
  addScaledVector(v: THREE.Vector3Like, s: number) {
    this.x += v.x * s;
    this.y += v.y * s;
    this.z += v.z * s;
    return this;
  }
  divideScalar(s: number) {
    const inv = 1 / s;
    this.x *= inv;
    this.y *= inv;
    this.z *= inv;
    return this;
  }
  fromArray(array: ArrayLike<number>, offset = 0) {
    this.x = array[offset]!;
    this.y = array[offset + 1]!;
    this.z = array[offset + 2]!;
    return this;
  }
  toArray(array: number[] | Float64Array | Float32Array = [], offset = 0) {
    array[offset] = this.x;
    array[offset + 1] = this.y;
    array[offset + 2] = this.z;
    return array;
  }
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const smoothstep = (x: number, min: number, max: number) => {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
};

/** Contraintes géométriques normalisées ; distances dérivées du diamètre et de la longueur des brins. */
export const FIBER_CONTACT = {
  model: 'fiber-groom-v3',
  iterations: 8,
  contactPasses: 2,
  maxClump: 4,
  rootReach: 0.22,
  directionDot: 0.6,
  clumpStrength: 0.92,
  clearance: 1.05,
} as const;
/** Correctif numérique v3 : racine seule ancrée, correction bornée et arrêt sur le résidu réel. */
export const FIBER_CONTACT_DENSE = {
  model: 'fiber-contact-dense-v1',
  maxIterations: 128,
  maxStep: 0.5,
  relaxation: 1.25,
  // 1,05 × (1 − 0,045) = 1,00275 : la convergence conserve un jeu positif sur les rayons réels.
  residualRatio: 0.045,
  correctionEpsilon: 0.00125,
} as const;
export interface ContactFiber {
  points: THREE.Vector3[];
  radii: number[];
  /** Même œil et même rangée ; les sourcils ont un groupe distinct. */
  group: string;
  mascara: number[];
  dry: number[];
}
export interface ContactReport {
  candidates: number;
  contacts: number;
  groups: number;
  groupedFibers: number;
  maxGroup: number;
  maxCorrection: number;
  iterations: number;
  remainingContacts: number;
  maxPenetration: number;
  converged: boolean;
  backend?: 'wasm' | 'js';
}
export const emptyContactReport = (): ContactReport => ({
  candidates: 0,
  contacts: 0,
  groups: 0,
  groupedFibers: 0,
  maxGroup: 0,
  maxCorrection: 0,
  iterations: 0,
  remainingContacts: 0,
  maxPenetration: 0,
  converged: true,
});
type Capsule = {
  fiber: number;
  segment: number;
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};
const movable = (j: number) => (j > 0 ? 1 : 0);

/** Points les plus proches de deux segments fermés, y compris segments dégénérés et parallèles. */
export function closestSegments(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  const ux = b.x - a.x,
    uy = b.y - a.y,
    uz = b.z - a.z,
    vx = d.x - c.x,
    vy = d.y - c.y,
    vz = d.z - c.z;
  const wx = a.x - c.x,
    wy = a.y - c.y,
    wz = a.z - c.z;
  const aa = ux * ux + uy * uy + uz * uz,
    bb = ux * vx + uy * vy + uz * vz,
    cc = vx * vx + vy * vy + vz * vz;
  const dd = ux * wx + uy * wy + uz * wz,
    ee = vx * wx + vy * wy + vz * wz;
  let s = 0,
    t = 0;
  if (aa < 1e-30) t = cc > 1e-30 ? clamp(ee / cc, 0, 1) : 0;
  else if (cc < 1e-30) s = clamp(-dd / aa, 0, 1);
  else {
    const denominator = aa * cc - bb * bb;
    s = denominator > aa * cc * 1e-12 ? clamp((bb * ee - cc * dd) / denominator, 0, 1) : 0;
    t = (bb * s + ee) / cc;
    if (t < 0) {
      t = 0;
      s = clamp(-dd / aa, 0, 1);
    } else if (t > 1) {
      t = 1;
      s = clamp((bb - dd) / aa, 0, 1);
    }
  }
  const x = wx + s * ux - t * vx,
    y = wy + s * uy - t * vy,
    z = wz + s * uz - t * vz;
  return { s, t, x, y, z, distance: Math.sqrt(x * x + y * y + z * z) };
}

function length(points: THREE.Vector3[]) {
  let total = 0;
  for (let j = 1; j < points.length; j++) total += points[j]!.distanceTo(points[j - 1]!);
  return total;
}
function at(points: THREE.Vector3[], t: number) {
  const value = t * (points.length - 1),
    j = Math.min(points.length - 2, Math.floor(value));
  return points[j]!.clone().lerp(points[j + 1]!, value - j);
}
function coat(fiber: ContactFiber) {
  return fiber.mascara.reduce((s, value, j) => s + (j > 1 ? value : 0), 0) / Math.max(1, fiber.mascara.length - 2);
}

/** Petits groupes stables par proximité des racines. Aucun chaînage transitif en grande touffe. */
export function clumpGroups(fibers: ContactFiber[]) {
  const groups: number[][] = [],
    used = new Set<number>();
  const order = fibers
    .map((_, i) => i)
    .sort(
      (a, b) =>
        fibers[a]!.group.localeCompare(fibers[b]!.group) || fibers[a]!.points[0]!.x - fibers[b]!.points[0]!.x || a - b,
    );
  const lengths = fibers.map(f => length(f.points)),
    directions = fibers.map(f => f.points.at(-1)!.clone().sub(f.points[0]!).normalize());
  for (const i of order) {
    const source = fibers[i]!;
    if (used.has(i) || !source.group.includes('Eyelashes')) continue;
    const nearby = order
      .filter(
        j =>
          j !== i &&
          !used.has(j) &&
          fibers[j]!.group === source.group &&
          directions[i]!.dot(directions[j]!) > FIBER_CONTACT.directionDot,
      )
      .map(j => ({ j, d: source.points[0]!.distanceTo(fibers[j]!.points[0]!) }))
      .filter(({ j, d }) => d < Math.min(lengths[i]!, lengths[j]!) * FIBER_CONTACT.rootReach)
      .sort((a, b) => a.d - b.d || a.j - b.j)
      .slice(0, FIBER_CONTACT.maxClump - 1);
    const group = [i, ...nearby.map(item => item.j)];
    group.forEach(j => used.add(j));
    if (group.length > 1) groups.push(group);
  }
  return groups;
}

type Bounds = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
type Branch = Bounds & { left: number; right: number; ids: number[] };
type Neighbourhood = {
  capsules: Capsule[];
  pairs: Float64Array;
  pairBuffer: number[];
  sortBuffer: Float64Array;
  tree: Branch[];
  stack: number[];
};
const overlaps = (a: Bounds, b: Bounds) =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY && a.minZ <= b.maxZ && b.minZ <= a.maxZ;
function bounds(items: Bounds[], target: Bounds) {
  target.minX = target.minY = target.minZ = Infinity;
  target.maxX = target.maxY = target.maxZ = -Infinity;
  for (const item of items) {
    target.minX = Math.min(target.minX, item.minX);
    target.maxX = Math.max(target.maxX, item.maxX);
    target.minY = Math.min(target.minY, item.minY);
    target.maxY = Math.max(target.maxY, item.maxY);
    target.minZ = Math.min(target.minZ, item.minZ);
    target.maxZ = Math.max(target.maxZ, item.maxZ);
  }
}
function buildTree(capsules: Capsule[]) {
  const tree: Branch[] = [];
  const add = (ids: number[]): number => {
    const index = tree.length,
      branch: Branch = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0, left: -1, right: -1, ids };
    tree.push(branch);
    bounds(
      ids.map(i => capsules[i]!),
      branch,
    );
    if (ids.length > 8) {
      const x = branch.maxX - branch.minX,
        y = branch.maxY - branch.minY,
        z = branch.maxZ - branch.minZ;
      const axis = x >= y && x >= z ? 'X' : y >= z ? 'Y' : 'Z';
      const lo = `min${axis}` as 'minX' | 'minY' | 'minZ',
        hi = `max${axis}` as 'maxX' | 'maxY' | 'maxZ';
      ids.sort((a, b) => capsules[a]![lo] + capsules[a]![hi] - capsules[b]![lo] - capsules[b]![hi] || a - b);
      const middle = ids.length >>> 1;
      branch.left = add(ids.slice(0, middle));
      branch.right = add(ids.slice(middle));
      branch.ids = [];
    }
    return index;
  };
  add(capsules.map((_, i) => i));
  return tree;
}
function gather(fibers: ContactFiber[], previous?: Neighbourhood, active?: Uint8Array): Neighbourhood {
  const capsules: Capsule[] = previous?.capsules ?? [],
    pairBuffer = previous?.pairBuffer ?? [];
  // Le raccord d'implantation 0–1 est hors contacts ; le premier segment libre commence à 1.
  if (!previous)
    for (const [fiber, f] of fibers.entries())
      for (let j = 1; j < f.points.length - 1; j++) {
        capsules.push({
          fiber,
          segment: j,
          a: f.points[j]!,
          b: f.points[j + 1]!,
          radius: Math.max(f.radii[j]!, f.radii[j + 1]!) * FIBER_CONTACT.clearance,
          minX: 0,
          maxX: 0,
          minY: 0,
          maxY: 0,
          minZ: 0,
          maxZ: 0,
        });
      }
  for (const c of capsules) {
    const { a, b, radius } = c;
    c.minX = Math.min(a.x, b.x) - radius;
    c.maxX = Math.max(a.x, b.x) + radius;
    c.minY = Math.min(a.y, b.y) - radius;
    c.maxY = Math.max(a.y, b.y) + radius;
    c.minZ = Math.min(a.z, b.z) - radius;
    c.maxZ = Math.max(a.z, b.z) + radius;
  }
  const tree = previous?.tree ?? buildTree(capsules),
    stack = previous?.stack ?? [];
  // Topologie stable, boîtes remises à jour de bas en haut après chaque projection.
  if (previous)
    for (let i = tree.length - 1; i >= 0; i--) {
      const branch = tree[i]!;
      branch.minX = branch.minY = branch.minZ = Infinity;
      branch.maxX = branch.maxY = branch.maxZ = -Infinity;
      const ids = branch.ids;
      for (let j = 0; j < (branch.left < 0 ? ids.length : 2); j++) {
        const item = branch.left < 0 ? capsules[ids[j]!]! : tree[j ? branch.right : branch.left]!;
        branch.minX = Math.min(branch.minX, item.minX);
        branch.maxX = Math.max(branch.maxX, item.maxX);
        branch.minY = Math.min(branch.minY, item.minY);
        branch.maxY = Math.max(branch.maxY, item.maxY);
        branch.minZ = Math.min(branch.minZ, item.minZ);
        branch.maxZ = Math.max(branch.maxZ, item.maxZ);
      }
    }
  pairBuffer.length = 0;
  for (let id = 0; id < capsules.length; id++) {
    const a = capsules[id]!;
    if (active && !active[a.fiber]) continue;
    stack.push(0);
    while (stack.length) {
      const branch = tree[stack.pop()!]!;
      if (!overlaps(a, branch)) continue;
      if (branch.left >= 0) {
        stack.push(branch.left, branch.right);
        continue;
      }
      for (const other of branch.ids) {
        const b = capsules[other]!;
        // Chaque paire active/active une seule fois, y compris quand le plus petit ID est inactif.
        if (other <= id && (!active || active[b.fiber])) continue;
        if (a.fiber === b.fiber || !overlaps(a, b)) continue;
        pairBuffer.push(id < other ? id * capsules.length + other : other * capsules.length + id);
      }
    }
  }
  let sortBuffer = previous?.sortBuffer ?? new Float64Array(0);
  if (sortBuffer.length < pairBuffer.length) sortBuffer = new Float64Array(Math.ceil(pairBuffer.length * 1.5));
  sortBuffer.set(pairBuffer);
  // Tri numérique natif, mêmes identifiants stables, sans comparateur JS par paire.
  const pairs = sortBuffer.subarray(0, pairBuffer.length);
  pairs.sort();
  return { capsules, pairs, pairBuffer, sortBuffer, tree, stack };
}

function repel(a: Capsule, b: Capsule) {
  const reach = a.radius + b.radius;
  if (
    Math.max(a.a.x, a.b.x) + reach < Math.min(b.a.x, b.b.x) ||
    Math.max(b.a.x, b.b.x) + reach < Math.min(a.a.x, a.b.x) ||
    Math.max(a.a.y, a.b.y) + reach < Math.min(b.a.y, b.b.y) ||
    Math.max(b.a.y, b.b.y) + reach < Math.min(a.a.y, a.b.y) ||
    Math.max(a.a.z, a.b.z) + reach < Math.min(b.a.z, b.b.z) ||
    Math.max(b.a.z, b.b.z) + reach < Math.min(a.a.z, a.b.z)
  )
    return false;
  const hit = closestSegments(a.a, a.b, b.a, b.b);
  if (hit.distance >= reach * (1 - FIBER_CONTACT_DENSE.correctionEpsilon)) return false;
  const w0 = movable(a.segment) * (1 - hit.s),
    w1 = movable(a.segment + 1) * hit.s,
    w2 = movable(b.segment) * (1 - hit.t),
    w3 = movable(b.segment + 1) * hit.t;
  const denominator = w0 * (1 - hit.s) + w1 * hit.s + w2 * (1 - hit.t) + w3 * hit.t;
  if (denominator < 1e-12) return false;
  let nx = hit.x,
    ny = hit.y,
    nz = hit.z,
    distance = hit.distance;
  if (distance < reach * 1e-9) {
    // Croisement exact : normale déterministe, y compris pour deux brins parallèles.
    const u = a.b.clone().sub(a.a),
      v = b.b.clone().sub(b.a),
      normal = u.clone().cross(v);
    if (normal.lengthSq() < u.lengthSq() * v.lengthSq() * 1e-12) normal.set(-u.y, u.x, 0);
    if (normal.lengthSq() < 1e-30) normal.set(1, 0, 0);
    normal.normalize();
    nx = normal.x;
    ny = normal.y;
    nz = normal.z;
    distance = 1;
  }
  // Un point de contact très proche d'une extrémité ne doit pas produire un déplacement démesuré.
  const correction =
    Math.min(
      ((reach - hit.distance) * FIBER_CONTACT_DENSE.relaxation) / denominator,
      (reach * FIBER_CONTACT_DENSE.maxStep) / Math.max(w0, w1, w2, w3),
    ) / distance;
  a.a.x += nx * correction * w0;
  a.a.y += ny * correction * w0;
  a.a.z += nz * correction * w0;
  a.b.x += nx * correction * w1;
  a.b.y += ny * correction * w1;
  a.b.z += nz * correction * w1;
  b.a.x -= nx * correction * w2;
  b.a.y -= ny * correction * w2;
  b.a.z -= nz * correction * w2;
  b.b.x -= nx * correction * w3;
  b.b.y -= ny * correction * w3;
  b.b.z -= nz * correction * w3;
  return true;
}

/** Résolution déterministe depuis la pose coiffée, sans état dépendant de la cadence de rendu. */
export function solveFiberContacts(
  fibers: ContactFiber[],
  grouping?: number[][],
  backend: 'auto' | 'reference' = 'auto',
): ContactReport {
  const report = emptyContactReport();
  if (!fibers.length) return report;
  const base = fibers.map(f => f.points.map(p => p.clone())),
    lengths = base.map(points => points.slice(1).map((p, j) => p.distanceTo(points[j]!)));
  const coverage = fibers.map(coat),
    groups = grouping ?? clumpGroups(fibers);
  for (const group of groups) {
    const members = group.filter(i => coverage[i]! > 0.02);
    if (members.length < 2) continue;
    report.groups++;
    report.groupedFibers += members.length;
    report.maxGroup = Math.max(report.maxGroup, members.length);
    for (const i of members) {
      const f = fibers[i]!;
      for (let j = 2; j < f.points.length; j++) {
        const t = j / (f.points.length - 1),
          centre = new ContactVec3() as unknown as THREE.Vector3;
        let sum = 0,
          neighbours = 0;
        for (const k of members) {
          const weight = coverage[k]!;
          centre.addScaledVector(at(base[k]!, t), weight);
          sum += weight;
          if (k !== i) neighbours += weight;
        }
        centre.divideScalar(sum);
        const local = f.mascara[j]!,
          adhesion = Math.min(local, neighbours / (members.length - 1));
        const strength =
          FIBER_CONTACT.clumpStrength *
          smoothstep(adhesion, 0.02, 0.9) *
          smoothstep(t, 0.15, 0.88) *
          (0.85 + 0.15 * f.dry[j]!);
        f.points[j]!.lerp(centre, strength);
      }
    }
  }
  const accelerated = backend === 'auto' ? projectContactKernel(fibers, lengths) : null;
  if (accelerated) {
    Object.assign(report, accelerated);
    report.backend = 'wasm';
    for (const [i, f] of fibers.entries())
      for (let j = 1; j < f.points.length; j++)
        report.maxCorrection = Math.max(report.maxCorrection, f.points[j]!.distanceTo(base[i]![j]!));
    return report;
  }
  report.backend = 'js';
  const projectLengths = (active?: Uint8Array) => {
    for (const [i, f] of fibers.entries()) {
      if (active && !active[i]) continue;
      for (let j = 1; j < f.points.length; j++) {
        const point = f.points[j]!,
          previous = f.points[j - 1]!;
        const dx = point.x - previous.x,
          dy = point.y - previous.y,
          dz = point.z - previous.z,
          distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (distance > 1e-15) {
          const scale = lengths[i]![j - 1]! / distance;
          point.set(previous.x + dx * scale, previous.y + dy * scale, previous.z + dz * scale);
        }
      }
    }
  };
  projectLengths();
  let neighbourhood = gather(fibers);
  const inspect = () => {
    report.remainingContacts = 0;
    report.maxPenetration = 0;
    report.converged = true;
    for (const pair of neighbourhood.pairs) {
      const a = Math.floor(pair / neighbourhood.capsules.length),
        b = pair % neighbourhood.capsules.length;
      const x = neighbourhood.capsules[a]!,
        y = neighbourhood.capsules[b]!,
        reach = x.radius + y.radius;
      const distance = closestSegments(x.a, x.b, y.a, y.b).distance;
      report.maxPenetration = Math.max(report.maxPenetration, reach / FIBER_CONTACT.clearance - distance);
      if (distance < reach / FIBER_CONTACT.clearance) report.remainingContacts++;
      if (distance < reach * (1 - FIBER_CONTACT_DENSE.residualRatio)) report.converged = false;
    }
  };
  let globallyVerified = false;
  for (let iteration = 0; iteration < FIBER_CONTACT_DENSE.maxIterations; iteration++) {
    const { capsules, pairs } = neighbourhood;
    report.candidates += pairs.length;
    const moved = new Uint8Array(fibers.length);
    for (let pass = 0; pass < FIBER_CONTACT.contactPasses; pass++)
      for (const pair of pairs) {
        const a = capsules[Math.floor(pair / capsules.length)]!,
          b = capsules[pair % capsules.length]!;
        if (repel(a, b)) {
          report.contacts++;
          moved[a.fiber] = 1;
          moved[b.fiber] = 1;
        }
      }
    projectLengths(moved);
    report.iterations = iteration + 1;
    // Rechercher aussi les voisins créés par la remise à longueur, puis vérifier la pose vraiment rendue.
    neighbourhood = gather(fibers, neighbourhood, moved);
    inspect();
    if (report.iterations >= FIBER_CONTACT.iterations && report.converged) {
      // Un dernier contrôle global couvre aussi les brins devenus inactifs.
      neighbourhood = gather(fibers, neighbourhood);
      inspect();
      if (report.converged) {
        globallyVerified = true;
        break;
      }
    }
  }
  if (!globallyVerified) {
    neighbourhood = gather(fibers, neighbourhood);
    inspect();
  }
  for (const [i, f] of fibers.entries())
    for (let j = 1; j < f.points.length; j++)
      report.maxCorrection = Math.max(report.maxCorrection, f.points[j]!.distanceTo(base[i]![j]!));
  return report;
}
