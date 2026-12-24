import * as THREE from 'three/webgpu';
import { HAIR_ALPHA_TEST, hairCoverageAt, type HairCoverage } from './avatar-hair';
import { CLOSEST, boxDistance, closestOnTriangle, flatten, type ContactTree } from './contact-tree';
import { JEWELRY_JOINT, JEWELRY_SWING_LIMIT, type PendantSwing } from './jewelry-physics';

/** Enveloppes conservatrices en mètres natifs, hors du solveur de maquillage. */
export const JEWELRY_CONTACT_V1 = 'pendant-contact-v1';
export const JEWELRY_CONTACT_V2 = 'jewelry-contact-v2';
export const JEWELRY_CONTACT_V3 = 'jewelry-contact-v3';
/**
 * v4 (avec jewelry-pendulum-v5) : la première pose essayée est l'équilibre de gravité, puis les plus petites inclinaisons
 * autour de lui qui dégagent la peau, affinées entre deux paliers. Sans pose libre près de la verticale, la recherche v3
 * reprend à l'identique.
 */
export const JEWELRY_CONTACT = 'jewelry-contact-v4';
/** Case des candidats, en mètres natifs. */
const GRID = 0.0015,
  CENTRE = new Float64Array(3),
  RADIUS_STEP = 0.0005;
const CLEARANCE = 0.00035,
  SWAY_ANGLE = 0.045,
  CELL = 0.0008;
// hair-fibres-v1/v2 : décollement maximal 1,8 mm + rayon maximal 0,07 mm.
const FIBRE_MARGIN = 0.0019;
// Favoriser quelques degrés d'écartement avant d'immobiliser le bijou.
const POSE_DEGREES = [0, 3, 6, 10, 15, 22, 30, 40, 55, 70, 85];
const POSES = POSE_DEGREES.flatMap(degrees => [1, 0.5, 0].map(gain => ({ degrees, gain }))).sort(
  (a, b) => a.degrees + 12 * (1 - a.gain) - b.degrees - 12 * (1 - b.gain),
);
// v4 : la gravité d'abord. Inclinaison croissante, puis du balancement le plus libre au plus amorti.
const GRAVITY_POSES = [...POSES].sort((a, b) => a.degrees - b.degrees || b.gain - a.gain);
interface Face {
  triangle: THREE.Triangle;
  box: THREE.Box3;
  normal: THREE.Vector3;
  padding: number;
  indices: number[];
  pinned: number[];
  coverage?: { mask: HairCoverage; uv: THREE.Vector2[]; span: number };
}
interface Branch {
  box: THREE.Box3;
  children?: [Branch, Branch];
  faces?: Face[];
}
export interface ContactHair {
  root: THREE.Object3D;
  cards: readonly THREE.Mesh[];
  /** Cartes à éviter, si elles diffèrent de celles de la coupe : une coupe en mèches s'écarte d'elle-même. */
  contactCards?: readonly THREE.Mesh[];
  /** Densité de mèches autour d'un point du monde, de 0 à 1. */
  cushion?(point: THREE.Vector3): number;
  coverageMask?: HairCoverage;
  resetJewelryContact?(): void;
  setJewelryContact?(
    root: THREE.Object3D,
    probes: readonly ContactProbe[],
    skinDistance?: (point: THREE.Vector3) => number,
  ): void;
  advanceJewelryContact?(delta: number, speeds: ReadonlyMap<string, number>): void;
}
export interface ContactProbe {
  centre: THREE.Vector3;
  radius: number;
  group?: string;
  guard?: boolean;
}
interface Contact {
  skin: number;
  hair: number;
  hairSurface: number;
  root: number;
  rootEnergy: number;
  score: number;
  hairEnergy: number;
}
export interface PendantFit {
  rotation: THREE.Quaternion;
  gain: number;
  blocked: boolean;
  tiltDegrees: number;
  /** Résidu de l'enveloppe conservatrice, pas un motif de masquage. */
  contact?: Contact;
  damping?: number;
  swing?: PendantSwing;
}

/** Sphères couvrant l'arc entier, réutilisées par la réaction des mèches. */
export function pendantSweep(probes: readonly ContactProbe[], fit: PendantFit): ContactProbe[] {
  if (!fit.swing)
    return probes.map(p => ({
      centre: p.centre.clone().applyQuaternion(fit.rotation),
      radius: p.radius + p.centre.length() * SWAY_ANGLE * fit.gain,
    }));
  const {
      axis: [x, z],
      min,
      max,
    } = fit.swing,
    axis = new THREE.Vector3(x, 0, z),
    rotation = new THREE.Quaternion();
  const count = Math.max(1, Math.ceil((max - min) / 0.011)),
    step = (max - min) / count,
    result: ContactProbe[] = [];
  for (let i = 0; i < count; i++) {
    rotation.setFromAxisAngle(axis, min + (i + 0.5) * step).premultiply(fit.rotation);
    for (const probe of probes) {
      const lever = Math.sqrt(Math.max(0, probe.centre.lengthSq() - probe.centre.dot(axis) ** 2));
      result.push({
        centre: probe.centre.clone().applyQuaternion(rotation),
        radius: probe.radius + 2 * lever * Math.sin(step / 4),
      });
    }
  }
  // Protéger aussi la pose exacte de repos ; la couverture de tout l'arc ne suffit pas
  // à empêcher qu'une déviation déplace un petit résidu d'une sonde vers une autre.
  for (const probe of probes)
    result.push({ centre: probe.centre.clone().applyQuaternion(fit.rotation), radius: probe.radius, guard: true });
  return result;
}

function tree(faces: Face[]): Branch {
  const axes = ['x', 'y', 'z'] as const,
    low = axes.map(axis => Float64Array.from(faces, f => f.box.min[axis])),
    high = axes.map(axis => Float64Array.from(faces, f => f.box.max[axis]));
  const split = (ids: Uint32Array): Branch => {
    const box = new THREE.Box3(),
      min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < 3; j++) {
      const lo = low[j]!,
        hi = high[j]!;
      for (const i of ids) {
        if (lo[i]! < min[j]!) min[j] = lo[i]!;
        if (hi[i]! > max[j]!) max[j] = hi[i]!;
      }
    }
    box.min.fromArray(min);
    box.max.fromArray(max);
    if (ids.length <= 8) return { box, faces: Array.from(ids, i => faces[i]!) };
    const size = box.getSize(new THREE.Vector3()),
      axis = size.x > size.y && size.x > size.z ? 0 : size.y > size.z ? 1 : 2,
      lo = low[axis]!,
      hi = high[axis]!;
    ids.sort((a, b) => lo[a]! + hi[a]! - lo[b]! - hi[b]!);
    const half = Math.floor(ids.length / 2);
    return { box, children: [split(ids.subarray(0, half)), split(ids.subarray(half))] };
  };
  return split(Uint32Array.from(faces, (_, i) => i));
}
function facesFor(
  meshes: readonly THREE.Mesh[],
  root: THREE.Object3D,
  region: THREE.Box3,
  hair: boolean,
  mask?: HairCoverage,
) {
  const faces: Face[] = [],
    inverse = root.matrixWorld.clone().invert(),
    delta = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const matrix = inverse.clone().multiply(mesh.matrixWorld),
      scale = matrix.getMaxScaleOnAxis();
    const g = mesh.geometry,
      p = g.getAttribute('position'),
      index = g.index,
      morphs = hair ? (g.morphAttributes.position ?? []) : [];
    const paddingAt = (i: number) => {
      let bound = hair ? FIBRE_MARGIN * Math.max(1, scale) : 0;
      for (const morph of morphs) bound += delta.fromBufferAttribute(morph, i).length() * scale;
      return bound;
    };
    for (let start = 0, count = index?.count ?? p.count; start < count; start += 3) {
      const ids = [0, 1, 2].map(j => (index ? index.getX(start + j) : start + j));
      const points = ids.map(i => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(matrix));
      const padding = Math.max(...ids.map(paddingAt));
      const box = new THREE.Box3().setFromPoints(points).expandByScalar(padding);
      if (hair && !box.intersectsBox(region)) continue;
      const triangle = new THREE.Triangle(points[0]!, points[1]!, points[2]!),
        normal = triangle.getNormal(new THREE.Vector3());
      const uv = g.getAttribute('uv');
      const coverage =
        mask && uv
          ? {
              mask,
              uv: ids.map(i => new THREE.Vector2(uv.getX(i), uv.getY(i))),
              span: Math.max(
                triangle.a.distanceTo(triangle.b),
                triangle.b.distanceTo(triangle.c),
                triangle.c.distanceTo(triangle.a),
                1e-6,
              ),
            }
          : undefined;
      const pinned = ids.map(i =>
        Number(hair && morphs.every(m => m.getX(i) === 0 && m.getY(i) === 0 && m.getZ(i) === 0)),
      );
      if (normal.lengthSq() > 0.5) faces.push({ triangle, normal, box, padding, indices: ids, pinned, coverage });
    }
  }
  return faces;
}

/** Chaque sphère couvre des triangles entiers, pas seulement quelques sommets. */
export function pendantProbes(geometry: THREE.BufferGeometry): ContactProbe[] {
  const p = geometry.getAttribute('position'),
    index = geometry.index,
    buckets = new Map<string, ContactProbe>();
  const add = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, depth = 0) => {
    const edges = [a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)];
    const largest = Math.max(...edges);
    if (largest > CELL * CELL * 4 && depth < 12) {
      if (edges[0] === largest) {
        const m = a.clone().add(b).multiplyScalar(0.5);
        add(a, m, c, depth + 1);
        add(m, b, c, depth + 1);
      } else if (edges[1] === largest) {
        const m = b.clone().add(c).multiplyScalar(0.5);
        add(a, b, m, depth + 1);
        add(a, m, c, depth + 1);
      } else {
        const m = c.clone().add(a).multiplyScalar(0.5);
        add(a, b, m, depth + 1);
        add(m, b, c, depth + 1);
      }
      return;
    }
    const centre = a
      .clone()
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3);
    const key = [centre.x, centre.y, centre.z].map(v => Math.floor(v / CELL)).join(',');
    let probe = buckets.get(key);
    if (!probe) {
      probe = { centre, radius: 0 };
      buckets.set(key, probe);
    }
    probe.radius = Math.max(
      probe.radius,
      probe.centre.distanceTo(a),
      probe.centre.distanceTo(b),
      probe.centre.distanceTo(c),
    );
  };
  for (let i = 0, count = index?.count ?? p.count; i < count; i += 3) {
    const vertices = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(i + j) : i + j));
    add(vertices[0]!, vertices[1]!, vertices[2]!);
  }
  // Les sondes touchant les 1,5 mm autour du pivot appartiennent au raccord.
  return [...buckets.values()].filter(probe => probe.centre.length() - probe.radius > 0.0015);
}

export class JewelryCollision {
  private skinBranch: Branch | null = null;
  private skinTree: ContactTree<Face> | null = null;
  private hairTree: ContactTree<Face> | null = null;
  /** Dernier triangle trouvé : borne de départ de la recherche suivante, jamais son résultat. */
  private nearFace = 0;
  /** Candidats par petite case, remplis à la demande : les essais de pose reviennent sans cesse aux mêmes endroits. */
  private skinCells = new Map<
    number,
    { faces: Int32Array; /** Distance du centre à la peau si toute la case est dehors, sinon -∞. */ outside: number }
  >();
  private hairCells = new Map<number, Int32Array>();
  private best = 0;
  private bestSign = 1;
  /** Sonde qui a écarté la pose précédente, essayée en premier : l'ordre ne change pas une conjonction. */
  private witness = 0;
  /** Géométries lues par le dernier `rebuild`, pour ne pas refaire un arbre identique. */
  private sources = new Map<THREE.Mesh, { matrix: THREE.Matrix4; positions: Float32Array; parts: unknown[] }>();
  private hairKey: unknown[] = [];
  private region = new THREE.Box3();
  private revision = 0;
  private fits = new WeakMap<THREE.Mesh, { key: unknown[]; fit: PendantFit }>();
  private closest = new THREE.Vector3();
  private point = new THREE.Vector3();
  private toRoot = new THREE.Matrix4();
  private euler = new THREE.Euler();
  private rotation = new THREE.Quaternion();
  private skinFaces: Face[] = [];
  private skinGeometry: THREE.BufferGeometry | null = null;
  private barycentric = new THREE.Vector3();
  private coverageUV = new THREE.Vector2();
  private coverageSample = new THREE.Vector2();
  lastBuildMs = 0;
  rebuild(root: THREE.Object3D, skin: THREE.Mesh, hair: ContactHair | null, anchors: readonly THREE.Vector3[]) {
    const started = performance.now();
    root.updateWorldMatrix(true, true);
    const region = new THREE.Box3().setFromPoints([...anchors]).expandByScalar(0.075);
    const skinSame = this.unchanged(skin, root),
      refittable = this.skinBranch && this.skinGeometry === skin.geometry;
    if (refittable && !skinSame) {
      const matrix = root.matrixWorld.clone().invert().multiply(skin.matrixWorld),
        p = skin.geometry.getAttribute('position');
      for (const face of this.skinFaces) {
        face.triangle.a.fromBufferAttribute(p, face.indices[0]!).applyMatrix4(matrix);
        face.triangle.b.fromBufferAttribute(p, face.indices[1]!).applyMatrix4(matrix);
        face.triangle.c.fromBufferAttribute(p, face.indices[2]!).applyMatrix4(matrix);
        face.box
          .makeEmpty()
          .expandByPoint(face.triangle.a)
          .expandByPoint(face.triangle.b)
          .expandByPoint(face.triangle.c);
        face.triangle.getNormal(face.normal);
      }
      const refit = (branch: Branch) => {
        branch.box.makeEmpty();
        if (branch.children)
          for (const child of branch.children) {
            refit(child);
            branch.box.union(child.box);
          }
        else for (const face of branch.faces!) branch.box.union(face.box);
      };
      refit(this.skinBranch!);
    } else if (!refittable) {
      this.skinFaces = facesFor([skin], root, region, false);
      this.skinGeometry = skin.geometry;
      this.skinBranch = tree(this.skinFaces.slice());
    }
    const skinStale = !refittable || !skinSame;
    if (skinStale) {
      this.skinTree = flatten(this.skinBranch!);
      this.nearFace = 0;
      this.skinCells.clear();
    }
    // Enveloppe de toutes les flexions signées : pas de reconstruction à chaque frame.
    // La couverture alpha retire les trous ; la réserve de flexion reste conservatrice.
    const cards = hair?.contactCards ?? hair?.cards ?? [];
    const hairKey = cards.length ? [hair!.coverageMask, ...cards] : [];
    let hairSame =
      hairKey.length === this.hairKey.length &&
      hairKey.every((value, i) => value === this.hairKey[i]) &&
      region.equals(this.region);
    for (const card of cards) {
      card.updateWorldMatrix(true, false);
      if (!this.unchanged(card, root)) hairSame = false;
    }
    if (!hairSame) {
      const faces = cards.length ? facesFor(cards, root, region, true, hair!.coverageMask) : null;
      this.hairTree = faces ? flatten(tree(faces)) : null;
      this.hairKey = hairKey;
      this.region.copy(region);
      this.hairCells.clear();
    }
    for (const mesh of this.sources.keys()) if (mesh !== skin && !cards.includes(mesh)) this.sources.delete(mesh);
    if (skinStale || !hairSame) this.revision++;
    this.lastBuildMs = performance.now() - started;
  }
  /** Vrai si cette géométrie a déjà été lue, valeur par valeur (le retour au repos des mèches relève seulement la version). */
  private unchanged(mesh: THREE.Mesh, root: THREE.Object3D) {
    const g = mesh.geometry,
      matrix = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld),
      positions = g.getAttribute('position').array as Float32Array,
      uv = g.getAttribute('uv');
    const parts = [
      g,
      g.index,
      g.index && 'version' in g.index ? g.index.version : 0,
      uv,
      uv && 'version' in uv ? uv.version : 0,
      ...(g.morphAttributes.position ?? []).flatMap(morph => [morph, 'version' in morph ? morph.version : 0]),
    ];
    const old = this.sources.get(mesh);
    if (
      old &&
      old.matrix.equals(matrix) &&
      old.positions.length === positions.length &&
      old.parts.length === parts.length &&
      old.parts.every((part, i) => part === parts[i])
    ) {
      let i = 0;
      while (i < positions.length && old.positions[i] === positions[i]) i++;
      if (i === positions.length) return true;
    }
    this.sources.set(mesh, { matrix, positions: positions.slice(), parts });
    return false;
  }
  private nearest(tree: ContactTree<Face>, n: number, x: number, y: number, z: number) {
    if (boxDistance(tree.boxes, n * 6, x, y, z) > this.best) return;
    const right = tree.right[n]!;
    if (right) {
      if (boxDistance(tree.boxes, (n + 1) * 6, x, y, z) < boxDistance(tree.boxes, right * 6, x, y, z)) {
        this.nearest(tree, n + 1, x, y, z);
        this.nearest(tree, right, x, y, z);
      } else {
        this.nearest(tree, right, x, y, z);
        this.nearest(tree, n + 1, x, y, z);
      }
      return;
    }
    for (let f = tree.start[n]!; f < tree.end[n]!; f++) {
      // Petite marge : le point calculé peut sortir de sa boîte d'un arrondi.
      if (boxDistance(tree.faceBoxes, f * 6, x, y, z) > this.best * (1 + 1e-9) + 1e-24) continue;
      closestOnTriangle(tree.triangles, f * 15, x, y, z);
      const dx = x - CLOSEST[0]!,
        dy = y - CLOSEST[1]!,
        dz = z - CLOSEST[2]!,
        distance = dx * dx + dy * dy + dz * dz;
      if (distance < this.best) {
        const normal = tree.faces[f]!.normal;
        this.best = distance;
        this.nearFace = f;
        this.bestSign = dx * normal.x + dy * normal.y + dz * normal.z < 0 ? -1 : 1;
      }
    }
  }
  private cellCentre(point: THREE.Vector3) {
    const i = Math.floor(point.x / GRID),
      j = Math.floor(point.y / GRID),
      k = Math.floor(point.z / GRID);
    CENTRE[0] = (i + 0.5) * GRID;
    CENTRE[1] = (j + 0.5) * GRID;
    CENTRE[2] = (k + 0.5) * GRID;
    // ±4 m autour de l'origine native à ce pas : aucune collision de clé.
    return ((i + 4096) * 8192 + (j + 4096)) * 8192 + (k + 4096);
  }
  /** Les triangles qui peuvent être les plus proches d'un point de la case : à moins de deux demi-diagonales du meilleur. */
  private skinCell(tree: ContactTree<Face>, point: THREE.Vector3) {
    const key = this.cellCentre(point);
    let cell = this.skinCells.get(key);
    if (cell) return cell;
    const [x, y, z] = CENTRE as unknown as [number, number, number],
      found: number[] = [];
    this.searchNearest(tree, x, y, z);
    const centre = Math.sqrt(this.best);
    let outside = centre;
    const limit = (centre + GRID * 1.7321) ** 2 * (1 + 1e-6);
    for (let n = 0; n < tree.count;) {
      if (boxDistance(tree.boxes, n * 6, x, y, z) > limit) {
        n = tree.skip[n]!;
        continue;
      }
      if (!tree.right[n])
        for (let f = tree.start[n]!; f < tree.end[n]!; f++) {
          if (boxDistance(tree.faceBoxes, f * 6, x, y, z) > limit) continue;
          closestOnTriangle(tree.triangles, f * 15, x, y, z);
          const dx = x - CLOSEST[0]!,
            dy = y - CLOSEST[1]!,
            dz = z - CLOSEST[2]!;
          if (dx * dx + dy * dy + dz * dz > limit) continue;
          found.push(f);
          // Le signe vient du côté de la face la plus proche : certain seulement si la case entière est du bon côté de chacune.
          const {
            normal,
            triangle: { a },
          } = tree.faces[f]!;
          if ((x - a.x) * normal.x + (y - a.y) * normal.y + (z - a.z) * normal.z < GRID * 0.86603 + 1e-7)
            outside = -Infinity;
        }
      n++;
    }
    if (this.skinCells.size > 60000) this.skinCells.clear();
    this.skinCells.set(key, (cell = { faces: Int32Array.from(found), outside: outside - 1e-9 }));
    return cell;
  }
  private searchNearest(tree: ContactTree<Face>, x: number, y: number, z: number) {
    closestOnTriangle(tree.triangles, this.nearFace * 15, x, y, z);
    const dx = x - CLOSEST[0]!,
      dy = y - CLOSEST[1]!,
      dz = z - CLOSEST[2]!;
    this.best = (dx * dx + dy * dy + dz * dz) * (1 + 1e-9) + 1e-24;
    this.bestSign = 1;
    this.nearest(tree, 0, x, y, z);
  }
  private skinDistance(point: THREE.Vector3) {
    const tree = this.skinTree,
      { x, y, z } = point;
    if (!tree?.faces.length) return Infinity;
    const cell = this.skinCell(tree, point).faces;
    let best = Infinity,
      sign = 1,
      tie = false;
    for (let i = 0; i < cell.length; i++) {
      const f = cell[i]!;
      if (boxDistance(tree.faceBoxes, f * 6, x, y, z) > best * (1 + 1e-9) + 1e-24) continue;
      closestOnTriangle(tree.triangles, f * 15, x, y, z);
      const dx = x - CLOSEST[0]!,
        dy = y - CLOSEST[1]!,
        dz = z - CLOSEST[2]!,
        distance = dx * dx + dy * dy + dz * dz;
      if (distance > best) continue;
      const normal = tree.faces[f]!.normal,
        side = dx * normal.x + dy * normal.y + dz * normal.z < 0 ? -1 : 1;
      if (distance < best) {
        best = distance;
        sign = side;
        tie = false;
      } else if (side !== sign) tie = true;
    }
    if (!tie) return Math.sqrt(best) * sign;
    // Arête partagée par deux faces de côtés opposés : l'ordre de visite de l'arbre décide, comme avant.
    this.searchNearest(tree, x, y, z);
    return Math.sqrt(this.best) * this.bestSign;
  }
  /** `skinDistance(point) < radius`, sans la distance exacte quand la case suffit à répondre. */
  private skinWithin(point: THREE.Vector3, radius: number) {
    const tree = this.skinTree;
    if (!tree?.faces.length) return false;
    const { outside } = this.skinCell(tree, point),
      dx = point.x - CENTRE[0]!,
      dy = point.y - CENTRE[1]!,
      dz = point.z - CENTRE[2]!;
    if (outside - Math.sqrt(dx * dx + dy * dy + dz * dz) > radius + 1e-9) return false;
    return this.skinDistance(point) < radius;
  }
  distanceToSkin(point: THREE.Vector3) {
    return this.skinDistance(point);
  }
  /** Mèches dont l'enveloppe peut toucher une sphère de ce rayon centrée dans la case, les plus engagées d'abord. */
  private hairCell(tree: ContactTree<Face>, point: THREE.Vector3, radius: number) {
    const step = Math.ceil(radius / RADIUS_STEP),
      key = this.cellCentre(point) * 64 + step;
    // Rayon hors gabarit : recherche complète sans rangement.
    let cell = step < 64 ? this.hairCells.get(key) : undefined;
    if (cell) return cell;
    const [x, y, z] = CENTRE as unknown as [number, number, number],
      reach = step * RADIUS_STEP + GRID * 0.86603 + 1e-9,
      limit = reach * reach,
      found: { f: number; gap: number }[] = [];
    for (let n = 0; n < tree.count;) {
      if (boxDistance(tree.boxes, n * 6, x, y, z) > limit) {
        n = tree.skip[n]!;
        continue;
      }
      if (!tree.right[n])
        for (let f = tree.start[n]!; f < tree.end[n]!; f++) {
          if (boxDistance(tree.faceBoxes, f * 6, x, y, z) > limit) continue;
          closestOnTriangle(tree.triangles, f * 15, x, y, z);
          const dx = x - CLOSEST[0]!,
            dy = y - CLOSEST[1]!,
            dz = z - CLOSEST[2]!,
            gap = Math.sqrt(dx * dx + dy * dy + dz * dz) - tree.faces[f]!.padding;
          if (gap <= reach) found.push({ f, gap });
        }
      n++;
    }
    cell = Int32Array.from(
      found.sort((a, b) => a.gap - b.gap),
      item => item.f,
    );
    if (step < 64) {
      if (this.hairCells.size > 60000) this.hairCells.clear();
      this.hairCells.set(key, cell);
    }
    return cell;
  }
  private hairIntersects(point: THREE.Vector3, radius: number) {
    const tree = this.hairTree;
    if (!tree) return false;
    const { x, y, z } = point,
      limit = radius * radius;
    for (const f of this.hairCell(tree, point, radius)) {
      if (boxDistance(tree.faceBoxes, f * 6, x, y, z) > limit * (1 + 1e-9)) continue;
      closestOnTriangle(tree.triangles, f * 15, x, y, z);
      const face = tree.faces[f]!,
        dx = x - CLOSEST[0]!,
        dy = y - CLOSEST[1]!,
        dz = z - CLOSEST[2]!;
      if (dx * dx + dy * dy + dz * dz < (radius + face.padding) ** 2 && this.covered(face, radius)) return true;
    }
    return false;
  }
  private covered(face: Face, radius: number) {
    if (!face.coverage) return true;
    const { mask, uv, span } = face.coverage;
    this.closest.fromArray(CLOSEST);
    face.triangle.getBarycoord(this.closest, this.barycentric);
    this.coverageUV.set(0, 0);
    for (let i = 0; i < 3; i++) this.coverageUV.addScaledVector(uv[i]!, this.barycentric.getComponent(i));
    if (hairCoverageAt(mask, this.coverageUV) > HAIR_ALPHA_TEST) return true;
    // Échantillonner aussi le voisinage du contact pour ne pas traverser une fibre située à côté du centre.
    for (let i = 1; i < 3; i++)
      for (const sign of [-1, 1]) {
        this.coverageSample
          .subVectors(uv[i]!, uv[0]!)
          .multiplyScalar((sign * radius) / span)
          .add(this.coverageUV);
        if (hairCoverageAt(mask, this.coverageSample) > HAIR_ALPHA_TEST) return true;
      }
    return false;
  }
  private hairDepth(point: THREE.Vector3, radius: number) {
    let envelope = 0,
      surface = 0,
      root = 0;
    const tree = this.hairTree,
      { x, y, z } = point,
      limit = radius * radius;
    if (tree)
      for (const f of this.hairCell(tree, point, radius)) {
        const face = tree.faces[f]!,
          near = boxDistance(tree.faceBoxes, f * 6, x, y, z);
        if (near > limit) continue;
        // Hors de la boîte élargie de `padding`, la carte est au moins à `padding` de plus : rien à apprendre d'elle ?
        if (near > 0) {
          const least = (Math.sqrt(near) + face.padding) * (1 - 1e-9);
          if (radius + face.padding - least <= envelope && radius - least <= root) continue;
        }
        closestOnTriangle(tree.triangles, f * 15, x, y, z);
        const dx = x - CLOSEST[0]!,
          dy = y - CLOSEST[1]!,
          dz = z - CLOSEST[2]!,
          distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (radius + face.padding - distance <= envelope && radius - distance <= surface && radius - distance <= root)
          continue;
        if (!this.covered(face, radius)) continue;
        envelope = Math.max(envelope, radius + face.padding - distance);
        surface = Math.max(surface, radius - distance);
        this.closest.fromArray(CLOSEST);
        face.triangle.getBarycoord(this.closest, this.barycentric);
        const fixed = face.pinned.reduce((sum, pinned, i) => sum + pinned * this.barycentric.getComponent(i), 0);
        root = Math.max(root, (radius - distance) * fixed);
      }
    return { envelope, surface, root };
  }
  /** Coût de contact continu : peau prioritaire, cartes ensuite, réserve de flexion souple. */
  measure(
    probes: readonly ContactProbe[],
    carrier: THREE.Matrix4,
    pivot: THREE.Vector3,
    scale: number,
    rotation: THREE.Quaternion,
    gain = 0,
  ): Contact {
    return this.sum(probes, carrier, pivot, scale, rotation, gain);
  }
  /** Somme dans l'ordre des sondes ; `lost` interrompt un essai déjà perdant (chaque terme ne fait que croître). */
  private attempt(
    probes: readonly ContactProbe[],
    pivot: THREE.Vector3,
    scale: number,
    rotation: THREE.Quaternion,
    lost: (c: Contact) => boolean,
  ) {
    return this.sum(probes, this.toRoot, pivot, scale, rotation, 0, lost);
  }
  private sum(
    probes: readonly ContactProbe[],
    carrier: THREE.Matrix4,
    pivot: THREE.Vector3,
    scale: number,
    rotation: THREE.Quaternion,
    gain: number,
  ): Contact;
  private sum(
    probes: readonly ContactProbe[],
    carrier: THREE.Matrix4,
    pivot: THREE.Vector3,
    scale: number,
    rotation: THREE.Quaternion,
    gain: number,
    lost: (c: Contact) => boolean,
  ): Contact | null;
  private sum(
    probes: readonly ContactProbe[],
    carrier: THREE.Matrix4,
    pivot: THREE.Vector3,
    scale: number,
    rotation: THREE.Quaternion,
    gain: number,
    lost?: (c: Contact) => boolean,
  ): Contact | null {
    let skin = 0,
      hair = 0,
      hairSurface = 0,
      root = 0,
      rootEnergy = 0,
      energy = 0,
      hairEnergy = 0;
    const total = (): Contact => ({
      skin,
      hair,
      hairSurface,
      root,
      hairEnergy: hairEnergy / Math.max(1, probes.length),
      rootEnergy: rootEnergy / Math.max(1, probes.length),
      score: energy / Math.max(1, probes.length) + 10000 * skin * skin + 100 * hairSurface * hairSurface + hair * hair,
    });
    for (const probe of probes) {
      this.point.copy(probe.centre).applyQuaternion(rotation).add(pivot).applyMatrix4(carrier);
      const radius = scale * (probe.radius + probe.centre.length() * SWAY_ANGLE * gain) + CLEARANCE;
      const depth = this.skinWithin(this.point, radius) ? radius - this.skinDistance(this.point) : 0,
        h = this.hairDepth(this.point, radius);
      skin = Math.max(skin, depth);
      hair = Math.max(hair, h.envelope);
      hairSurface = Math.max(hairSurface, h.surface);
      root = Math.max(root, h.root);
      rootEnergy += h.root * h.root;
      hairEnergy += h.surface * h.surface;
      energy += 10000 * depth * depth + 100 * h.surface * h.surface + h.envelope * h.envelope;
      if (lost?.(total())) return null;
    }
    return total();
  }
  /** Vérifie toute l'enveloppe du balancement autour de la pose choisie. */
  clear(
    probes: readonly ContactProbe[],
    carrier: THREE.Matrix4,
    pivot: THREE.Vector3,
    scale: number,
    rotation: THREE.Quaternion,
    gain: number,
  ) {
    for (let k = 0; k < probes.length; k++) {
      const i = (this.witness + k) % probes.length,
        probe = probes[i]!;
      this.point.copy(probe.centre).applyQuaternion(rotation).add(pivot).applyMatrix4(carrier);
      const radius = scale * (probe.radius + probe.centre.length() * SWAY_ANGLE * gain) + CLEARANCE;
      if (this.skinWithin(this.point, radius) || this.hairIntersects(this.point, radius)) {
        this.witness = i;
        return false;
      }
    }
    return true;
  }
  /** `measure(...)` passerait-il sous ces plafonds ? Chaque maximum ne fait que croître : la première sonde en trop suffit. */
  private within(
    probes: readonly ContactProbe[],
    pivot: THREE.Vector3,
    scale: number,
    rotation: THREE.Quaternion,
    limit: { skin: number; root: number; hairSurface: number },
  ) {
    for (let k = 0; k < probes.length; k++) {
      const i = (this.witness + k) % probes.length,
        probe = probes[i]!;
      this.point.copy(probe.centre).applyQuaternion(rotation).add(pivot).applyMatrix4(this.toRoot);
      // oxlint-disable-next-line oxc/erasing-op -- sway term kept in the formula but switched off
      const radius = scale * (probe.radius + probe.centre.length() * SWAY_ANGLE * 0) + CLEARANCE;
      if (this.skinWithin(this.point, radius) && !(radius - this.skinDistance(this.point) < limit.skin)) {
        this.witness = i;
        return false;
      }
      const h = this.hairDepth(this.point, radius);
      if (!(h.root <= limit.root && h.surface <= limit.hairSurface)) {
        this.witness = i;
        return false;
      }
    }
    return true;
  }
  /** Même pièce, même monture, mêmes obstacles : la pose déjà trouvée reste la réponse. */
  private remember<T extends PendantFit>(
    pendant: THREE.Mesh,
    carrier: THREE.Mesh,
    root: THREE.Object3D,
    inputs: unknown[],
    compute: () => T,
  ): T {
    const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(carrier.matrixWorld);
    const key = [this.revision, ...toRoot.elements, ...pendant.position.toArray(), ...inputs],
      old = this.fits.get(pendant);
    const fit =
      old && old.key.length === key.length && old.key.every((value, i) => Object.is(value, key[i]))
        ? (old.fit as T)
        : compute();
    if (fit !== old?.fit) this.fits.set(pendant, { key, fit });
    return { ...fit, rotation: fit.rotation.clone() };
  }
  fit(
    root: THREE.Object3D,
    carrier: THREE.Mesh,
    pendant: THREE.Mesh,
    probes: readonly ContactProbe[],
    animated = true,
    model: typeof JEWELRY_CONTACT | typeof JEWELRY_CONTACT_V3 | typeof JEWELRY_CONTACT_V2 = JEWELRY_CONTACT,
    gravity?: THREE.Quaternion,
  ): PendantFit {
    return this.remember(pendant, carrier, root, ['fit', probes, animated, model, ...(gravity?.toArray() ?? [])], () =>
      this.findFit(root, carrier, pendant, probes, animated, model, gravity),
    );
  }
  private findFit(
    root: THREE.Object3D,
    carrier: THREE.Mesh,
    pendant: THREE.Mesh,
    probes: readonly ContactProbe[],
    animated: boolean,
    model: typeof JEWELRY_CONTACT | typeof JEWELRY_CONTACT_V3 | typeof JEWELRY_CONTACT_V2,
    gravity?: THREE.Quaternion,
  ): PendantFit {
    this.toRoot.copy(root.matrixWorld).invert().multiply(carrier.matrixWorld);
    const scale = this.toRoot.getMaxScaleOnAxis();
    if (model === JEWELRY_CONTACT && gravity) {
      // Au repos, la pendante ne s'écarte de la verticale que de l'inclinaison nécessaire pour dégager la peau
      // (enveloppe statique, affinée entre deux paliers) ; son balancement garde ensuite la liberté qui passe.
      const pose = (degrees: number, direction: number) => {
        const a = THREE.MathUtils.degToRad(degrees);
        return this.rotation
          .copy(gravity)
          .multiply(
            new THREE.Quaternion().setFromEuler(this.euler.set(-a * Math.cos(direction), 0, a * Math.sin(direction))),
          );
      };
      for (const { degrees, gain } of GRAVITY_POSES) {
        if (!animated && gain !== 0) continue;
        for (const direction of degrees === 0
          ? [0]
          : [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]) {
          if (!this.clear(probes, this.toRoot, pendant.position, scale, pose(degrees, direction), gain)) continue;
          let tilt = degrees;
          if (degrees > 0) {
            let low = POSE_DEGREES[POSE_DEGREES.indexOf(degrees) - 1]!,
              high = degrees;
            for (let i = 0; i < 7; i++) {
              const middle = (low + high) / 2;
              if (this.clear(probes, this.toRoot, pendant.position, scale, pose(middle, direction), 0)) high = middle;
              else low = middle;
            }
            tilt = high;
            pose(high, direction);
          }
          const freedom =
            [1, 0.5, 0].find(
              g =>
                g <= gain &&
                (!animated ? g === 0 : true) &&
                this.clear(probes, this.toRoot, pendant.position, scale, this.rotation, g),
            ) ?? 0;
          return this.directionalSwing(
            { rotation: this.rotation.clone(), gain: freedom, blocked: false, tiltDegrees: tilt },
            pendant,
            probes,
            scale,
            animated,
          );
        }
      }
    }
    for (const { degrees, gain } of POSES) {
      if (!animated && gain !== 0) continue;
      for (const direction of degrees === 0
        ? [0]
        : [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]) {
        const angle = THREE.MathUtils.degToRad(degrees);
        this.rotation.setFromEuler(this.euler.set(-angle * Math.cos(direction), 0, angle * Math.sin(direction)));
        if (this.clear(probes, this.toRoot, pendant.position, scale, this.rotation, gain)) {
          const fit = { rotation: this.rotation.clone(), gain, blocked: false, tiltDegrees: degrees };
          return model === JEWELRY_CONTACT_V2 ? fit : this.directionalSwing(fit, pendant, probes, scale, animated);
        }
      }
    }
    const previous = this.constrainedFit(pendant, probes, scale, animated);
    return model === JEWELRY_CONTACT_V2
      ? previous
      : this.directionalSwing(
          this.rootFit(previous, pendant, probes, scale, animated),
          pendant,
          probes,
          scale,
          animated,
        );
  }
  /**
   * jewelry-joint-v1 : pose d'un corps suspendu par une charnière. La peau est un obstacle ferme ; les cheveux pèsent
   * comme un appui souple, en concurrence avec la gravité : ils écartent la pièce, sans la tenir à l'horizontale.
   */
  hangFit(
    root: THREE.Object3D,
    carrier: THREE.Mesh,
    pendant: THREE.Mesh,
    probes: readonly ContactProbe[],
    gravity: THREE.Quaternion,
    limit: number,
    loss: number,
    reach = 0,
  ): PendantFit & { limit: number } {
    return this.remember(pendant, carrier, root, ['hang', probes, limit, loss, reach, ...gravity.toArray()], () =>
      this.findHang(root, carrier, pendant, probes, gravity, limit, loss, reach),
    );
  }
  private findHang(
    root: THREE.Object3D,
    carrier: THREE.Mesh,
    pendant: THREE.Mesh,
    probes: readonly ContactProbe[],
    gravity: THREE.Quaternion,
    limit: number,
    loss: number,
    reach: number,
  ): PendantFit & { limit: number } {
    this.toRoot.copy(root.matrixWorld).invert().multiply(carrier.matrixWorld);
    const scale = this.toRoot.getMaxScaleOnAxis(),
      pivot = pendant.position;
    // `reach` : débattement de la pièce qui porte la charnière.
    const points = reach ? probes.map(probe => ({ centre: probe.centre, radius: probe.radius + reach })) : probes;
    const tilt = new THREE.Quaternion(),
      candidate = new THREE.Quaternion();
    const at = (degrees: number, direction: number) => {
      const a = THREE.MathUtils.degToRad(degrees);
      return candidate
        .copy(gravity)
        .multiply(tilt.setFromEuler(this.euler.set(-a * Math.cos(direction), 0, a * Math.sin(direction))));
    };
    const cost = (c: Contact, degrees: number) =>
      7.5 * (1 - Math.cos(THREE.MathUtils.degToRad(degrees))) + c.hairEnergy / 0.0027 ** 2 + 1e10 * c.skin * c.skin;
    let best = {
      degrees: 0,
      direction: 0,
      contact: this.measure(points, this.toRoot, pivot, scale, at(0, 0)),
      cost: 0,
    };
    best.cost = cost(best.contact, 0);
    const offer = (degrees: number, direction: number) => {
      if (!(degrees > 0)) return;
      const contact = this.attempt(points, pivot, scale, at(degrees, direction), c => cost(c, degrees) >= best.cost);
      if (!contact) return;
      const value = cost(contact, degrees);
      if (value < best.cost - 1e-12) best = { degrees, direction, contact, cost: value };
    };
    if (best.contact.skin > 1e-7 || best.contact.hairSurface > 1e-7) {
      for (const degrees of [4, 8, 13, 20, JEWELRY_JOINT.hang])
        for (let i = 0; i < 12; i++) offer(degrees, (i * Math.PI) / 6);
      // La peau seule peut exiger davantage ; les cheveux, jamais.
      if (best.contact.skin > 1e-7)
        for (const degrees of [40, 55, 70]) for (let i = 0; i < 12; i++) offer(degrees, (i * Math.PI) / 6);
      for (let pass = 0, turn = Math.PI / 12, slope = 3; pass < 6; pass++, turn /= 2, slope /= 2) {
        const { degrees, direction } = best;
        offer(degrees - slope, direction);
        offer(degrees + slope, direction);
        offer(degrees, direction - turn);
        offer(degrees, direction + turn);
      }
    }
    const rotation = at(best.degrees, best.direction).clone(),
      { contact } = best;
    const free = [1, 0.75, 0.5, 0.25, 0.1].find(
      part =>
        this.measure(points, this.toRoot, pivot, scale, rotation, (part * limit) / SWAY_ANGLE).skin <=
        Math.max(1e-7, contact.skin),
    );
    const room = limit * (free ?? 0);
    // `gain` reste la part d'enveloppe libre exposée aux diagnostics ; le pendule, lui, est borné par `limit`.
    return {
      rotation,
      gain: Math.min(1, room / SWAY_ANGLE),
      limit: room,
      contact,
      tiltDegrees: best.degrees,
      blocked: contact.skin > 1e-7 || best.degrees > 0 || contact.hairSurface > 0.0001,
      // Frottement des mèches, progressif avec la profondeur du contact.
      damping: loss + JEWELRY_JOINT.damping * Math.min(1, contact.hairSurface / 0.0027),
    };
  }
  /** Préparer une direction libre, puis vérifier les arcs balayés, plutôt qu'une sphère dans toutes les directions. */
  private directionalSwing(
    fit: PendantFit,
    pendant: THREE.Mesh,
    probes: readonly ContactProbe[],
    scale: number,
    animated: boolean,
  ): PendantFit {
    if (!animated || fit.gain === 1) return fit;
    const baseline = fit.contact ?? this.measure(probes, this.toRoot, pendant.position, scale, fit.rotation);
    if (baseline.skin > 1e-7) return fit;
    const q = new THREE.Quaternion(),
      axis = new THREE.Vector3(),
      down = new THREE.Vector3(0, -1, 0),
      moved = new THREE.Vector3();
    const allowed = { skin: 1e-7, root: baseline.root + 0.000005, hairSurface: baseline.hairSurface + 0.00002 };
    const at = (angle: number, points: readonly ContactProbe[]) => {
      q.setFromAxisAngle(axis, angle).premultiply(fit.rotation);
      if (moved.copy(down).applyQuaternion(q).dot(down) < Math.cos(THREE.MathUtils.degToRad(88))) return false;
      return this.within(points, pendant.position, scale, q, allowed);
    };
    // Les petits échantillons classent les axes ; seule la vérification intégrale peut les accepter.
    const coarse = probes.filter((_, i) => i % Math.max(1, Math.ceil(probes.length / 48)) === 0);
    const candidates: Array<{ axis: [number, number]; width: number }> = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 8;
      axis.set(Math.cos(angle), 0, Math.sin(angle));
      let width = 0;
      for (const sign of [-1, 1])
        for (let step = 1; step <= 4; step++) {
          if (!at((sign * JEWELRY_SWING_LIMIT * step) / 4, coarse)) break;
          width += JEWELRY_SWING_LIMIT / 4;
        }
      candidates.push({ axis: [axis.x, axis.z], width });
    }
    candidates.sort((a, b) => b.width - a.width);
    let chosen: PendantSwing | undefined,
      width = 2 * JEWELRY_SWING_LIMIT * fit.gain;
    for (const candidate of candidates.slice(0, 2)) {
      axis.set(candidate.axis[0], 0, candidate.axis[1]);
      const levers = probes.map(p => Math.sqrt(Math.max(0, p.centre.lengthSq() - p.centre.dot(axis) ** 2)));
      const covered = (lo: number, hi: number, depth = 0): boolean => {
        if (!at(hi, probes)) return false;
        const mid = (lo + hi) / 2,
          half = Math.abs(hi - lo) / 2;
        const swept = probes.map((p, i) => ({
          centre: p.centre,
          radius: p.radius + 2 * levers[i]! * Math.sin(half / 2),
        }));
        if (at(mid, swept)) return true;
        return depth < 3 && covered(lo, mid, depth + 1) && covered(mid, hi, depth + 1);
      };
      const range = [0, 0];
      for (const [i, sign] of [
        [0, -1],
        [1, 1],
      ] as const)
        for (let step = 1; step <= 8; step++) {
          const next = (sign * JEWELRY_SWING_LIMIT * step) / 8;
          if (!covered(range[i]!, next)) break;
          range[i] = next;
        }
      if (range[1]! - range[0]! > width + 1e-7) {
        width = range[1]! - range[0]!;
        chosen = { axis: candidate.axis, min: range[0]!, max: range[1]! };
      }
    }
    return chosen
      ? { ...fit, contact: baseline, swing: chosen, gain: Math.max(-chosen.min, chosen.max) / JEWELRY_SWING_LIMIT }
      : fit;
  }
  /** Les zones ancrées ne peuvent pas céder : le métal présente d'abord son profil à ces contacts. */
  private rootFit(
    previous: PendantFit,
    pendant: THREE.Mesh,
    probes: readonly ContactProbe[],
    scale: number,
    animated: boolean,
  ): PendantFit {
    const baseline = previous.contact!;
    const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    const turn = new THREE.Quaternion(),
      candidate = new THREE.Quaternion(),
      down = new THREE.Vector3(0, -1, 0),
      moved = new THREE.Vector3();
    const cost = (c: Contact) => c.score + 1e8 * c.skin * c.skin + 10000 * (c.root * c.root + c.rootEnergy);
    const legal = (q: THREE.Quaternion) =>
      moved.copy(down).applyQuaternion(q).dot(down) >= Math.cos(THREE.MathUtils.degToRad(88));
    // Une longueur souple peut céder dans sa réserve de 2,7 mm ; une racine ne le peut pas.
    const surfaceBudget =
      baseline.root > 1e-6
        ? Math.max(baseline.hairSurface, 0.0027)
        : baseline.hairSurface + (baseline.skin > 1e-7 ? 0.00002 : 1e-7);
    const admissible = (c: Contact) =>
      c.skin <= Math.max(1e-7, baseline.skin) && c.hairSurface <= surfaceBudget && c.root <= baseline.root + 1e-7;
    const seeds = [{ rotation: previous.rotation.clone(), contact: baseline }];
    if (baseline.root > 1e-6) {
      const coarse = probes.filter((_, i) => i % Math.max(1, Math.ceil(probes.length / 64)) === 0),
        starts: Array<{ rotation: THREE.Quaternion; value: number }> = [];
      const tilt = new THREE.Quaternion();
      for (const degrees of [0, 20, 40, 60, 80])
        for (let direction = 0; direction < (degrees ? 12 : 1); direction++) {
          const angle = THREE.MathUtils.degToRad(degrees),
            azimuth = (direction * Math.PI) / 6;
          tilt.setFromEuler(new THREE.Euler(-angle * Math.cos(azimuth), 0, angle * Math.sin(azimuth)));
          for (let spin = 0; spin < 8; spin++) {
            candidate.copy(tilt).multiply(turn.setFromAxisAngle(axes[1]!, (spin * Math.PI) / 4));
            if (!legal(candidate)) continue;
            const c = this.measure(coarse, this.toRoot, pendant.position, scale, candidate);
            starts.push({ rotation: candidate.clone(), value: cost(c) });
          }
        }
      starts.sort((a, b) => a.value - b.value);
      for (const start of starts.slice(0, 12)) {
        const contact = this.attempt(probes, pendant.position, scale, start.rotation, c => !admissible(c));
        if (contact && admissible(contact)) seeds.push({ rotation: start.rotation, contact });
      }
    }
    for (const axis of axes)
      for (const degrees of [-30, -12, 12, 30]) {
        candidate.copy(previous.rotation).multiply(turn.setFromAxisAngle(axis, THREE.MathUtils.degToRad(degrees)));
        if (!legal(candidate)) continue;
        const contact = this.attempt(probes, pendant.position, scale, candidate, c => !admissible(c));
        if (contact && admissible(contact)) seeds.push({ rotation: candidate.clone(), contact });
      }
    seeds.sort((a, b) => cost(a.contact) - cost(b.contact));
    let best = previous.rotation.clone(),
      contact = baseline;
    for (const seed of seeds.slice(0, 2)) {
      const pose = seed.rotation.clone();
      let current = seed.contact;
      for (const step of [5, 2, 0.5, 0.1, 0.025])
        for (let pass = 0; pass < 2; pass++) {
          let improved = false;
          for (const axis of axes)
            for (const sign of [-1, 1]) {
              candidate.copy(pose).multiply(turn.setFromAxisAngle(axis, THREE.MathUtils.degToRad(step * sign)));
              if (!legal(candidate)) continue;
              const known = cost(current),
                next = this.attempt(
                  probes,
                  pendant.position,
                  scale,
                  candidate,
                  c => !admissible(c) || cost(c) >= known,
                );
              if (next && admissible(next) && cost(next) < cost(current) - 1e-15) {
                pose.copy(candidate);
                current = next;
                improved = true;
              }
            }
          if (!improved) break;
        }
      if (cost(current) < cost(contact)) {
        best.copy(pose);
        contact = current;
      }
    }
    // Une nouvelle orientation exige sa propre enveloppe : ne pas réutiliser le gain de v2.
    let gain = 0;
    if (animated && contact.skin < 1e-7 && contact.hairSurface < 1e-7)
      for (const g of [1, 0.5, 0.25, 0.1]) {
        const sweep = this.measure(probes, this.toRoot, pendant.position, scale, best, g);
        if (sweep.skin < 1e-7 && sweep.hairSurface < 1e-7 && sweep.hair <= contact.hair + 0.0002) {
          gain = g;
          break;
        }
      }
    return {
      rotation: best,
      gain,
      contact,
      blocked: contact.skin > 1e-7 || contact.hair > 1e-7,
      tiltDegrees: THREE.MathUtils.radToDeg(
        Math.acos(THREE.MathUtils.clamp(moved.copy(down).applyQuaternion(best).dot(down), -1, 1)),
      ),
      damping: contact.hair > 1e-7 ? 3 : 1,
    };
  }
  private constrainedFit(
    pendant: THREE.Mesh,
    probes: readonly ContactProbe[],
    scale: number,
    animated: boolean,
  ): PendantFit {
    // Recherche grossière bornée, puis ajustement continu sur TOUS les triangles du bijou.
    // Le roulis manquait à v1 : une créole peut présenter son profil à une mèche.
    const stride = Math.max(1, Math.ceil(probes.length / 32)),
      coarse = probes.filter((_, i) => i % stride === 0);
    const y = new THREE.Vector3(0, 1, 0),
      roll = new THREE.Quaternion(),
      candidate = new THREE.Quaternion();
    const score = (q: THREE.Quaternion, points: readonly ContactProbe[], cutoff = Infinity) =>
      this.attempt(points, pendant.position, scale, q, c => c.score >= cutoff)?.score ?? Infinity;
    const seeds: { rotation: THREE.Quaternion; score: number }[] = [];
    const offer = (q: THREE.Quaternion) => {
      const value = score(q, coarse, seeds.length < 6 ? Infinity : seeds[seeds.length - 1]!.score);
      if (seeds.length < 6 || value < seeds[seeds.length - 1]!.score) {
        seeds.push({ rotation: q.clone(), score: value });
        seeds.sort((a, b) => a.score - b.score);
        seeds.length = Math.min(seeds.length, 6);
      }
    };
    for (const degrees of [0, 20, 40, 60, 85])
      for (let direction = 0; direction < (degrees ? 12 : 1); direction++) {
        const angle = THREE.MathUtils.degToRad(degrees),
          azimuth = (direction * Math.PI) / 6;
        const tilt = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(-angle * Math.cos(azimuth), 0, angle * Math.sin(azimuth)),
        );
        for (const spin of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4])
          offer(candidate.copy(tilt).multiply(roll.setFromAxisAngle(y, spin)));
      }
    seeds.forEach(seed => {
      seed.score = score(seed.rotation, probes);
    });
    seeds.sort((a, b) => a.score - b.score);
    let best = seeds[0]!.rotation.clone(),
      bestScore = seeds[0]!.score;
    const axes = [new THREE.Vector3(1, 0, 0), y, new THREE.Vector3(0, 0, 1)];
    const down = new THREE.Vector3(0, -1, 0),
      moved = new THREE.Vector3();
    for (const seed of seeds.slice(0, 2)) {
      let pose = seed.rotation.clone(),
        value = score(pose, probes);
      for (const step of [10, 4, 1, 0.25])
        for (let iteration = 0; iteration < 2; iteration++) {
          let improved = false;
          for (const axis of axes)
            for (const sign of [-1, 1]) {
              candidate.copy(pose).multiply(roll.setFromAxisAngle(axis, THREE.MathUtils.degToRad(step * sign)));
              // La pièce reste sous son attache, même si une pose retournée réduirait le coût.
              if (moved.copy(down).applyQuaternion(candidate).dot(down) < Math.cos(THREE.MathUtils.degToRad(88)))
                continue;
              const next = score(candidate, probes, value);
              if (next < value - 1e-15) {
                pose.copy(candidate);
                value = next;
                improved = true;
              }
            }
          if (!improved) break;
        }
      if (value < bestScore) {
        best.copy(pose);
        bestScore = value;
      }
    }
    const contact = this.measure(probes, this.toRoot, pendant.position, scale, best);
    let gain = 0;
    if (animated && contact.skin < 1e-7 && contact.hairSurface < 1e-7) {
      // Une mèche souple peut occuper sa réserve de flexion sans annuler toute oscillation.
      for (const g of [1, 0.5, 0.25, 0.1]) {
        const envelope = this.measure(probes, this.toRoot, pendant.position, scale, best, g);
        if (envelope.skin < 1e-7 && envelope.hairSurface < 1e-7 && envelope.hair <= contact.hair + 0.0002) {
          gain = g;
          break;
        }
      }
    }
    const tiltDegrees = THREE.MathUtils.radToDeg(
      Math.acos(THREE.MathUtils.clamp(moved.copy(down).applyQuaternion(best).dot(down), -1, 1)),
    );
    return {
      rotation: best,
      gain,
      blocked: contact.skin > 1e-7 || contact.hair > 1e-7,
      tiltDegrees,
      contact,
      damping: contact.hair > 1e-7 ? 3 : 1,
    };
  }
  dispose() {
    this.skinBranch = this.skinTree = null;
    this.sources.clear();
    this.hairKey = [];
    this.hairTree = null;
    this.skinFaces = [];
    this.skinGeometry = null;
  }
}
