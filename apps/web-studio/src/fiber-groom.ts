import { hasWideBrowMask } from '../../../packages/domain/src/outer-skin';
import * as THREE from 'three/webgpu';
import type { BrushStroke, CanonicalUV, FaceRegion, MakeupLook } from '../../../packages/domain/src';
import { contactWeight } from '../../../packages/domain/src/brush-contact';
import { subzoneAt } from '../../../packages/domain/src/face-subzones';
import { regionClassifier, type CanonicalFace } from '../../../packages/face-canonical/src/model';

/** Coefficients immuables. Courbure des cartes, sans dynamique de groom Unreal. */
export const FIBER_GROOM = {
  model: 'fiber-groom-v1',
  gain: 3,
  browAngle: Math.PI * 0.36,
  lashAngle: Math.PI * 0.22,
  minTravel: 1e-7,
} as const;
/** `region` : masque v4 historique ; `regionV8` : masque v8, lu pour les looks v0.21. */
const classifiers = new WeakMap<CanonicalFace, Map<string, (uv: CanonicalUV) => FaceRegion | null>>();
/** Un classificateur par visage et par masque, préparé une fois. */
function classifierFor(face: CanonicalFace, version: 'p1-regions-v4' | 'p1-regions-v8') {
  let byVersion = classifiers.get(face);
  if (!byVersion) classifiers.set(face, (byVersion = new Map()));
  let classify = byVersion.get(version);
  if (!classify) byVersion.set(version, (classify = regionClassifier(face, version)));
  return classify;
}
type Probe = CanonicalUV & { region: FaceRegion | null; regionV8: FaceRegion | null };
interface Guide {
  ids: number[];
  roots: Set<number>;
  amount: number[];
  probes: Probe[];
  root: THREE.Vector3;
  direction: number;
  du: [number, number];
  dv: [number, number];
  limit: number;
}
interface CardMesh {
  mesh: THREE.Mesh;
  guides: Guide[];
  angles: Float32Array;
  position: Float32Array;
  normal: Float32Array;
  tangent?: Float32Array;
  toRoot: THREE.Matrix4;
  toLocal: THREE.Matrix4;
}

/** Les composantes connexes sont les mèches séparées du GLB, pas des sommets d’un autre visage. */
export function cardComponents(geometry: THREE.BufferGeometry): number[][] {
  const count = geometry.getAttribute('position').count,
    parent = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const index = geometry.index;
  for (let i = 0; i < (index?.count ?? count); i += 3) {
    const a = index ? index.getX(i) : i;
    for (let j = 1; j < 3; j++) parent[root(index ? index.getX(i + j) : i + j)] = root(a);
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const key = root(i),
      group = groups.get(key) ?? [];
    group.push(i);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function prepare(mesh: THREE.Mesh, root: THREE.Object3D, face: CanonicalFace): CardMesh | null {
  const classifyV4 = classifierFor(face, 'p1-regions-v4'),
    classifyV8 = classifierFor(face, 'p1-regions-v8');
  const geometry = mesh.geometry,
    uv = geometry.getAttribute('makeupUV') ?? geometry.getAttribute('browCanonicalUV');
  const native = geometry.getAttribute('uv'),
    p = geometry.getAttribute('position'),
    n = geometry.getAttribute('normal'),
    tangent = geometry.getAttribute('tangent');
  if (!uv || !native || !n) return null;
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld),
    toLocal = toRoot.clone().invert();
  const points = Array.from({ length: p.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(toRoot),
  );
  const lashes = geometry.hasAttribute('makeupUV');
  const guides = cardComponents(geometry).flatMap(ids => {
    const low = Math.min(...ids.map(i => native.getY(i))),
      high = Math.max(...ids.map(i => native.getY(i)));
    if (high - low < 1e-6) return [];
    // Les deux familles d’assets ont V natif croissant de la racine vers la pointe.
    const amount = ids.map(i => (native.getY(i) - low) / (high - low));
    const roots = new Set(ids.filter((_, j) => amount[j]! < 0.001));
    const centre = (members: number[]) =>
      members.reduce((sum, i) => sum.add(points[i]!), new THREE.Vector3()).divideScalar(members.length);
    const base = centre([...roots]),
      tip = centre(ids.filter((_, j) => amount[j]! > 0.999));
    const direction = Math.atan2(tip.y - base.y, tip.x - base.x);
    // Jacobienne UV -> plan frontal du visage, calculée sur la géométrie courante.
    const meanU = ids.reduce((sum, i) => sum + uv.getX(i), 0) / ids.length,
      meanV = ids.reduce((sum, i) => sum + uv.getY(i), 0) / ids.length;
    const mean = centre(ids);
    let uu = 0,
      vv = 0,
      uvSum = 0,
      ux = 0,
      vx = 0,
      uy = 0,
      vy = 0;
    for (const i of ids) {
      const u = uv.getX(i) - meanU,
        v = uv.getY(i) - meanV,
        point = points[i]!;
      uu += u * u;
      vv += v * v;
      uvSum += u * v;
      ux += u * (point.x - mean.x);
      vx += v * (point.x - mean.x);
      uy += u * (point.y - mean.y);
      vy += v * (point.y - mean.y);
    }
    const det = uu * vv - uvSum * uvSum;
    if (Math.abs(det) < 1e-20) return [];
    const du: [number, number] = [(ux * vv - vx * uvSum) / det, (uy * vv - vy * uvSum) / det];
    const dv: [number, number] = [(vx * uu - ux * uvSum) / det, (vy * uu - uy * uvSum) / det];
    const probes: Probe[] = [0, 0.5, 1].map(t => {
      const distance = Math.min(...amount.map(value => Math.abs(value - t)));
      const row = ids.filter((_, j) => Math.abs(amount[j]! - t) <= distance + 0.001);
      const point = {
        u: row.reduce((sum, i) => sum + uv.getX(i), 0) / row.length,
        v: row.reduce((sum, i) => sum + uv.getY(i), 0) / row.length,
      };
      return { ...point, region: classifyV4(point), regionV8: classifyV8(point) };
    });
    return [
      {
        ids,
        roots,
        amount,
        probes,
        root: base,
        direction,
        du,
        dv,
        limit: lashes ? FIBER_GROOM.lashAngle : FIBER_GROOM.browAngle,
      },
    ];
  });
  return {
    mesh,
    guides,
    angles: new Float32Array(guides.length),
    position: new Float32Array(p.array),
    normal: new Float32Array(n.array),
    ...(tangent ? { tangent: new Float32Array(tangent.array) } : {}),
    toRoot,
    toLocal,
  };
}

/** Le journal UV est portable ; les angles et les sommets sont un cache dérivé propre à l’avatar. */
export class FiberGroom {
  private wide = false;
  private cards: CardMesh[] = [];
  private journal: { stroke: BrushStroke; samples: number }[] = [];
  private layers = '';
  private wasDeformed = false;
  constructor(
    private root: THREE.Object3D,
    private meshes: THREE.Mesh[],
    private face: CanonicalFace,
  ) {
    this.rebase();
  }
  /** Après une morphologie : la géométrie vient d’être restaurée par FaceShape, jamais depuis le coiffage. */
  rebase() {
    this.root.updateMatrixWorld(true);
    this.cards = this.meshes.flatMap(mesh => {
      const card = prepare(mesh, this.root, this.face);
      return card ? [card] : [];
    });
    this.journal = [];
    this.layers = '';
    this.wasDeformed = false;
  }
  get guideCount() {
    return this.cards.reduce((sum, card) => sum + card.guides.length, 0);
  }
  get changedGuides() {
    return this.cards.reduce((sum, card) => sum + card.angles.filter(angle => Math.abs(angle) > 1e-5).length, 0);
  }
  update(look: MakeupLook, before = false) {
    const strokes = (look.strokes as BrushStroke[]).filter(stroke => stroke.grooming?.model === FIBER_GROOM.model);
    this.wide = hasWideBrowMask(look);
    const layerKey = JSON.stringify([
      before,
      this.wide,
      look.layers.map(layer => [layer.id, layer.visible, layer.opacity]),
    ]);
    const reset =
      layerKey !== this.layers ||
      this.journal.length > strokes.length ||
      this.journal.some((entry, i) => entry.stroke !== strokes[i] || entry.samples > strokes[i]!.samples.length);
    if (reset) {
      for (const card of this.cards) card.angles.fill(0);
      this.journal = [];
      this.layers = layerKey;
    }
    let changed = reset && this.wasDeformed;
    for (const [i, stroke] of strokes.entries()) {
      const layer = look.layers.find(layer => layer.id === stroke.layerId),
        from = this.journal[i]?.samples ?? 0;
      if (!before && layer?.visible && layer.opacity > 0)
        for (let sample = Math.max(1, from); sample < stroke.samples.length; sample++) {
          this.segment(stroke, sample, layer.region, layer.opacity);
          changed = true;
        }
      this.journal[i] = { stroke, samples: stroke.samples.length };
    }
    if (changed) this.deform();
    this.wasDeformed = this.changedGuides > 0;
  }
  private segment(stroke: BrushStroke, sample: number, region: FaceRegion, opacity: number) {
    const a = stroke.samples[sample - 1]!,
      b = stroke.samples[sample]!,
      dx = b.uv.u - a.uv.u,
      dy = b.uv.v - a.uv.v;
    const length2 = dx * dx + dy * dy,
      distance = Math.sqrt(length2),
      radius = stroke.radiusUV;
    if (distance < FIBER_GROOM.minTravel || !stroke.contact) return;
    for (const card of this.cards)
      for (const [i, guide] of card.guides.entries()) {
        let weight = 0;
        for (const point of guide.probes) {
          if (
            (this.wide ? point.regionV8 : point.region) !== region ||
            !subzoneAt(point, stroke.contact.target, region)
          )
            continue;
          const t = Math.max(0, Math.min(1, ((point.u - a.uv.u) * dx + (point.v - a.uv.v) * dy) / length2));
          const u = point.u - a.uv.u - dx * t,
            v = point.v - a.uv.v - dy * t;
          weight = Math.max(weight, contactWeight('spoolie', u / radius, v / radius, b.angleRad));
        }
        if (!weight) continue;
        const x = guide.du[0] * dx + guide.dv[0] * dy,
          y = guide.du[1] * dx + guide.dv[1] * dy;
        const raw = Math.atan2(y, x) - guide.direction;
        const target = Math.max(-guide.limit, Math.min(guide.limit, Math.atan2(Math.sin(raw), Math.cos(raw))));
        const influence = -Math.expm1(
          ((-FIBER_GROOM.gain * distance) / radius) * (a.pressure + b.pressure) * 0.5 * weight * opacity,
        );
        card.angles[i] = card.angles[i]! + (target - card.angles[i]!) * influence;
      }
  }
  private deform() {
    const point = new THREE.Vector3(),
      vector = new THREE.Vector3();
    for (const card of this.cards) {
      const geometry = card.mesh.geometry,
        p = geometry.getAttribute('position'),
        n = geometry.getAttribute('normal'),
        tangent = geometry.getAttribute('tangent');
      // Exact reset, including vertices outside mapped guides and original root normals.
      p.array.set(card.position);
      n.array.set(card.normal);
      if (tangent && card.tangent) tangent.array.set(card.tangent);
      const normalToRoot = new THREE.Matrix3().getNormalMatrix(card.toRoot),
        normalToLocal = new THREE.Matrix3().getNormalMatrix(card.toLocal);
      for (const [i, guide] of card.guides.entries()) {
        const bend = card.angles[i]!;
        if (!bend) continue;
        for (const [j, id] of guide.ids.entries()) {
          if (guide.roots.has(id)) continue;
          const t = guide.amount[j]!,
            angle = bend * t * t,
            c = Math.cos(angle),
            s = Math.sin(angle);
          point
            .fromArray(card.position, id * 3)
            .applyMatrix4(card.toRoot)
            .sub(guide.root);
          const x = point.x,
            y = point.y;
          point.x = x * c - y * s;
          point.y = x * s + y * c;
          point.add(guide.root).applyMatrix4(card.toLocal);
          p.setXYZ(id, point.x, point.y, point.z);
          vector.fromArray(card.normal, id * 3).applyMatrix3(normalToRoot);
          const nx = vector.x,
            ny = vector.y;
          vector.x = nx * c - ny * s;
          vector.y = nx * s + ny * c;
          vector.applyMatrix3(normalToLocal).normalize();
          n.setXYZ(id, vector.x, vector.y, vector.z);
          if (tangent && card.tangent) {
            vector.fromArray(card.tangent, id * 4).transformDirection(card.toRoot);
            const tx = vector.x,
              ty = vector.y;
            vector.x = tx * c - ty * s;
            vector.y = tx * s + ty * c;
            vector.transformDirection(card.toLocal);
            tangent.setXYZW(id, vector.x, vector.y, vector.z, card.tangent[id * 4 + 3]!);
          }
        }
      }
      p.needsUpdate = true;
      n.needsUpdate = true;
      if (tangent) tangent.needsUpdate = true;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
  }
}
